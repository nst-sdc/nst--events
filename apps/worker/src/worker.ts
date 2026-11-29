import { prisma } from './index';
import { config } from './config';
import { dispatchJob } from './dispatcher';
import { logger } from './lib/logger';
import { processingDuration } from './lib/metrics';

export let isShuttingDown = false;
let activeBatchPromise: Promise<void> | null = null;
let consecutiveDbFailures = 0;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

import { processFormReleaseSweep } from './jobs/form-release-sweep';
import { processRateLimitOverridesPurge } from './jobs/rate-limits-purge';
import { processAuthEventsRetention } from './jobs/auth-events-retention';
import { processNotificationJobsRetention } from './jobs/notification-jobs-retention';

let lastNotificationRetentionRun = 0;
let lastAuthEventsRetentionRun = 0;

export async function startWorkerLoop() {
  logger.info('🔄 Worker polling loop started.');

  while (!isShuttingDown) {
    activeBatchPromise = processBatch();
    await activeBatchPromise;
    activeBatchPromise = null;

    // Run the form release sweep job during the polling loop
    try {
      await processFormReleaseSweep();
    } catch (e: any) {
      logger.error('Failed to run form release sweep', e);
    }

    // Purge expired rate limit overrides
    try {
      await processRateLimitOverridesPurge();
    } catch (e: any) {
      logger.error('Failed to run rate limit overrides purge', e);
    }

    // Purge old auth events exceeding retention threshold at controlled interval
    const now = Date.now();
    if (now - lastAuthEventsRetentionRun >= config.AUTH_EVENTS_RETENTION_INTERVAL_MS) {
      try {
        await processAuthEventsRetention();
        lastAuthEventsRetentionRun = now;
      } catch (e: any) {
        logger.error('Failed to run auth events retention purge', e);
      }
    }

    // Purge old completed/archived notification jobs exceeding retention threshold at controlled interval
    if (now - lastNotificationRetentionRun >= config.NOTIFICATION_JOBS_RETENTION_INTERVAL_MS) {
      try {
        await processNotificationJobsRetention();
        lastNotificationRetentionRun = now;
      } catch (e: any) {
        logger.error('Failed to run notification jobs retention purge', e);
      }
    }

    if (!isShuttingDown) {
      await sleep(config.WORKER_POLL_INTERVAL_MS);
    }
  }
}

export async function stopWorkerLoop() {
  isShuttingDown = true;
  if (activeBatchPromise) {
    logger.info(`⏳ Waiting up to ${config.WORKER_SHUTDOWN_TIMEOUT_MS}ms for active batch to finish...`);
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Shutdown timeout')), config.WORKER_SHUTDOWN_TIMEOUT_MS)
    );
    try {
      await Promise.race([activeBatchPromise, timeoutPromise]);
      logger.info('✅ Active batch finished cleanly.');
    } catch (e: any) {
      logger.warn({ error: { failure_reason: 'ShutdownTimeout', stack: e.stack } }, '⚠️ Active batch did not finish within timeout or threw an error');
    }
  }
}

export async function processBatch() {
  try {
    let claimedJobs: any[] = [];

    // 1. Claim jobs atomically in a brief transaction
    await prisma.$transaction(async (tx) => {
      const jobs: any[] = await tx.$queryRaw`
        SELECT * FROM notification_jobs 
        WHERE 
          (status IN ('PENDING', 'RETRY_PENDING') AND available_at <= now())
          OR (status = 'PROCESSING' AND locked_at <= now() - interval '5 minutes')
          OR (status = 'WAITING_FOR_RECEIPTS' AND available_at <= now() AND (locked_at IS NULL OR locked_at <= now() - interval '5 minutes'))
        LIMIT ${config.WORKER_BATCH_SIZE} 
        FOR UPDATE SKIP LOCKED
      `;

      if (jobs.length === 0) {
        return; // Nothing to do
      }

      logger.info(`📦 Claimed batch of ${jobs.length} jobs.`);

      const jobsToProcessing = jobs.filter(j => j.status === 'PENDING' || j.status === 'RETRY_PENDING' || j.status === 'PROCESSING').map(j => j.id);
      
      if (jobsToProcessing.length > 0) {
        await tx.notificationJob.updateMany({
          where: { id: { in: jobsToProcessing } },
          data: { status: 'PROCESSING', lockedAt: new Date(), updatedAt: new Date() }
        });
      }
      
      const jobsToWait = jobs.filter(j => j.status === 'WAITING_FOR_RECEIPTS').map(j => j.id);
      if (jobsToWait.length > 0) {
        await tx.notificationJob.updateMany({
          where: { id: { in: jobsToWait } },
          data: { lockedAt: new Date(), updatedAt: new Date() }
        });
      }

      claimedJobs = jobs;
    }, {
      timeout: 10000, // Fast transaction just for claiming
    });

    if (claimedJobs.length === 0) {
      return;
    }

    // 2. Dispatch jobs OUTSIDE the claim transaction with bounded concurrency
    const WORKER_CONCURRENCY = 5;
    for (let i = 0; i < claimedJobs.length; i += WORKER_CONCURRENCY) {
      const chunk = claimedJobs.slice(i, i + WORKER_CONCURRENCY);
      await Promise.allSettled(
        chunk.map(async (job) => {
          const payload = typeof job.payload === 'string' ? JSON.parse(job.payload) : job.payload;
          const ticketIds = typeof job.ticket_ids === 'string' ? JSON.parse(job.ticket_ids) : job.ticket_ids;

          const mappedJob = {
            ...job,
            payload,
            ticket_ids: ticketIds,
            attemptCount: job.attempt_count,
            maxAttempts: job.max_attempts,
            availableAt: job.available_at,
            lastError: job.last_error,
            idempotencyKey: job.idempotency_key,
          };

          const endTimer = processingDuration.labels({ job_type: payload?.job_type || 'unknown' }).startTimer();
          try {
            // We pass prisma instead of tx so individual jobs can run their own state-update transactions
            await dispatchJob(prisma, mappedJob);
          } finally {
            endTimer();
          }
        })
      );
    }
    consecutiveDbFailures = 0;
  } catch (error: any) {
    consecutiveDbFailures++;
    if (consecutiveDbFailures >= 5) {
      logger.error({ event: 'WORKER_DB_UNREACHABLE', consecutive_failures: consecutiveDbFailures, error: { failure_reason: 'BatchProcessingError', stack: error.stack } }, '❌ Database unreachable for 5+ consecutive poll cycles');
    } else {
      logger.warn({ event: 'WORKER_DB_UNREACHABLE', consecutive_failures: consecutiveDbFailures, error: { failure_reason: 'BatchProcessingError', stack: error.stack } }, '⚠️ Database connection failed during poll cycle');
    }
  }
}

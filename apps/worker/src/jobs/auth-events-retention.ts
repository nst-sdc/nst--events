import { prisma as defaultPrisma } from '../index';
import { config } from '../config';
import { logger } from '../lib/logger';

/**
 * Periodically purges auth_events rows older than the retention threshold (default 90 days).
 */
export async function processAuthEventsRetention(
  prismaClient?: any,
  retentionDaysOverride?: number
): Promise<number> {
  const prisma = prismaClient || defaultPrisma;
  const days = retentionDaysOverride ?? config.AUTH_EVENTS_RETENTION_DAYS;
  const cutoffDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  try {
    let totalDeleted = 0;
    const BATCH_SIZE = 500;
    const MAX_BATCHES = 10;

    for (let i = 0; i < MAX_BATCHES; i++) {
      const deletedCount: number = await prisma.$executeRaw`
        DELETE FROM auth_events
        WHERE id IN (
          SELECT id FROM auth_events
          WHERE created_at < ${cutoffDate}
          LIMIT ${BATCH_SIZE}
        )
      `;
      totalDeleted += deletedCount;
      if (deletedCount < BATCH_SIZE) break;
    }

    if (totalDeleted > 0) {
      logger.info({ count: totalDeleted, cutoffDate }, '🧹 Purged expired auth_events');
    }
    return totalDeleted;
  } catch (err: any) {
    logger.error(
      { error: { failure_reason: 'AuthEventsRetentionPurgeError', stack: err.stack } },
      '❌ Error purging expired auth events'
    );
    return 0;
  }
}

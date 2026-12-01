#!/usr/bin/env ts-node
/**
 * Cleanup script for NST Events k6 load-test data.
 * Deletes ONLY records created with loadtest-* emails/slugs or [LOADTEST] names.
 *
 * Usage:
 *   ALLOW_LOADTEST_CLEANUP=true DATABASE_URL="postgresql://..." \
 *   pnpm exec ts-node tests/load/scripts/cleanup-load-test-data.ts
 */
import fs from 'fs';
import path from 'path';
import { PrismaClient } from '@nst/database';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  if (process.env.ALLOW_LOADTEST_CLEANUP !== 'true') {
    throw new Error('Refusing to clean up: set ALLOW_LOADTEST_CLEANUP=true.');
  }
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required.');
  }

  const testEvents = await prisma.event.findMany({
    where: {
      slug: { in: ['loadtest-main-event', 'loadtest-capacity-event', 'loadtest-attendance-event'] },
    },
    select: { id: true },
  });
  const eventIds = testEvents.map((e) => e.id);

  const testUsers = await prisma.user.findMany({
    where: { email: { startsWith: 'loadtest-' } },
    select: { id: true },
  });
  const userIds = testUsers.map((u) => u.id);

  console.log(`Cleaning up ${eventIds.length} load-test events and ${userIds.length} load-test users...`);

  if (eventIds.length > 0) {
    const sessions = await prisma.attendanceSession.findMany({
      where: { eventId: { in: eventIds } },
      select: { id: true },
    });
    const sessionIds = sessions.map((s) => s.id);

    if (sessionIds.length > 0) {
      await prisma.attendanceAttempt.deleteMany({ where: { sessionId: { in: sessionIds } } });
      await prisma.attendanceRecord.deleteMany({ where: { sessionId: { in: sessionIds } } });
      await prisma.attendanceSession.deleteMany({ where: { id: { in: sessionIds } } });
    }

    await prisma.eventRegistration.deleteMany({ where: { eventId: { in: eventIds } } });
    await prisma.eventClub.deleteMany({ where: { eventId: { in: eventIds } } });
    await prisma.event.deleteMany({ where: { id: { in: eventIds } } });
  }

  if (userIds.length > 0) {
    await prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }

  await prisma.authorizedStudent.deleteMany({
    where: { normalizedEmail: { startsWith: 'loadtest-' } },
  });

  await prisma.club.deleteMany({
    where: { name: '[LOADTEST] Campus Club' },
  });

  const genDir = path.resolve(process.cwd(), 'tests/load/.generated');
  if (fs.existsSync(genDir)) {
    fs.rmSync(genDir, { recursive: true, force: true });
  }

  console.log('Cleanup complete.');
}

main()
  .catch((err) => {
    console.error('Cleanup failed:', err.message);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });


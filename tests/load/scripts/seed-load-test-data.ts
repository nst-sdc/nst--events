#!/usr/bin/env ts-node
/**
 * Safe, idempotent test-data seeder for NST Events k6 load testing.
 *
 * Usage:
 *   ALLOW_LOADTEST_SEED=true \
 *   DATABASE_URL="postgresql://..." \
 *   JWT_SECRET="<test-env-jwt-secret>" \
 *   LOADTEST_USER_COUNT=100 \
 *   pnpm exec ts-node tests/load/scripts/seed-load-test-data.ts
 *
 * Outputs (gitignored):
 *   tests/load/.generated/users.json
 *   tests/load/.generated/env.sh
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { PrismaClient } from '@nst/database';

function signHs256Jwt(payload: Record<string, unknown>, secret: string, ttlSeconds: number): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify({ ...payload, iat: nowSec, exp: nowSec + ttlSeconds })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

const prisma = new PrismaClient();

function assertSafeEnvironment(): void {
  if (process.env.ALLOW_LOADTEST_SEED !== 'true') {
    throw new Error('Refusing to seed: set ALLOW_LOADTEST_SEED=true in an isolated test/staging environment.');
  }
  const dbUrl = process.env.DATABASE_URL || '';
  if (!dbUrl) {
    throw new Error('DATABASE_URL is required.');
  }
  if (/prod|nst-postgres-service/i.test(dbUrl) && process.env.CONFIRM_STAGING_CLUSTER !== 'true') {
    throw new Error(
      'SAFETY BLOCK: DATABASE_URL looks like an in-cluster/production host. Set CONFIRM_STAGING_CLUSTER=true only for an approved staging database.'
    );
  }
  const jwtSecret = process.env.JWT_SECRET || '';
  if (jwtSecret.length < 32) {
    throw new Error('JWT_SECRET (>= 32 chars) matching the target test API is required to mint test tokens.');
  }
}

async function main(): Promise<void> {
  assertSafeEnvironment();

  const userCount = Number(process.env.LOADTEST_USER_COUNT || 100);
  const jwtSecret = process.env.JWT_SECRET!;
  // Keep synthetic sessions within the same lifetime as the Go API.
  const jwtTtlSeconds = Number(process.env.LOADTEST_JWT_TTL_SECONDS || 900);
  if (!Number.isInteger(jwtTtlSeconds) || jwtTtlSeconds < 1 || jwtTtlSeconds > 900) {
    throw new Error('LOADTEST_JWT_TTL_SECONDS must be an integer between 1 and 900.');
  }
  const venueLat = Number(process.env.TEST_VENUE_LAT || 18.6298);
  const venueLng = Number(process.env.TEST_VENUE_LNG || 73.7997);

  console.log(`Seeding ${userCount} load-test users and dedicated test events...`);

  // 1. Admin/creator user for test club & events
  const adminEmail = 'loadtest-admin@adypu.edu.in';
  await prisma.authorizedStudent.upsert({
    where: { normalizedEmail: adminEmail },
    update: { status: 'ACTIVE' },
    create: { normalizedEmail: adminEmail, status: 'ACTIVE' },
  });

  const adminUser = await prisma.user.upsert({
    where: { email: adminEmail },
    update: { globalRole: 'PLATFORM_ADMIN', deletedAt: null },
    create: {
      email: adminEmail,
      fullName: '[LOADTEST] Admin',
      googleSub: 'loadtest-sub-admin',
      globalRole: 'PLATFORM_ADMIN',
      securityVersion: 1,
    },
  });

  // 2. Test club
  const club = await prisma.club.upsert({
    where: { name: '[LOADTEST] Campus Club' },
    update: { status: 'ACTIVE', deletedAt: null },
    create: {
      name: '[LOADTEST] Campus Club',
      description: 'Dedicated club for k6 load testing',
      status: 'ACTIVE',
    },
  });

  const now = new Date();
  const startTime = new Date(now.getTime() + 60 * 60 * 1000);
  const endTime = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  const regStart = new Date(now.getTime() - 60 * 60 * 1000);
  const regEnd = new Date(now.getTime() + 7 * 60 * 60 * 1000);

  // 3. Primary registration test event (high capacity)
  const mainEvent = await prisma.event.upsert({
    where: { slug: 'loadtest-main-event' },
    update: {
      state: 'PUBLISHED',
      visibility: 'PUBLIC',
      maxCapacity: Math.max(10000, userCount),
      registrationCount: 0,
      isLocked: false,
      deletedAt: null,
      startTime,
      endTime,
      registrationStartTime: regStart,
      registrationEndTime: regEnd,
    },
    create: {
      title: '[LOADTEST] Main Registration Event',
      description: 'Dedicated high-capacity event for load testing',
      slug: 'loadtest-main-event',
      eventType: 'WORKSHOP',
      state: 'PUBLISHED',
      visibility: 'PUBLIC',
      registrationMode: 'REQUIRED',
      registrationType: 'INDIVIDUAL',
      audience: 'ALL_STUDENTS',
      maxCapacity: Math.max(10000, userCount),
      startTime,
      endTime,
      registrationStartTime: regStart,
      registrationEndTime: regEnd,
      createdBy: adminUser.id,
    },
  });

  await prisma.eventClub.upsert({
    where: { eventId_clubId: { eventId: mainEvent.id, clubId: club.id } },
    update: { isPrimary: true },
    create: { eventId: mainEvent.id, clubId: club.id, isPrimary: true },
  });

  // 4. Low-capacity contention test event (capacity = 50)
  const capEvent = await prisma.event.upsert({
    where: { slug: 'loadtest-capacity-event' },
    update: {
      state: 'PUBLISHED',
      visibility: 'PUBLIC',
      maxCapacity: 50,
      registrationCount: 0,
      isLocked: false,
      deletedAt: null,
      startTime,
      endTime,
      registrationStartTime: regStart,
      registrationEndTime: regEnd,
    },
    create: {
      title: '[LOADTEST] Capacity Contention Event',
      description: 'Dedicated low-capacity event (50 seats) for contention testing',
      slug: 'loadtest-capacity-event',
      eventType: 'SEMINAR',
      state: 'PUBLISHED',
      visibility: 'PUBLIC',
      registrationMode: 'REQUIRED',
      registrationType: 'INDIVIDUAL',
      audience: 'ALL_STUDENTS',
      maxCapacity: 50,
      startTime,
      endTime,
      registrationStartTime: regStart,
      registrationEndTime: regEnd,
      createdBy: adminUser.id,
    },
  });

  await prisma.eventClub.upsert({
    where: { eventId_clubId: { eventId: capEvent.id, clubId: club.id } },
    update: { isPrimary: true },
    create: { eventId: capEvent.id, clubId: club.id, isPrimary: true },
  });

  // 5. Attendance test event (NOT_REQUIRED registration so attendance VUs can run independently)
  const attEvent = await prisma.event.upsert({
    where: { slug: 'loadtest-attendance-event' },
    update: {
      state: 'PUBLISHED',
      visibility: 'PUBLIC',
      registrationMode: 'NOT_REQUIRED',
      isLocked: false,
      deletedAt: null,
      startTime: new Date(now.getTime() - 60 * 60 * 1000),
      endTime,
    },
    create: {
      title: '[LOADTEST] Attendance Event',
      description: 'Dedicated event for attendance load testing',
      slug: 'loadtest-attendance-event',
      eventType: 'MEETUP',
      state: 'PUBLISHED',
      visibility: 'PUBLIC',
      registrationMode: 'NOT_REQUIRED',
      registrationType: 'INDIVIDUAL',
      audience: 'ALL_STUDENTS',
      startTime: new Date(now.getTime() - 60 * 60 * 1000),
      endTime,
      createdBy: adminUser.id,
    },
  });

  await prisma.eventClub.upsert({
    where: { eventId_clubId: { eventId: attEvent.id, clubId: club.id } },
    update: { isPrimary: true },
    create: { eventId: attEvent.id, clubId: club.id, isPrimary: true },
  });

  // 6. Active AttendanceSession with deterministic/generated qrSecret
  const qrSecret = crypto.randomBytes(32).toString('hex');
  const existingSession = await prisma.attendanceSession.findFirst({
    where: { eventId: attEvent.id, title: '[LOADTEST] Active Session', deletedAt: null },
  });

  const session = existingSession
    ? await prisma.attendanceSession.update({
        where: { id: existingSession.id },
        data: {
          openAt: new Date(now.getTime() - 30 * 60 * 1000),
          closeAt: new Date(now.getTime() + 6 * 60 * 60 * 1000),
          venueLatitude: venueLat,
          venueLongitude: venueLng,
          geofenceRadius: 500,
          qrSecret,
        },
      })
    : await prisma.attendanceSession.create({
        data: {
          eventId: attEvent.id,
          title: '[LOADTEST] Active Session',
          startTime: new Date(now.getTime() - 30 * 60 * 1000),
          endTime: new Date(now.getTime() + 6 * 60 * 60 * 1000),
          openAt: new Date(now.getTime() - 30 * 60 * 1000),
          closeAt: new Date(now.getTime() + 6 * 60 * 60 * 1000),
          venueLatitude: venueLat,
          venueLongitude: venueLng,
          geofenceRadius: 500,
          qrSecret,
          createdBy: adminUser.id,
        },
      });

  // 7. Provision N student users and mint JWTs
  const generatedUsers: Array<{ userId: string; email: string; accessToken: string }> = [];
  for (let i = 1; i <= userCount; i++) {
    const padded = String(i).padStart(5, '0');
    const email = `loadtest-student-${padded}@adypu.edu.in`;

    await prisma.authorizedStudent.upsert({
      where: { normalizedEmail: email },
      update: { status: 'ACTIVE' },
      create: { normalizedEmail: email, status: 'ACTIVE' },
    });

    const user = await prisma.user.upsert({
      where: { email },
      update: { globalRole: 'STUDENT', deletedAt: null, securityVersion: 1 },
      create: {
        email,
        fullName: `[LOADTEST] Student ${padded}`,
        googleSub: `loadtest-sub-${padded}`,
        globalRole: 'STUDENT',
        securityVersion: 1,
      },
    });

    const accessToken = signHs256Jwt(
      {
        sub: user.id,
        secVer: user.securityVersion,
        iss: process.env.JWT_ISSUER || 'nst-events-api',
        aud: process.env.JWT_AUDIENCE || 'nst-events-clients',
      },
      jwtSecret,
      jwtTtlSeconds
    );

    const existingReg = await prisma.eventRegistration.findFirst({
      where: { eventId: attEvent.id, userId: user.id, deletedAt: null },
      select: { id: true },
    });
    if (!existingReg) {
      await prisma.eventRegistration.create({
        data: {
          eventId: attEvent.id,
          userId: user.id,
          registrationStatus: 'REGISTERED',
        },
      });
    }

    generatedUsers.push({ userId: user.id, email, accessToken });
  }

  const outDir = path.resolve(process.cwd(), 'tests/load/.generated');
  fs.mkdirSync(outDir, { recursive: true });

  fs.writeFileSync(path.join(outDir, 'users.json'), JSON.stringify(generatedUsers, null, 2), {
    mode: 0o600,
  });

  const envLines = [
    `export TEST_CLUB_ID="${club.id}"`,
    `export TEST_EVENT_ID="${mainEvent.id}"`,
    `export TEST_CAPACITY_EVENT_ID="${capEvent.id}"`,
    `export TEST_ATTENDANCE_EVENT_ID="${attEvent.id}"`,
    `export TEST_SESSION_ID="${session.id}"`,
    `export TEST_QR_SECRET="${qrSecret}"`,
    `export TEST_VENUE_LAT="${venueLat}"`,
    `export TEST_VENUE_LNG="${venueLng}"`,
    `export LOADTEST_USERS_FILE="tests/load/.generated/users.json"`,
  ].join('\n');

  fs.writeFileSync(path.join(outDir, 'env.sh'), `${envLines}\n`, { mode: 0o600 });

  console.log('Seed complete:');
  console.log(`  Users:            ${generatedUsers.length} -> tests/load/.generated/users.json`);
  console.log(`  Env exports:      tests/load/.generated/env.sh`);
  console.log(`  Main Event ID:    ${mainEvent.id}`);
  console.log(`  Capacity Event:   ${capEvent.id}`);
  console.log(`  Attendance Sess:  ${session.id}`);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err.message);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

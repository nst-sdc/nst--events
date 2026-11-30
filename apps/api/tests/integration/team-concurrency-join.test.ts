import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { adminPrisma } from '../helpers/adminDb';
import { createTeam, joinTeam } from '../../src/modules/teams/teams.service';
import { BadRequestError } from '../../src/lib/errors';

describe('Database Concurrency & Integrity Audit: join_team Function', () => {
  let organizerId: string;
  let leaderId: string;
  let student1Id: string;
  let student2Id: string;
  let student3Id: string;
  let clubId: string;
  let eventIds: string[] = [];

  before(async () => {
    const timestamp = Date.now();

    const org = await adminPrisma.user.create({
      data: {
        email: `org_concurrent_${timestamp}@adypu.edu.in`,
        googleSub: `sub_org_${timestamp}`,
        fullName: 'Concurrency Organizer',
      },
    });
    organizerId = org.id;

    const leader = await adminPrisma.user.create({
      data: {
        email: `leader_concurrent_${timestamp}@adypu.edu.in`,
        googleSub: `sub_ldr_${timestamp}`,
        fullName: 'Concurrency Leader',
      },
    });
    leaderId = leader.id;

    const s1 = await adminPrisma.user.create({
      data: {
        email: `student1_concurrent_${timestamp}@adypu.edu.in`,
        googleSub: `sub_s1_${timestamp}`,
        fullName: 'Concurrent Candidate 1',
      },
    });
    student1Id = s1.id;

    const s2 = await adminPrisma.user.create({
      data: {
        email: `student2_concurrent_${timestamp}@adypu.edu.in`,
        googleSub: `sub_s2_${timestamp}`,
        fullName: 'Concurrent Candidate 2',
      },
    });
    student2Id = s2.id;

    const s3 = await adminPrisma.user.create({
      data: {
        email: `student3_concurrent_${timestamp}@adypu.edu.in`,
        googleSub: `sub_s3_${timestamp}`,
        fullName: 'Concurrent Candidate 3',
      },
    });
    student3Id = s3.id;

    const club = await adminPrisma.club.create({
      data: { name: `Concurrency Club ${timestamp}` },
    });
    clubId = club.id;

    await adminPrisma.clubMembership.create({
      data: { userId: organizerId, clubId, role: 'CLUB_ADMIN' },
    });
  });

  after(async () => {
    if (eventIds.length > 0) {
      await adminPrisma.$executeRaw`DELETE FROM notification_jobs;`;
      await adminPrisma.notification.deleteMany({
        where: { userId: { in: [organizerId, leaderId, student1Id, student2Id, student3Id] } },
      });
      await adminPrisma.eventRegistrationResponse.deleteMany({
        where: { eventRegistration: { eventId: { in: eventIds } } },
      });
      await adminPrisma.eventRegistration.deleteMany({
        where: { eventId: { in: eventIds } },
      });
      await adminPrisma.team.deleteMany({
        where: { eventId: { in: eventIds } },
      });
      await adminPrisma.eventClub.deleteMany({
        where: { eventId: { in: eventIds } },
      });
      await adminPrisma.event.deleteMany({
        where: { id: { in: eventIds } },
      });
    }

    await adminPrisma.clubMembership.deleteMany({ where: { clubId } });
    await adminPrisma.club.delete({ where: { id: clubId } });
    await adminPrisma.user.deleteMany({
      where: { id: { in: [organizerId, leaderId, student1Id, student2Id, student3Id] } },
    });
  });

  async function createTestEvent(overrides: {
    minimumTeamSize?: number;
    maximumTeamSize?: number;
    maxCapacity?: number;
  }) {
    const ev = await adminPrisma.event.create({
      data: {
        title: `Concurrency Event ${Date.now()}_${Math.random()}`,
        description: 'Testing PostgreSQL join_team concurrency & row locking',
        state: 'PUBLISHED',
        visibility: 'PUBLIC',
        audience: 'ALL_STUDENTS',
        eventType: 'HACKATHON',
        registrationType: 'TEAM',
        registrationCount: 0,
        maxCapacity: overrides.maxCapacity ?? null,
        startTime: new Date(Date.now() + 86400000),
        endTime: new Date(Date.now() + 172800000),
        registrationStartTime: new Date(Date.now() - 3600000),
        registrationEndTime: new Date(Date.now() + 3600000),
        createdBy: organizerId,
        metadata: {
          minimum_team_size: overrides.minimumTeamSize ?? 2,
          maximum_team_size: overrides.maximumTeamSize ?? 2,
        },
      },
    });
    eventIds.push(ev.id);

    await adminPrisma.eventClub.create({
      data: { eventId: ev.id, clubId, isPrimary: true },
    });

    return ev;
  }

  it('1. Enforces strict capacity under concurrent race for last team slot (maximum_team_size: 2)', async () => {
    // Event with minimum_team_size: 1, maximum_team_size: 2
    const event = await createTestEvent({ minimumTeamSize: 1, maximumTeamSize: 2 });

    // Leader creates team (consumes 1 slot)
    const team = await createTeam(leaderId, event.id, 'Last Slot Race Squad');
    assert.strictEqual(team.status, 'REGISTERED');

    // Exactly 1 slot remains. student1 and student2 race concurrently to join
    const joinPromises = [
      joinTeam(student1Id, team.team_id, undefined, event.id),
      joinTeam(student2Id, team.team_id, undefined, event.id),
    ];

    const results = await Promise.allSettled(joinPromises);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    // Verification 1: Exactly one succeeded
    assert.strictEqual(fulfilled.length, 1, 'Exactly one concurrent join request must succeed');
    // Verification 2: Exactly one failed
    assert.strictEqual(rejected.length, 1, 'Exactly one concurrent join request must be rejected');

    const failureReason = (rejected[0] as PromiseRejectedResult).reason;
    assert.match(
      failureReason.message,
      /Team is full/i,
      'Rejected request must report team capacity exceeded (U0021)'
    );

    // Verification 3: Team capacity in DB is strictly 2, never 3
    const actualMemberCount = await adminPrisma.eventRegistration.count({
      where: { teamId: team.team_id, deletedAt: null, registrationStatus: { not: 'CANCELLED' } },
    });
    assert.strictEqual(actualMemberCount, 2, 'Total active team members in DB must strictly equal maximum_team_size (2)');
  });

  it('2. Prevents duplicate membership under simultaneous requests from the same student', async () => {
    // Event with 2 slots available (minimum_team_size: 1, maximum_team_size: 3)
    const event = await createTestEvent({ minimumTeamSize: 1, maximumTeamSize: 3 });

    const team = await createTeam(leaderId, event.id, 'Duplicate Prevention Squad');
    assert.strictEqual(team.status, 'REGISTERED');

    // student3 fires two simultaneous join requests for the same squad
    const duplicateAttempts = await Promise.allSettled([
      joinTeam(student3Id, team.team_id, undefined, event.id),
      joinTeam(student3Id, team.team_id, undefined, event.id),
    ]);

    const fulfilled = duplicateAttempts.filter((r) => r.status === 'fulfilled');
    const rejected = duplicateAttempts.filter((r) => r.status === 'rejected');

    assert.strictEqual(fulfilled.length, 1, 'Exactly one simultaneous request from same student can succeed');
    assert.strictEqual(rejected.length, 1, 'Duplicate simultaneous request from same student must be rejected');

    const duplicateError = (rejected[0] as PromiseRejectedResult).reason;
    assert.match(
      duplicateError.message,
      /Already in a team/i,
      'Duplicate request must be rejected with already in a team (U0020)'
    );

    // Verify database contains exactly one active registration for student3
    const userRegs = await adminPrisma.eventRegistration.findMany({
      where: { eventId: event.id, userId: student3Id, deletedAt: null },
    });
    assert.strictEqual(userRegs.length, 1, 'Database must have exactly 1 registration row for the student');
  });

  it('3. Rejects join request when squad belongs to a different event than expectedEventId', async () => {
    const event1 = await createTestEvent({ minimumTeamSize: 2, maximumTeamSize: 4 });
    const event2 = await createTestEvent({ minimumTeamSize: 2, maximumTeamSize: 4 });

    const team = await createTeam(leaderId, event1.id, 'Cross Event Target Squad');

    await assert.rejects(
      async () => {
        // Attempting to join team belonging to event1 using event2
        await joinTeam(student1Id, team.team_id, undefined, event2.id);
      },
      (err: any) => {
        assert.ok(err instanceof BadRequestError);
        assert.strictEqual(err.message, 'This squad does not belong to this event');
        return true;
      }
    );
  });
});


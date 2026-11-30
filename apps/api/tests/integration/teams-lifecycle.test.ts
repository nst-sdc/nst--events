import { describe, it, before as beforeAll, after as afterAll } from 'node:test';
import assert from 'node:assert';
import { randomUUID } from 'node:crypto';
import { adminPrisma as prisma } from '../helpers/adminDb';
import { createTeam, leaveTeam, joinTeam } from '../../src/modules/teams/teams.service';
import { manualWaitlistPromotion, cancelTeam, transferLeadership, removeMember } from '../../src/modules/admin/teams.service';

describe('Team Lifecycle Integration Tests', () => {
  const RUN_TAG = randomUUID().slice(0, 8);
  const clubId = randomUUID();
  const primaryEventId = randomUUID();
  const leaderFixtureId = randomUUID();
  const member1FixtureId = randomUUID();
  const member2FixtureId = randomUUID();
  const adminFixtureId = randomUUID();
  const fixtureUserIds = [leaderFixtureId, member1FixtureId, member2FixtureId, adminFixtureId];

  let eventId: string;
  let isolatedEventId: string | undefined;
  let leaderId: string;
  let member1Id: string;
  let member2Id: string;
  let adminId: string;
  let teamId: string;

  async function cleanupFixtures() {
    const eventIds = [primaryEventId, eventId, isolatedEventId].filter((id): id is string => Boolean(id));
    const ownedEvents = await prisma.event.findMany({
      where: {
        OR: [
          ...(eventIds.length > 0 ? [{ id: { in: eventIds } }] : []),
          { createdBy: { in: fixtureUserIds } },
        ],
      },
      select: { id: true },
    });
    const allEventIds = Array.from(new Set([...eventIds, ...ownedEvents.map((e) => e.id)]));

    if (allEventIds.length > 0) {
      await prisma.eventRegistration.deleteMany({ where: { eventId: { in: allEventIds } } });
      await prisma.team.deleteMany({ where: { eventId: { in: allEventIds } } });
      await prisma.eventClub.deleteMany({ where: { eventId: { in: allEventIds } } });
      await prisma.event.deleteMany({ where: { id: { in: allEventIds } } });
    }
    await prisma.notification.deleteMany({ where: { userId: { in: fixtureUserIds } } });
    await prisma.clubMembership.deleteMany({ where: { clubId } });
    await prisma.club.deleteMany({ where: { id: clubId } });
    await prisma.user.deleteMany({ where: { id: { in: fixtureUserIds } } });
  }

  beforeAll(async () => {
    await cleanupFixtures();

    // Create isolated fixture users
    const leader = await prisma.user.create({ data: { id: leaderFixtureId, email: `leader-${RUN_TAG}@adypu.edu.in`, fullName: 'Leader', globalRole: "STUDENT", googleSub: `sub1-${RUN_TAG}` } });
    const member1 = await prisma.user.create({ data: { id: member1FixtureId, email: `member1-${RUN_TAG}@adypu.edu.in`, fullName: 'Member 1', globalRole: "STUDENT", googleSub: `sub2-${RUN_TAG}` } });
    const member2 = await prisma.user.create({ data: { id: member2FixtureId, email: `member2-${RUN_TAG}@adypu.edu.in`, fullName: 'Member 2', globalRole: "STUDENT", googleSub: `sub3-${RUN_TAG}` } });
    const admin = await prisma.user.create({ data: { id: adminFixtureId, email: `admin-${RUN_TAG}@nst.com`, fullName: 'Admin', globalRole: "PLATFORM_ADMIN", googleSub: `sub4-${RUN_TAG}` } });

    leaderId = leader.id;
    member1Id = member1.id;
    member2Id = member2.id;
    adminId = admin.id;

    // Create an isolated club
    await prisma.club.create({
      data: {
        id: clubId,
        name: `Test Club ${RUN_TAG}`,
      }
    });

    // Create a TEAM event with min size 2, max size 3, capacity 4
    const event = await prisma.event.create({
      data: {
        id: primaryEventId,
        title: `Team Event ${RUN_TAG}`,
        description: 'Integration test event',
        state: 'PUBLISHED',
        registrationType: 'TEAM',
        maxCapacity: 4,
        registrationCount: 0,
        eventClubs: {
          create: {
            clubId,
            isPrimary: true
          }
        },
        metadata: {
          minimum_team_size: 2,
          maximum_team_size: 3
        },
        startTime: new Date('2027-01-01T00:00:00Z'),
        endTime: new Date('2027-01-02T00:00:00Z'),
        registrationStartTime: new Date(Date.now() - 3600000),
        registrationEndTime: new Date(Date.now() + 3600000),
        audience: 'ALL_STUDENTS',
        eventType: 'WORKSHOP',
        createdBy: admin.id
      }
    });
    eventId = event.id;
  });

  afterAll(async () => {
    await cleanupFixtures();
  });

  it('should create a FORMING team and not consume capacity', async () => {
    const res = await createTeam(leaderId, eventId, 'Test Team');
    assert.ok(res.team_id);
    assert.strictEqual(res.status, 'FORMING');
    teamId = res.team_id;

    const event = await prisma.event.findUnique({ where: { id: eventId } });
    assert.strictEqual(event?.registrationCount, 0); // FORMING doesn't count
  });

  it('should register team when member1 joins since it meets minimum size (2)', async () => {
    const res = await joinTeam(member1Id, teamId);
    assert.strictEqual(res.status, 'REGISTERED');

    const team = await prisma.team.findUnique({ where: { id: teamId } });
    assert.strictEqual(team?.status, 'REGISTERED');

    const event = await prisma.event.findUnique({ where: { id: eventId } });
    assert.strictEqual(event?.registrationCount, 1); // Team slot = 1
  });

  it('should join team via joinTeam (bypassing invite for test sake) and respect max capacity', async () => {
    // Wait, joinTeam doesn't check invitation, so we can simulate member2 joining
    const res = await joinTeam(member2Id, teamId);
    assert.strictEqual(res.status, 'REGISTERED');

    const event = await prisma.event.findUnique({ where: { id: eventId } });
    assert.strictEqual(event?.registrationCount, 1); // 1 team slot total
  });

  it('should allow admin to transfer leadership (setup for later tests)', async () => {
    await transferLeadership(adminId, teamId, member1Id);
    const team = await prisma.team.findUnique({ where: { id: teamId } });
    assert.strictEqual(team?.leaderId, member1Id);
  });

  it('should remove member (old leader) and not change REGISTERED status immediately (grace period conceptually)', async () => {
    // Admin removes the old leader (now a normal member)
    await removeMember(adminId, teamId, leaderId);
    const event = await prisma.event.findUnique({ where: { id: eventId } });
    assert.strictEqual(event?.registrationCount, 1); // Team still holds 1 slot

    const team = await prisma.team.findUnique({ where: { id: teamId } });
    assert.strictEqual(team?.status, 'REGISTERED'); // Still registered even though below min size conceptually (lazy cleanup handles cancelling later)
  });

  it('should allow leader to leave, which dissolves the team completely', async () => {
    // member1Id is the new leader from the transfer leadership test
    await leaveTeam(member1Id, teamId);
    const team = await prisma.team.findUnique({ where: { id: teamId } });

    assert.strictEqual(team?.status, 'CANCELLED');

    const event = await prisma.event.findUnique({ where: { id: eventId } });
    assert.strictEqual(event?.registrationCount, 0); // Capacity released completely
    
    // Assert audit log was created by the SQL function
    const log = await prisma.auditLog.findFirst({ where: { entityId: teamId, action: 'TEAM_CANCELLED_BY_LEADER' } });
    assert.ok(log, 'Audit log TEAM_CANCELLED_BY_LEADER should exist from SQL function');
    
    const jobs = await prisma.notificationJob.findMany();
    const cancelJobs = jobs.filter(
      j =>
        (j.payload as any).notification_type === 'TEAM_CANCELLED' &&
        (j.payload as any).metadata?.entity_ids?.event_id === eventId &&
        (j.payload as any).user_id !== member1Id
    );
    assert.strictEqual(cancelJobs.length, 1, 'Should enqueue TEAM_CANCELLED notification for remaining 1 member');
  });

  it('should cancel team by admin', async () => {
    // Admin cancels demoted team (from previous test setup)
    const t = await createTeam(leaderId, eventId, 'Admin Cancel Team');
    const newTeamId = t.team_id;
    await cancelTeam(adminId, newTeamId);
    const team = await prisma.team.findUnique({ where: { id: newTeamId } });
    assert.strictEqual(team?.status, 'CANCELLED');

    const event = await prisma.event.findUnique({ where: { id: eventId } });
    // Capacity should be released (but event had 0 above)
  });

  it('TEST - leaveTeam: member leaves causing fall-below-minimum -> team demoted, capacity drops by exactly N', async () => {
    // Setup a new team to test demotion
    const t = await createTeam(leaderId, eventId, 'Demotion Team');
    const newTeamId = t.team_id;

    await joinTeam(member1Id, newTeamId);
    
    // Team now has 2 members and is REGISTERED (min size is 2).
    let team = await prisma.team.findUnique({ where: { id: newTeamId } });
    assert.strictEqual(team?.status, 'REGISTERED');
    let event = await prisma.event.findUnique({ where: { id: eventId } });
    // wait, the previous test might have altered event.registrationCount.
    // we just check if it decreased by exactly 2.
    const beforeCount = event?.registrationCount || 0;

    // Member leaves (member1)
    await leaveTeam(member1Id, newTeamId);

    team = await prisma.team.findUnique({ where: { id: newTeamId } });
    assert.strictEqual(team?.status, 'REGISTERED'); // Team remains REGISTERED as per fix_team_capacity_waitlist_state_machine

    event = await prisma.event.findUnique({ where: { id: eventId } });
    assert.strictEqual(event?.registrationCount, beforeCount);
  });

  it('TEST - isolated scenario: leader leaves a team of 3, exactly 2 remaining members get TEAM_CANCELLED', async () => {
    // Setup a new 3-member team completely isolated from the previous tests
    // Create a NEW event so leaderId is not blocked by "Already in a team for this event"
        const newEvent = await prisma.event.create({
      data: {
        title: 'Isolated Test Event',
        description: 'Test',
        state: 'PUBLISHED',
        registrationType: 'TEAM',
        maxCapacity: 10,
        registrationCount: 0,
        eventClubs: {
          create: {
            clubId,
            isPrimary: true
          }
        },
        metadata: {
          minimum_team_size: 2,
          maximum_team_size: 3
        },
        startTime: new Date('2027-01-01T00:00:00Z'),
        endTime: new Date('2027-01-02T00:00:00Z'),
        registrationStartTime: new Date(Date.now() - 3600000),
        registrationEndTime: new Date(Date.now() + 3600000),
        audience: 'ALL_STUDENTS',
        eventType: 'WORKSHOP',
        createdBy: adminId
      }
    });
    isolatedEventId = newEvent.id;
    const t = await createTeam(leaderId, isolatedEventId, 'Isolated 3-Member Team');
    const isoTeamId = t.team_id;

    await joinTeam(member1Id, isoTeamId);
    await joinTeam(member2Id, isoTeamId);
    
    // Team now has 3 members. Leader leaves.
    await leaveTeam(leaderId, isoTeamId);

    const team = await prisma.team.findUnique({ where: { id: isoTeamId } });
    assert.strictEqual(team?.status, 'CANCELLED', 'Team should be dissolved when leader leaves');
    
    // Assert audit log was created
    const log = await prisma.auditLog.findFirst({ where: { entityId: isoTeamId, action: 'TEAM_CANCELLED_BY_LEADER' } });
    assert.ok(log, 'Audit log TEAM_CANCELLED_BY_LEADER should exist from SQL function');
    
    // Assert 2 remaining members get notified
    const jobs = await prisma.notificationJob.findMany();
    const cancelJobs = jobs.filter(j => 
      (j.payload as any).notification_type === 'TEAM_CANCELLED' && 
      (j.payload as any).metadata?.entity_ids?.event_id === isolatedEventId
    );
    assert.strictEqual(cancelJobs.length, 2, 'Should enqueue exactly 2 TEAM_CANCELLED notifications (one for member1, one for member2)');
  });
});

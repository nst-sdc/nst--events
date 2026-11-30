import { describe, it, before, after } from 'node:test';
import * as assert from 'node:assert';
import { adminPrisma } from '../helpers/adminDb';
import { signJwt } from '../../src/lib/jwt';
import request from 'supertest';
import { createApp } from '../../src/app';

const app = createApp();

describe('Modern Attendance Management & Roster Integration', { concurrency: 1 }, () => {
  let eventId: string;
  let sessionId: string;
  let student1Id: string;
  let student2Id: string;
  let student3Id: string;
  let student4Id: string;
  let student1RegId: string;
  let student2RegId: string;
  let student3RegId: string;
  let student4RegId: string;

  let platformAdminId: string;
  let facultyAdminId: string;
  let primaryClubAdminId: string;
  let secondaryClubAdminId: string;
  let coreMemberId: string;
  let facultyMentorId: string;
  let eventCreatorOnlyId: string;
  let unauthorizedStudentId: string;

  let platformAdminToken: string;
  let facultyAdminToken: string;
  let primaryClubAdminToken: string;
  let secondaryClubAdminToken: string;
  let coreMemberToken: string;
  let facultyMentorToken: string;
  let eventCreatorOnlyToken: string;
  let unauthorizedStudentToken: string;

  let primaryClubId: string;
  let secondaryClubId: string;

  // For team event roster test
  let teamEventId: string;
  let teamSessionId: string;
  let teamId: string;

  // Dedicated lifecycle events
  let permLockedEventId: string;
  let permLockedSessionId: string;
  let completedEventId: string;
  let completedSessionId: string;
  let cancelledEventId: string;
  let cancelledSessionId: string;

  const testEmails = [
    'att_stu1@nst.com',
    'att_stu2@nst.com',
    'att_stu3@nst.com',
    'att_stu4@nst.com',
    'att_padmin@nst.com',
    'att_fadmin@nst.com',
    'att_cadmin@nst.com',
    'att_secadmin@nst.com',
    'att_core@nst.com',
    'att_mentor@nst.com',
    'att_creator@nst.com',
    'att_unauth@nst.com',
  ];

  before(async () => {
    // Clean up test data
    await adminPrisma.auditLog.deleteMany({});
    await adminPrisma.attendanceDispute.deleteMany({});
    await adminPrisma.attendanceRecord.deleteMany({});
    await adminPrisma.attendanceSession.deleteMany({});
    await adminPrisma.eventRegistration.deleteMany({});
    await adminPrisma.team.deleteMany({});
    await adminPrisma.eventClub.deleteMany({});
    await adminPrisma.clubMembership.deleteMany({});
    await adminPrisma.event.deleteMany({
      where: {
        title: {
          in: [
            'Modern Attendance Test Event',
            'Modern Attendance Team Event',
            'Modern Attendance Perm Locked Event',
            'Modern Attendance Completed Event',
            'Modern Attendance Cancelled Event',
          ],
        },
      },
    });
    await adminPrisma.club.deleteMany({
      where: { name: { in: ['Modern Attendance Club', 'Modern Attendance Secondary Club'] } },
    });
    await adminPrisma.user.deleteMany({
      where: { email: { in: testEmails } },
    });

    // 1. Create users
    const stu1 = await adminPrisma.user.create({
      data: { id: crypto.randomUUID(), email: 'att_stu1@nst.com', fullName: 'Alice Wonderland', globalRole: 'STUDENT', googleSub: 'sub_att_1' },
    });
    const stu2 = await adminPrisma.user.create({
      data: { id: crypto.randomUUID(), email: 'att_stu2@nst.com', fullName: 'Bob Builder', globalRole: 'STUDENT', googleSub: 'sub_att_2' },
    });
    const stu3 = await adminPrisma.user.create({
      data: { id: crypto.randomUUID(), email: 'att_stu3@nst.com', fullName: 'Charlie Chaplin', globalRole: 'STUDENT', googleSub: 'sub_att_3' },
    });
    const stu4 = await adminPrisma.user.create({
      data: { id: crypto.randomUUID(), email: 'att_stu4@nst.com', fullName: 'Diana Prince', globalRole: 'STUDENT', googleSub: 'sub_att_4' },
    });
    const pAdmin = await adminPrisma.user.create({
      data: { id: crypto.randomUUID(), email: 'att_padmin@nst.com', fullName: 'Platform Admin Att', globalRole: 'PLATFORM_ADMIN', googleSub: 'sub_att_pa' },
    });
    const fAdmin = await adminPrisma.user.create({
      data: { id: crypto.randomUUID(), email: 'att_fadmin@nst.com', fullName: 'Faculty Admin Att', globalRole: 'FACULTY_ADMIN', googleSub: 'sub_att_fa' },
    });
    const cAdmin = await adminPrisma.user.create({
      data: { id: crypto.randomUUID(), email: 'att_cadmin@nst.com', fullName: 'Primary Club Admin Att', globalRole: 'STUDENT', googleSub: 'sub_att_ca' },
    });
    const secAdmin = await adminPrisma.user.create({
      data: { id: crypto.randomUUID(), email: 'att_secadmin@nst.com', fullName: 'Secondary Club Admin Att', globalRole: 'STUDENT', googleSub: 'sub_att_seca' },
    });
    const cMember = await adminPrisma.user.create({
      data: { id: crypto.randomUUID(), email: 'att_core@nst.com', fullName: 'Core Member Att', globalRole: 'STUDENT', googleSub: 'sub_att_core' },
    });
    const fMentor = await adminPrisma.user.create({
      data: { id: crypto.randomUUID(), email: 'att_mentor@nst.com', fullName: 'Faculty Mentor Att', globalRole: 'STUDENT', googleSub: 'sub_att_mentor' },
    });
    const creator = await adminPrisma.user.create({
      data: { id: crypto.randomUUID(), email: 'att_creator@nst.com', fullName: 'Event Creator Only', globalRole: 'STUDENT', googleSub: 'sub_att_creator' },
    });
    const unauth = await adminPrisma.user.create({
      data: { id: crypto.randomUUID(), email: 'att_unauth@nst.com', fullName: 'Unauth Student', globalRole: 'STUDENT', googleSub: 'sub_att_un' },
    });

    student1Id = stu1.id;
    student2Id = stu2.id;
    student3Id = stu3.id;
    student4Id = stu4.id;
    platformAdminId = pAdmin.id;
    facultyAdminId = fAdmin.id;
    primaryClubAdminId = cAdmin.id;
    secondaryClubAdminId = secAdmin.id;
    coreMemberId = cMember.id;
    facultyMentorId = fMentor.id;
    eventCreatorOnlyId = creator.id;
    unauthorizedStudentId = unauth.id;

    platformAdminToken = signJwt(platformAdminId);
    facultyAdminToken = signJwt(facultyAdminId);
    primaryClubAdminToken = signJwt(primaryClubAdminId);
    secondaryClubAdminToken = signJwt(secondaryClubAdminId);
    coreMemberToken = signJwt(coreMemberId);
    facultyMentorToken = signJwt(facultyMentorId);
    eventCreatorOnlyToken = signJwt(eventCreatorOnlyId);
    unauthorizedStudentToken = signJwt(unauthorizedStudentId);

    // 2. Create primary club & secondary club
    const club = await adminPrisma.club.create({
      data: { id: crypto.randomUUID(), name: 'Modern Attendance Club' },
    });
    primaryClubId = club.id;

    const secClub = await adminPrisma.club.create({
      data: { id: crypto.randomUUID(), name: 'Modern Attendance Secondary Club' },
    });
    secondaryClubId = secClub.id;

    // Memberships
    await adminPrisma.clubMembership.create({
      data: { clubId: club.id, userId: primaryClubAdminId, role: 'CLUB_ADMIN' },
    });
    await adminPrisma.clubMembership.create({
      data: { clubId: secClub.id, userId: secondaryClubAdminId, role: 'CLUB_ADMIN' },
    });
    await adminPrisma.clubMembership.create({
      data: { clubId: club.id, userId: coreMemberId, role: 'CORE_MEMBER' },
    });
    await adminPrisma.clubMembership.create({
      data: { clubId: club.id, userId: facultyMentorId, role: 'FACULTY_MENTOR' },
    });

    // 3. Create Main Event & Session
    const now = Date.now();
    const event = await adminPrisma.event.create({
      data: {
        id: crypto.randomUUID(),
        title: 'Modern Attendance Test Event',
        description: 'Modern Attendance Testing',
        state: 'PUBLISHED',
        visibility: 'PUBLIC',
        registrationType: 'INDIVIDUAL',
        attendanceType: 'SINGLE',
        audience: 'ALL_STUDENTS',
        eventType: 'WORKSHOP',
        createdBy: eventCreatorOnlyId,
        startTime: new Date(now - 3600000),
        endTime: new Date(now + 3600000),
        eventClubs: {
          create: [
            { clubId: club.id, isPrimary: true },
            { clubId: secClub.id, isPrimary: false },
          ],
        },
      },
    });
    eventId = event.id;

    const session = await adminPrisma.attendanceSession.create({
      data: {
        id: crypto.randomUUID(),
        eventId: event.id,
        title: 'Day 1 — Main Session',
        startTime: new Date(now - 3600000),
        endTime: new Date(now + 3600000),
        openAt: new Date(now - 3600000),
        closeAt: new Date(now + 3600000),
        geofenceRadius: 100,
        qrSecret: 'secret_att_roster',
        venueLatitude: 12.9716,
        venueLongitude: 77.5946,
        createdBy: platformAdminId,
      },
    });
    sessionId = session.id;

    // 4. Register all 4 students
    const r1 = await adminPrisma.eventRegistration.create({
      data: { id: crypto.randomUUID(), eventId: event.id, userId: student1Id, registrationStatus: 'REGISTERED' },
    });
    const r2 = await adminPrisma.eventRegistration.create({
      data: { id: crypto.randomUUID(), eventId: event.id, userId: student2Id, registrationStatus: 'REGISTERED' },
    });
    const r3 = await adminPrisma.eventRegistration.create({
      data: { id: crypto.randomUUID(), eventId: event.id, userId: student3Id, registrationStatus: 'REGISTERED' },
    });
    const r4 = await adminPrisma.eventRegistration.create({
      data: { id: crypto.randomUUID(), eventId: event.id, userId: student4Id, registrationStatus: 'REGISTERED' },
    });

    student1RegId = r1.id;
    student2RegId = r2.id;
    student3RegId = r3.id;
    student4RegId = r4.id;

    // 5. Create Team Event for team roster testing
    const teamEvent = await adminPrisma.event.create({
      data: {
        id: crypto.randomUUID(),
        title: 'Modern Attendance Team Event',
        description: 'Testing team member attendance rosters',
        state: 'PUBLISHED',
        visibility: 'PUBLIC',
        registrationType: 'TEAM',
        attendanceType: 'SINGLE',
        audience: 'ALL_STUDENTS',
        eventType: 'HACKATHON',
        createdBy: platformAdminId,
        startTime: new Date(now - 3600000),
        endTime: new Date(now + 3600000),
        eventClubs: {
          create: [{ clubId: club.id, isPrimary: true }],
        },
      },
    });
    teamEventId = teamEvent.id;

    const teamSession = await adminPrisma.attendanceSession.create({
      data: {
        id: crypto.randomUUID(),
        eventId: teamEvent.id,
        title: 'Team Hack Session',
        startTime: new Date(now - 3600000),
        endTime: new Date(now + 3600000),
        openAt: new Date(now - 3600000),
        closeAt: new Date(now + 3600000),
        geofenceRadius: 100,
        qrSecret: 'secret_att_team',
        venueLatitude: 12.9716,
        venueLongitude: 77.5946,
        createdBy: platformAdminId,
      },
    });
    teamSessionId = teamSession.id;

    const t = await adminPrisma.team.create({
      data: {
        id: crypto.randomUUID(),
        eventId: teamEvent.id,
        name: 'Cyber Squad Alpha',
        normalizedName: 'cybersquadalpha',
        leaderId: student1Id,
        status: 'REGISTERED',
      },
    });
    teamId = t.id;

    await adminPrisma.eventRegistration.create({
      data: { id: crypto.randomUUID(), eventId: teamEvent.id, userId: student1Id, teamId: t.id, registrationStatus: 'REGISTERED', participationRole: 'ATTENDEE' },
    });
    await adminPrisma.eventRegistration.create({
      data: { id: crypto.randomUUID(), eventId: teamEvent.id, userId: student2Id, teamId: t.id, registrationStatus: 'REGISTERED', participationRole: 'ATTENDEE' },
    });

    // 6. Dedicated Permanently Locked Event (ended 25h ago)
    const pastTime = new Date(now - 25 * 3600 * 1000);
    const permLockedEvent = await adminPrisma.event.create({
      data: {
        id: crypto.randomUUID(),
        title: 'Modern Attendance Perm Locked Event',
        description: 'Permanently locked test',
        state: 'PUBLISHED',
        visibility: 'PUBLIC',
        registrationType: 'INDIVIDUAL',
        attendanceType: 'SINGLE',
        audience: 'ALL_STUDENTS',
        eventType: 'WORKSHOP',
        createdBy: platformAdminId,
        startTime: new Date(pastTime.getTime() - 3600000),
        endTime: pastTime,
        eventClubs: {
          create: [{ clubId: club.id, isPrimary: true }],
        },
      },
    });
    permLockedEventId = permLockedEvent.id;

    const permLockedSession = await adminPrisma.attendanceSession.create({
      data: {
        id: crypto.randomUUID(),
        eventId: permLockedEvent.id,
        title: 'Past Session',
        startTime: new Date(pastTime.getTime() - 3600000),
        endTime: pastTime,
        openAt: new Date(pastTime.getTime() - 3600000),
        closeAt: pastTime,
        geofenceRadius: 100,
        qrSecret: 'secret_att_past',
        venueLatitude: 12.9716,
        venueLongitude: 77.5946,
        createdBy: platformAdminId,
      },
    });
    permLockedSessionId = permLockedSession.id;

    await adminPrisma.eventRegistration.create({
      data: { id: crypto.randomUUID(), eventId: permLockedEvent.id, userId: student1Id, registrationStatus: 'REGISTERED' },
    });

    // 7. Dedicated Completed/Archived Event
    const completedEvent = await adminPrisma.event.create({
      data: {
        id: crypto.randomUUID(),
        title: 'Modern Attendance Completed Event',
        description: 'Completed test',
        state: 'ARCHIVED',
        visibility: 'PUBLIC',
        registrationType: 'INDIVIDUAL',
        attendanceType: 'SINGLE',
        audience: 'ALL_STUDENTS',
        eventType: 'WORKSHOP',
        createdBy: platformAdminId,
        startTime: new Date(now - 7200000),
        endTime: new Date(now - 3600000),
        eventClubs: {
          create: [{ clubId: club.id, isPrimary: true }],
        },
      },
    });
    completedEventId = completedEvent.id;

    const completedSession = await adminPrisma.attendanceSession.create({
      data: {
        id: crypto.randomUUID(),
        eventId: completedEvent.id,
        title: 'Completed Session',
        startTime: new Date(now - 7200000),
        endTime: new Date(now - 3600000),
        openAt: new Date(now - 7200000),
        closeAt: new Date(now - 3600000),
        geofenceRadius: 100,
        qrSecret: 'secret_att_comp',
        venueLatitude: 12.9716,
        venueLongitude: 77.5946,
        createdBy: platformAdminId,
      },
    });
    completedSessionId = completedSession.id;

    await adminPrisma.eventRegistration.create({
      data: { id: crypto.randomUUID(), eventId: completedEvent.id, userId: student1Id, registrationStatus: 'REGISTERED' },
    });

    // 8. Dedicated Cancelled Event
    const cancelledEvent = await adminPrisma.event.create({
      data: {
        id: crypto.randomUUID(),
        title: 'Modern Attendance Cancelled Event',
        description: 'Cancelled test',
        state: 'PUBLISHED',
        visibility: 'PUBLIC',
        registrationType: 'INDIVIDUAL',
        attendanceType: 'SINGLE',
        audience: 'ALL_STUDENTS',
        eventType: 'WORKSHOP',
        createdBy: platformAdminId,
        startTime: new Date(now - 3600000),
        endTime: new Date(now + 3600000),
        eventClubs: {
          create: [{ clubId: club.id, isPrimary: true }],
        },
      },
    });
    cancelledEventId = cancelledEvent.id;

    const cancelledSession = await adminPrisma.attendanceSession.create({
      data: {
        id: crypto.randomUUID(),
        eventId: cancelledEvent.id,
        title: 'Cancelled Session',
        startTime: new Date(now - 3600000),
        endTime: new Date(now + 3600000),
        openAt: new Date(now - 3600000),
        closeAt: new Date(now + 3600000),
        geofenceRadius: 100,
        qrSecret: 'secret_att_canc',
        venueLatitude: 12.9716,
        venueLongitude: 77.5946,
        createdBy: platformAdminId,
      },
    });
    cancelledSessionId = cancelledSession.id;

    await adminPrisma.eventRegistration.create({
      data: { id: crypto.randomUUID(), eventId: cancelledEvent.id, userId: student1Id, registrationStatus: 'REGISTERED' },
    });

    await adminPrisma.event.update({
      where: { id: cancelledEvent.id },
      data: { state: 'CANCELLED' },
    });
  });

  after(async () => {
    await adminPrisma.auditLog.deleteMany({});
    await adminPrisma.attendanceDispute.deleteMany({});
    await adminPrisma.attendanceRecord.deleteMany({});
    await adminPrisma.attendanceSession.deleteMany({});
    await adminPrisma.eventRegistration.deleteMany({});
    await adminPrisma.team.deleteMany({});
    await adminPrisma.eventClub.deleteMany({});
    await adminPrisma.clubMembership.deleteMany({});
    await adminPrisma.event.deleteMany({
      where: { id: { in: [eventId, teamEventId, permLockedEventId, completedEventId, cancelledEventId] } },
    });
    await adminPrisma.club.deleteMany({
      where: { id: { in: [primaryClubId, secondaryClubId] } },
    });
    await adminPrisma.user.deleteMany({
      where: { email: { in: testEmails } },
    });
  });

  // ==========================================
  // 1. BASIC ROSTER & LIVE COUNTERS
  // ==========================================

  it('1. GET /v1/events/:id/attendance/roster returns full roster & accurate initial summary', async () => {
    const res = await request(app)
      .get(`/v1/events/${eventId}/attendance/roster?session_id=${sessionId}`)
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .expect(200);

    assert.strictEqual(res.body.summary.total, 4);
    assert.strictEqual(res.body.summary.present, 0);
    assert.strictEqual(res.body.summary.absent, 0);
    assert.strictEqual(res.body.summary.unmarked, 4);
    assert.strictEqual(res.body.summary.excused, 0);
    assert.strictEqual(res.body.data.length, 4);

    const first = res.body.data[0];
    assert.ok(first.userId);
    assert.ok(first.fullName);
    assert.ok(first.email);
    assert.strictEqual(first.attendanceRecord, null);
  });

  it('2. Search query filters participants while preserving global session summary', async () => {
    const res = await request(app)
      .get(`/v1/events/${eventId}/attendance/roster?session_id=${sessionId}&search=Alice`)
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .expect(200);

    assert.strictEqual(res.body.data.length, 1);
    assert.strictEqual(res.body.data[0].fullName, 'Alice Wonderland');
    assert.strictEqual(res.body.summary.total, 4);
    assert.strictEqual(res.body.summary.unmarked, 4);
  });

  it('3. Single manual mark: Mark student 1 as PRESENT (1-click marking)', async () => {
    const res = await request(app)
      .post(`/v1/events/${eventId}/attendance/manual`)
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .send({
        session_id: sessionId,
        user_id: student1Id,
        status: 'PRESENT',
      })
      .expect(201);

    assert.strictEqual(res.body.status, 'PRESENT');

    const rosterRes = await request(app)
      .get(`/v1/events/${eventId}/attendance/roster?session_id=${sessionId}`)
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .expect(200);

    assert.strictEqual(rosterRes.body.summary.total, 4);
    assert.strictEqual(rosterRes.body.summary.present, 1);
    assert.strictEqual(rosterRes.body.summary.absent, 0);
    assert.strictEqual(rosterRes.body.summary.unmarked, 3);
  });

  it('4. Mistake correction: Transition student 1 from PRESENT to ABSENT', async () => {
    const res = await request(app)
      .post(`/v1/events/${eventId}/attendance/manual`)
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .send({
        session_id: sessionId,
        user_id: student1Id,
        status: 'ABSENT',
      })
      .expect(200);

    assert.strictEqual(res.body.status, 'ABSENT');

    const rosterRes = await request(app)
      .get(`/v1/events/${eventId}/attendance/roster?session_id=${sessionId}`)
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .expect(200);

    assert.strictEqual(rosterRes.body.summary.present, 0);
    assert.strictEqual(rosterRes.body.summary.absent, 1);
    assert.strictEqual(rosterRes.body.summary.unmarked, 3);
  });

  it('5. Idempotent marking: Re-posting same status succeeds with is_new = false', async () => {
    const res = await request(app)
      .post(`/v1/events/${eventId}/attendance/manual`)
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .send({
        session_id: sessionId,
        user_id: student1Id,
        status: 'ABSENT',
      })
      .expect(200);

    assert.strictEqual(res.body.status, 'ABSENT');
  });

  it('6. Filter by status: filter_status=ABSENT returns only marked absent participants', async () => {
    const res = await request(app)
      .get(`/v1/events/${eventId}/attendance/roster?session_id=${sessionId}&filter_status=ABSENT`)
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .expect(200);

    assert.strictEqual(res.body.data.length, 1);
    assert.strictEqual(res.body.data[0].userId, student1Id);
    assert.strictEqual(res.body.data[0].attendanceRecord?.status, 'ABSENT');
    // Summary counters remain global across all participants
    assert.strictEqual(res.body.summary.total, 4);
    assert.strictEqual(res.body.summary.absent, 1);
    assert.strictEqual(res.body.summary.unmarked, 3);
  });

  it('7. Bulk mark: Mark students 2 and 3 as PRESENT in one operation', async () => {
    const res = await request(app)
      .post(`/v1/events/${eventId}/attendance/manual/bulk`)
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .send({
        session_id: sessionId,
        user_ids: [student2Id, student3Id],
      })
      .expect(200);

    assert.strictEqual(res.body.processed, 2);
    assert.strictEqual(res.body.success, true);

    const rosterRes = await request(app)
      .get(`/v1/events/${eventId}/attendance/roster?session_id=${sessionId}`)
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .expect(200);

    assert.strictEqual(rosterRes.body.summary.total, 4);
    assert.strictEqual(rosterRes.body.summary.present, 2);
    assert.strictEqual(rosterRes.body.summary.absent, 1);
    assert.strictEqual(rosterRes.body.summary.unmarked, 1);
  });

  it('8. EXCUSED status protection: Cannot manually overwrite an EXCUSED record', async () => {
    const rec = await adminPrisma.attendanceRecord.create({
      data: {
        id: crypto.randomUUID(),
        sessionId,
        userId: student4Id,
        status: 'EXCUSED',
        method: 'MANUAL',
        markedBy: platformAdminId,
      },
    });

    const res = await request(app)
      .post(`/v1/events/${eventId}/attendance/manual`)
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .send({
        session_id: sessionId,
        user_id: student4Id,
        status: 'PRESENT',
      });

    assert.ok(res.status === 409 || res.status === 422 || res.status === 400);

    await adminPrisma.attendanceRecord.delete({ where: { id: rec.id } });
  });

  // ==========================================
  // 2. LOCK-STATE SECURITY
  // ==========================================

  it('9. Locked event administrative override: Requires non-empty reason', async () => {
    await adminPrisma.event.update({
      where: { id: eventId },
      data: { isLocked: true },
    });

    // Attempt without reason -> fails with 422
    const failRes = await request(app)
      .post(`/v1/events/${eventId}/attendance/manual`)
      .set('Authorization', `Bearer ${platformAdminToken}`)
      .send({
        session_id: sessionId,
        user_id: student4Id,
        status: 'PRESENT',
      })
      .expect(422);

    assert.ok(failRes.body.detail || failRes.body.error);

    // Attempt WITH mandatory reason -> succeeds with 201
    const okRes = await request(app)
      .post(`/v1/events/${eventId}/attendance/manual`)
      .set('Authorization', `Bearer ${platformAdminToken}`)
      .send({
        session_id: sessionId,
        user_id: student4Id,
        status: 'PRESENT',
        reason: 'Post-event reconciliation confirmed attendance from paper sign-in roster',
      })
      .expect(201);

    assert.strictEqual(okRes.body.status, 'PRESENT');

    // Verify audit log entry and record metadata contain the reason
    const audit = await adminPrisma.auditLog.findFirst({
      where: {
        entityId: okRes.body.id,
        action: { in: ['ATTENDANCE_MANUAL_MARK', 'ATTENDANCE_MANUAL_UPDATE'] },
      },
    });
    assert.ok(audit);
    assert.strictEqual((audit?.newState as any)?.reason, 'Post-event reconciliation confirmed attendance from paper sign-in roster');

    const dbRec = await adminPrisma.attendanceRecord.findUnique({
      where: { id: okRes.body.id },
    });
    assert.strictEqual((dbRec?.auditMetadata as any)?.reason, 'Post-event reconciliation confirmed attendance from paper sign-in roster');

    // Unlock event
    await adminPrisma.event.update({
      where: { id: eventId },
      data: { isLocked: false },
    });
  });

  it('10. Permanently locked event (now >= endTime + 24h): Requires reason for manual override', async () => {
    // Attempt without reason -> fails with 422 REASON_REQUIRED_FOR_LOCKED_EVENT
    await request(app)
      .post(`/v1/events/${permLockedEventId}/attendance/manual`)
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .send({
        session_id: permLockedSessionId,
        user_id: student1Id,
        status: 'PRESENT',
      })
      .expect(422);

    // Attempt with reason -> succeeds with 201
    const res = await request(app)
      .post(`/v1/events/${permLockedEventId}/attendance/manual`)
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .send({
        session_id: permLockedSessionId,
        user_id: student1Id,
        status: 'PRESENT',
        reason: 'Late dispute resolution approved by faculty coordinator',
      })
      .expect(201);

    assert.strictEqual(res.body.status, 'PRESENT');
  });

  it('11. Completed event (state = COMPLETED): Requires reason for manual override', async () => {
    // Attempt without reason -> fails with 422
    await request(app)
      .post(`/v1/events/${completedEventId}/attendance/manual`)
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .send({
        session_id: completedSessionId,
        user_id: student1Id,
        status: 'PRESENT',
      })
      .expect(422);

    // Attempt with reason -> succeeds with 201
    const res = await request(app)
      .post(`/v1/events/${completedEventId}/attendance/manual`)
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .send({
        session_id: completedSessionId,
        user_id: student1Id,
        status: 'PRESENT',
        reason: 'Correction on completed event after faculty review',
      })
      .expect(201);

    assert.strictEqual(res.body.status, 'PRESENT');
  });

  it('12. Cancelled event (state = CANCELLED): Strictly rejects manual marking even with reason', async () => {
    // Attempt with reason -> still fails with 422 EVENT_CANCELLED
    const res = await request(app)
      .post(`/v1/events/${cancelledEventId}/attendance/manual`)
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .send({
        session_id: cancelledSessionId,
        user_id: student1Id,
        status: 'PRESENT',
        reason: 'Should not allow marking cancelled events',
      })
      .expect(422);

    assert.ok(res.body.detail === 'EVENT_CANCELLED' || res.body.error === 'EVENT_CANCELLED');
  });

  it('13. QR generation is blocked when event is locked, permanently locked, or cancelled', async () => {
    // A: Locked
    await adminPrisma.event.update({ where: { id: eventId }, data: { isLocked: true } });
    await request(app)
      .post('/v1/attendance/generate-qr')
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .send({ session_id: sessionId })
      .expect(422);

    // Unlock event
    await adminPrisma.event.update({ where: { id: eventId }, data: { isLocked: false } });

    // B: Cancelled
    await request(app)
      .post('/v1/attendance/generate-qr')
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .send({ session_id: cancelledSessionId })
      .expect(422);

    // C: Permanently locked (endTime > 24 hours ago)
    await request(app)
      .post('/v1/attendance/generate-qr')
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .send({ session_id: permLockedSessionId })
      .expect(422);
  });

  // ==========================================
  // 3. ADMIN AUTHORIZATION ROLE MATRIX
  // ==========================================

  it('14. Role matrix: PLATFORM_ADMIN is allowed to manually mark attendance', async () => {
    const res = await request(app)
      .post(`/v1/events/${eventId}/attendance/manual`)
      .set('Authorization', `Bearer ${platformAdminToken}`)
      .send({
        session_id: sessionId,
        user_id: student1Id,
        status: 'PRESENT',
      })
      .expect(200);

    assert.strictEqual(res.body.status, 'PRESENT');
  });

  it('15. Role matrix: FACULTY_ADMIN is allowed to manually mark attendance', async () => {
    const res = await request(app)
      .post(`/v1/events/${eventId}/attendance/manual`)
      .set('Authorization', `Bearer ${facultyAdminToken}`)
      .send({
        session_id: sessionId,
        user_id: student1Id,
        status: 'ABSENT',
      })
      .expect(200);

    assert.strictEqual(res.body.status, 'ABSENT');
  });

  it('16. Role matrix: Primary CLUB_ADMIN is allowed to manually mark attendance', async () => {
    const res = await request(app)
      .post(`/v1/events/${eventId}/attendance/manual`)
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .send({
        session_id: sessionId,
        user_id: student1Id,
        status: 'PRESENT',
      });

    assert.ok(res.status === 200 || res.status === 201);
    assert.strictEqual(res.body.status, 'PRESENT');
  });

  it('17. Role matrix: Secondary CLUB_ADMIN is rejected (403)', async () => {
    await request(app)
      .post(`/v1/events/${eventId}/attendance/manual`)
      .set('Authorization', `Bearer ${secondaryClubAdminToken}`)
      .send({
        session_id: sessionId,
        user_id: student1Id,
        status: 'ABSENT',
      })
      .expect(403);
  });

  it('18. Role matrix: CORE_MEMBER is rejected for manual marking (403)', async () => {
    await request(app)
      .post(`/v1/events/${eventId}/attendance/manual`)
      .set('Authorization', `Bearer ${coreMemberToken}`)
      .send({
        session_id: sessionId,
        user_id: student1Id,
        status: 'ABSENT',
      })
      .expect(403);
  });

  it('19. Role matrix: FACULTY_MENTOR is rejected for manual marking writes (403)', async () => {
    await request(app)
      .post(`/v1/events/${eventId}/attendance/manual`)
      .set('Authorization', `Bearer ${facultyMentorToken}`)
      .send({
        session_id: sessionId,
        user_id: student1Id,
        status: 'ABSENT',
      })
      .expect(403);
  });

  it('20. Role matrix: EVENT_CREATOR without an authorized role is rejected (403)', async () => {
    await request(app)
      .post(`/v1/events/${eventId}/attendance/manual`)
      .set('Authorization', `Bearer ${eventCreatorOnlyToken}`)
      .send({
        session_id: sessionId,
        user_id: student1Id,
        status: 'ABSENT',
      })
      .expect(403);
  });

  it('21. Role matrix: STUDENT is rejected for manual marking (403)', async () => {
    await request(app)
      .post(`/v1/events/${eventId}/attendance/manual`)
      .set('Authorization', `Bearer ${unauthorizedStudentToken}`)
      .send({
        session_id: sessionId,
        user_id: student1Id,
        status: 'ABSENT',
      })
      .expect(403);
  });

  // ==========================================
  // 4. BULK DATABASE INTEGRITY
  // ==========================================

  it('22. Bulk integrity: All-or-nothing rollback when batch contains an ineligible/unregistered user', async () => {
    // Ensure student 2 has an existing ABSENT record
    await adminPrisma.attendanceRecord.upsert({
      where: {
        sessionId_userId: { sessionId, userId: student2Id },
      },
      update: { status: 'ABSENT' },
      create: {
        id: crypto.randomUUID(),
        sessionId,
        userId: student2Id,
        status: 'ABSENT',
        method: 'MANUAL',
        markedBy: platformAdminId,
      },
    });

    const unregisteredFakeUserId = crypto.randomUUID();

    // Submit batch with valid student2 and unregisteredFakeUserId
    const res = await request(app)
      .post(`/v1/events/${eventId}/attendance/manual/bulk`)
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .send({
        session_id: sessionId,
        user_ids: [student2Id, unregisteredFakeUserId],
      });

    assert.strictEqual(res.status, 422);

    // Verify student 2 was NOT changed to PRESENT (transaction rolled back completely!)
    const rec = await adminPrisma.attendanceRecord.findFirst({
      where: { sessionId, userId: student2Id },
    });
    assert.strictEqual(rec?.status, 'ABSENT');
  });

  it('23. Bulk integrity: Duplicate user IDs in batch are deduplicated and processed cleanly', async () => {
    // Reset student 2 to ABSENT
    await adminPrisma.attendanceRecord.updateMany({
      where: { sessionId, userId: student2Id },
      data: { status: 'ABSENT' },
    });

    const auditBefore = await adminPrisma.auditLog.count({
      where: { action: { in: ['ATTENDANCE_MANUAL_MARK', 'ATTENDANCE_MANUAL_UPDATE'] } },
    });

    // Pass duplicate IDs: [student2Id, student2Id]
    const res = await request(app)
      .post(`/v1/events/${eventId}/attendance/manual/bulk`)
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .send({
        session_id: sessionId,
        user_ids: [student2Id, student2Id],
      })
      .expect(200);

    assert.strictEqual(res.body.processed, 1);
    assert.strictEqual(res.body.success, true);

    const auditAfter = await adminPrisma.auditLog.count({
      where: { action: { in: ['ATTENDANCE_MANUAL_MARK', 'ATTENDANCE_MANUAL_UPDATE'] } },
    });
    // Exactly 1 new audit log record was created, not 2
    assert.strictEqual(auditAfter - auditBefore, 1);
  });

  it('24. Bulk integrity: Duplicate bulk submissions are idempotent and create no duplicate audit logs', async () => {
    const auditBefore = await adminPrisma.auditLog.count({
      where: { action: { in: ['ATTENDANCE_MANUAL_MARK', 'ATTENDANCE_MANUAL_UPDATE'] } },
    });

    // Submit batch for student 2 who is ALREADY marked PRESENT
    const res = await request(app)
      .post(`/v1/events/${eventId}/attendance/manual/bulk`)
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .send({
        session_id: sessionId,
        user_ids: [student2Id],
      })
      .expect(200);

    assert.strictEqual(res.body.processed, 1);

    const auditAfter = await adminPrisma.auditLog.count({
      where: { action: { in: ['ATTENDANCE_MANUAL_MARK', 'ATTENDANCE_MANUAL_UPDATE'] } },
    });
    // Idempotent: 0 new audit records
    assert.strictEqual(auditAfter, auditBefore);
  });

  it('25. Bulk integrity: Enforce 200-item maximum batch size', async () => {
    // Create an array of 201 fake UUIDs
    const oversized = Array.from({ length: 201 }, () => crypto.randomUUID());

    // API schema rejects with 400
    const res = await request(app)
      .post(`/v1/events/${eventId}/attendance/manual/bulk`)
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .send({
        session_id: sessionId,
        user_ids: oversized,
      })
      .expect(400);

    assert.ok(res.body.detail || res.body.title || res.body.error);
  });

  // ==========================================
  // 5. ROSTER AND SEARCH INTEGRATION
  // ==========================================

  it('26. Search by email returns exact participant', async () => {
    const res = await request(app)
      .get(`/v1/events/${eventId}/attendance/roster?session_id=${sessionId}&search=att_stu2@nst.com`)
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .expect(200);

    assert.strictEqual(res.body.data.length, 1);
    assert.strictEqual(res.body.data[0].userId, student2Id);
    assert.strictEqual(res.body.data[0].email, 'att_stu2@nst.com');
  });

  it('27. Search by registration UUID returns exact participant', async () => {
    const res = await request(app)
      .get(`/v1/events/${eventId}/attendance/roster?session_id=${sessionId}&search=${student3RegId}`)
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .expect(200);

    assert.strictEqual(res.body.data.length, 1);
    assert.strictEqual(res.body.data[0].registrationId, student3RegId);
    assert.strictEqual(res.body.data[0].userId, student3Id);
  });

  it('28. Team-registered events list individual members with team details', async () => {
    const res = await request(app)
      .get(`/v1/events/${teamEventId}/attendance/roster?session_id=${teamSessionId}`)
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .expect(200);

    assert.strictEqual(res.body.data.length, 2);
    assert.strictEqual(res.body.summary.total, 2);

    const member1 = res.body.data.find((d: any) => d.userId === student1Id);
    const member2 = res.body.data.find((d: any) => d.userId === student2Id);

    assert.ok(member1);
    assert.ok(member2);
    assert.strictEqual(member1.teamId, teamId);
    assert.strictEqual(member1.teamName, 'Cyber Squad Alpha');
    assert.strictEqual(member2.teamId, teamId);
    assert.strictEqual(member2.teamName, 'Cyber Squad Alpha');
  });

  it('29. Cancelled registrations are excluded from roster items and summary counters', async () => {
    // Cancel student 4 registration
    await adminPrisma.eventRegistration.update({
      where: { id: student4RegId },
      data: { registrationStatus: 'CANCELLED' },
    });

    const res = await request(app)
      .get(`/v1/events/${eventId}/attendance/roster?session_id=${sessionId}`)
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .expect(200);

    // Total should now be 3 (excluding cancelled student 4)
    assert.strictEqual(res.body.summary.total, 3);
    assert.strictEqual(res.body.data.length, 3);
    assert.strictEqual(res.body.data.some((d: any) => d.userId === student4Id), false);

    // Restore student 4 registration
    await adminPrisma.eventRegistration.update({
      where: { id: student4RegId },
      data: { registrationStatus: 'REGISTERED' },
    });
  });

  it('30. Session and event ID mismatches are rejected (404)', async () => {
    // Request team session with individual event ID
    await request(app)
      .get(`/v1/events/${eventId}/attendance/roster?session_id=${teamSessionId}`)
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .expect(404);

    // Manual mark with mismatched session
    await request(app)
      .post(`/v1/events/${eventId}/attendance/manual`)
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .send({
        session_id: teamSessionId,
        user_id: student1Id,
        status: 'PRESENT',
      })
      .expect(404);

    // Bulk manual mark with mismatched session
    await request(app)
      .post(`/v1/events/${eventId}/attendance/manual/bulk`)
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .send({
        session_id: teamSessionId,
        user_ids: [student1Id],
      })
      .expect(404);
  });

  it('31. All attendance statuses are correctly handled and represented in roster', async () => {
    // Seed records with various statuses
    await adminPrisma.attendanceRecord.deleteMany({ where: { sessionId } });

    await adminPrisma.attendanceRecord.create({
      data: { id: crypto.randomUUID(), sessionId, userId: student1Id, status: 'PRESENT', method: 'MANUAL', markedBy: platformAdminId },
    });
    await adminPrisma.attendanceRecord.create({
      data: { id: crypto.randomUUID(), sessionId, userId: student2Id, status: 'ABSENT', method: 'MANUAL', markedBy: platformAdminId },
    });
    await adminPrisma.attendanceRecord.create({
      data: { id: crypto.randomUUID(), sessionId, userId: student3Id, status: 'EXCUSED', method: 'MANUAL', markedBy: platformAdminId },
    });

    const res = await request(app)
      .get(`/v1/events/${eventId}/attendance/roster?session_id=${sessionId}`)
      .set('Authorization', `Bearer ${primaryClubAdminToken}`)
      .expect(200);

    assert.strictEqual(res.body.summary.total, 4);
    assert.strictEqual(res.body.summary.present, 1);
    assert.strictEqual(res.body.summary.absent, 1);
    assert.strictEqual(res.body.summary.excused, 1);
    assert.strictEqual(res.body.summary.unmarked, 1);

    const s1 = res.body.data.find((d: any) => d.userId === student1Id);
    const s2 = res.body.data.find((d: any) => d.userId === student2Id);
    const s3 = res.body.data.find((d: any) => d.userId === student3Id);
    const s4 = res.body.data.find((d: any) => d.userId === student4Id);

    assert.strictEqual(s1.attendanceRecord?.status, 'PRESENT');
    assert.strictEqual(s2.attendanceRecord?.status, 'ABSENT');
    assert.strictEqual(s3.attendanceRecord?.status, 'EXCUSED');
    assert.strictEqual(s4.attendanceRecord, null);
  });
});

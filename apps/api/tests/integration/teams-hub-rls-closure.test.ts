import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createApp } from '../../src/app';
import { signJwt } from '../../src/lib/jwt';
import { prisma } from '../../src/lib/prisma';
import { adminPrisma } from '../helpers/adminDb';
import { createTeam, joinTeam, getTeamById, listTeams } from '../../src/modules/teams/teams.service';

/**
 * Runtime PostgreSQL RLS & API Security Regression Suite for Teams Hub (SEC-TEAM-01 & SEC-TEAM-02).
 *
 * Executes against live PostgreSQL (`nst_app` non-superuser role with RLS enforced) with
 * `20261118000000_harden_teams_hub_rls_and_roster_rpc` applied, covering all 24 authorization,
 * database function security, privilege hardening, search_path, and HTTP API scenarios.
 */
describe('Teams Hub Least-Privilege RLS & API Security Regression Suite', () => {
  const app = createApp();

  const RUN_TAG = randomUUID().slice(0, 8);
  const CLUB_ID = randomUUID();
  const PUBLISHED_EVENT_ID = randomUUID();
  const DRAFT_EVENT_ID = randomUUID();

  const PRIVATE_LEADER_ID = randomUUID();
  const TEAM_MEMBER_ID = randomUUID();
  const NON_MEMBER_STUDENT_ID = randomUUID();
  const PUBLIC_LEADER_ID = randomUUID();
  const EVENT_CREATOR_ID = randomUUID();
  const ORGANIZER_ID = randomUUID();
  const PLATFORM_ADMIN_ID = randomUUID();

  const USER_IDS = [
    PRIVATE_LEADER_ID,
    TEAM_MEMBER_ID,
    NON_MEMBER_STUDENT_ID,
    PUBLIC_LEADER_ID,
    EVENT_CREATOR_ID,
    ORGANIZER_ID,
    PLATFORM_ADMIN_ID,
  ];

  const PRIVATE_SECTION_VISIBILITY = {
    identity: false,
    avatar: false,
    academic: false,
    bio: false,
    skills: false,
    links: false,
    projects: false,
    achievements: false,
    clubs: false,
  };

  let privateLeaderTeamId: string;
  let publicLeaderTeamId: string;
  let softDeletedTeamId: string;
  let draftEventTeamId: string;

  async function cleanup() {
    await adminPrisma.eventRegistration.deleteMany({
      where: { eventId: { in: [PUBLISHED_EVENT_ID, DRAFT_EVENT_ID] } },
    });
    await adminPrisma.team.deleteMany({
      where: { eventId: { in: [PUBLISHED_EVENT_ID, DRAFT_EVENT_ID] } },
    });
    await adminPrisma.eventClub.deleteMany({
      where: { eventId: { in: [PUBLISHED_EVENT_ID, DRAFT_EVENT_ID] } },
    });
    await adminPrisma.event.deleteMany({
      where: { id: { in: [PUBLISHED_EVENT_ID, DRAFT_EVENT_ID] } },
    });
    await adminPrisma.clubMembership.deleteMany({ where: { clubId: CLUB_ID } });
    await adminPrisma.club.deleteMany({ where: { id: CLUB_ID } });
    await adminPrisma.notification.deleteMany({ where: { userId: { in: USER_IDS } } });
    await adminPrisma.studentProfile.deleteMany({ where: { userId: { in: USER_IDS } } });
    await adminPrisma.user.deleteMany({ where: { id: { in: USER_IDS } } });
  }

  async function withAppRoleUser<T>(userId: string | null, fn: (tx: any) => Promise<T>): Promise<T> {
    return prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.user_id', ${userId ?? ''}, true)`;
      return fn(tx);
    });
  }

  before(async () => {
    await cleanup();

    await adminPrisma.user.createMany({
      data: [
        { id: PRIVATE_LEADER_ID, email: `private-leader-${RUN_TAG}@adypu.edu.in`, fullName: 'Private Leader', globalRole: 'STUDENT', googleSub: `sub-priv-${RUN_TAG}` },
        { id: TEAM_MEMBER_ID, email: `team-member-${RUN_TAG}@adypu.edu.in`, fullName: 'Team Member', globalRole: 'STUDENT', googleSub: `sub-mem-${RUN_TAG}` },
        { id: NON_MEMBER_STUDENT_ID, email: `non-member-${RUN_TAG}@adypu.edu.in`, fullName: 'Non Member', globalRole: 'STUDENT', googleSub: `sub-non-${RUN_TAG}` },
        { id: PUBLIC_LEADER_ID, email: `public-leader-${RUN_TAG}@adypu.edu.in`, fullName: 'Public Leader', globalRole: 'STUDENT', googleSub: `sub-pub-${RUN_TAG}` },
        { id: EVENT_CREATOR_ID, email: `event-creator-${RUN_TAG}@adypu.edu.in`, fullName: 'Event Creator', globalRole: 'STUDENT', googleSub: `sub-cre-${RUN_TAG}` },
        { id: ORGANIZER_ID, email: `club-organizer-${RUN_TAG}@adypu.edu.in`, fullName: 'Club Organizer', globalRole: 'STUDENT', googleSub: `sub-org-${RUN_TAG}` },
        { id: PLATFORM_ADMIN_ID, email: `platform-admin-${RUN_TAG}@adypu.edu.in`, fullName: 'Platform Admin', globalRole: 'PLATFORM_ADMIN', googleSub: `sub-adm-${RUN_TAG}` },
      ],
    });

    // Public/directory-listed profile for PUBLIC_LEADER_ID (is_student_profile_public = true)
    // Uses upsert because the PostgreSQL on_user_student_provision trigger auto-provisions default student_profiles rows.
    await adminPrisma.studentProfile.upsert({
      where: { userId: PUBLIC_LEADER_ID },
      update: {
        slug: `public-leader-${RUN_TAG}`,
        directoryListed: true,
        sectionVisibility: {
          identity: true,
          avatar: true,
          academic: true,
          bio: false,
          skills: false,
          links: false,
          projects: false,
          achievements: false,
          clubs: true,
        },
      },
      create: {
        userId: PUBLIC_LEADER_ID,
        slug: `public-leader-${RUN_TAG}`,
        directoryListed: true,
        sectionVisibility: {
          identity: true,
          avatar: true,
          academic: true,
          bio: false,
          skills: false,
          links: false,
          projects: false,
          achievements: false,
          clubs: true,
        },
      },
    });

    // Explicitly private / non-directory-listed profile for PRIVATE_LEADER_ID (is_student_profile_public = false)
    await adminPrisma.studentProfile.upsert({
      where: { userId: PRIVATE_LEADER_ID },
      update: {
        slug: `private-leader-${RUN_TAG}`,
        directoryListed: false,
        sectionVisibility: PRIVATE_SECTION_VISIBILITY,
      },
      create: {
        userId: PRIVATE_LEADER_ID,
        slug: `private-leader-${RUN_TAG}`,
        directoryListed: false,
        sectionVisibility: PRIVATE_SECTION_VISIBILITY,
      },
    });

    await adminPrisma.club.create({ data: { id: CLUB_ID, name: `RLS Test Club ${RUN_TAG}` } });
    await adminPrisma.clubMembership.createMany({
      data: [
        { userId: ORGANIZER_ID, clubId: CLUB_ID, role: 'CLUB_ADMIN' },
        { userId: PUBLIC_LEADER_ID, clubId: CLUB_ID, role: 'MEMBER' },
      ],
    });

    // NOTE: EVENT_CREATOR_ID is an ordinary STUDENT with NO club membership and NO global admin role
    await adminPrisma.event.create({
      data: {
        id: PUBLISHED_EVENT_ID,
        title: `Published Team Event ${RUN_TAG}`,
        description: 'RLS test',
        state: 'PUBLISHED',
        visibility: 'PUBLIC',
        registrationType: 'TEAM',
        attendanceType: 'SINGLE',
        audience: 'ALL_STUDENTS',
        eventType: 'HACKATHON',
        maxCapacity: 20,
        createdBy: EVENT_CREATOR_ID,
        startTime: new Date(Date.now() + 3600_000),
        endTime: new Date(Date.now() + 7200_000),
        registrationStartTime: new Date(Date.now() - 3600_000),
        registrationEndTime: new Date(Date.now() + 3600_000),
        metadata: { minimum_team_size: 2, maximum_team_size: 4 },
        eventClubs: { create: { clubId: CLUB_ID, isPrimary: true } },
      },
    });

    await adminPrisma.event.create({
      data: {
        id: DRAFT_EVENT_ID,
        title: `Draft Private Event ${RUN_TAG}`,
        description: 'Unpublished draft',
        state: 'DRAFT',
        visibility: 'RESTRICTED',
        registrationType: 'TEAM',
        attendanceType: 'SINGLE',
        audience: 'ALL_STUDENTS',
        eventType: 'HACKATHON',
        maxCapacity: 10,
        createdBy: EVENT_CREATOR_ID,
        startTime: new Date(Date.now() + 3600_000),
        endTime: new Date(Date.now() + 7200_000),
        metadata: { minimum_team_size: 2, maximum_team_size: 4 },
        eventClubs: { create: { clubId: CLUB_ID, isPrimary: true } },
      },
    });

    const tPrivate = await createTeam(PRIVATE_LEADER_ID, PUBLISHED_EVENT_ID, `Private Leader Squad ${RUN_TAG}`);
    privateLeaderTeamId = tPrivate.team_id;
    await joinTeam(TEAM_MEMBER_ID, privateLeaderTeamId);

    const tPublic = await createTeam(PUBLIC_LEADER_ID, PUBLISHED_EVENT_ID, `Public Leader Squad ${RUN_TAG}`);
    publicLeaderTeamId = tPublic.team_id;

    // Seed a soft-deleted team on PUBLISHED_EVENT_ID
    const deletedTeam = await adminPrisma.team.create({
      data: {
        eventId: PUBLISHED_EVENT_ID,
        leaderId: PRIVATE_LEADER_ID,
        name: `Soft Deleted Squad ${RUN_TAG}`,
        normalizedName: `soft deleted squad ${RUN_TAG}`,
        status: 'CANCELLED',
        deletedAt: new Date(),
      },
    });
    softDeletedTeamId = deletedTeam.id;

    // Seed a team on the DRAFT event directly via adminPrisma
    const draftTeam = await adminPrisma.team.create({
      data: {
        eventId: DRAFT_EVENT_ID,
        leaderId: ORGANIZER_ID,
        name: `Internal Draft Team ${RUN_TAG}`,
        normalizedName: `internal draft team ${RUN_TAG}`,
        status: 'FORMING',
      },
    });
    draftEventTeamId = draftTeam.id;
  });

  after(async () => {
    await cleanup();
  });

  it('S1 & S2: Confirmed team member retrieves own team and authorized teammates with accurate count and visible private leader_name', async () => {
    const team = await getTeamById(TEAM_MEMBER_ID, privateLeaderTeamId);
    assert.strictEqual(team.id, privateLeaderTeamId);
    assert.strictEqual(team.member_count, 2);
    assert.strictEqual(team.leader_name, 'Private Leader');
    assert.strictEqual(team.members.length, 2);
    assert.deepStrictEqual(
      team.members.map((m) => m.user_id),
      [PRIVATE_LEADER_ID, TEAM_MEMBER_ID]
    );
    for (const m of team.members) {
      assert.deepStrictEqual(Object.keys(m).sort(), ['full_name', 'registration_status', 'user_id']);
    }

    // Exercise live HTTP route GET /v1/teams/:id
    const memberToken = signJwt(TEAM_MEMBER_ID);
    const httpRes = await request(app)
      .get(`/v1/teams/${privateLeaderTeamId}`)
      .set('Authorization', `Bearer ${memberToken}`);
    assert.strictEqual(httpRes.status, 200);
    assert.strictEqual(httpRes.body.member_count, 2);
    assert.strictEqual(httpRes.body.leader_name, 'Private Leader');
    assert.strictEqual(httpRes.body.members.length, 2);
  });

  it('S3: Team leader retrieves own team and complete roster via service and HTTP API', async () => {
    const team = await getTeamById(PRIVATE_LEADER_ID, privateLeaderTeamId);
    assert.strictEqual(team.member_count, 2);
    assert.strictEqual(team.members.length, 2);

    const leaderToken = signJwt(PRIVATE_LEADER_ID);
    const httpList = await request(app)
      .get(`/v1/events/${PUBLISHED_EVENT_ID}/teams`)
      .set('Authorization', `Bearer ${leaderToken}`);
    assert.strictEqual(httpList.status, 200);
    const ownRow = httpList.body.data.find((t: any) => t.id === privateLeaderTeamId);
    assert.ok(ownRow);
    assert.strictEqual(ownRow.member_count, 2);
    assert.strictEqual(ownRow.members.length, 2);
  });

  it('S4, S6 & S13: Non-member cannot access private roster or private leader identity; public profile & club visibility remain intact', async () => {
    // Verify profile visibility semantics in live PostgreSQL first
    const vis = await withAppRoleUser(NON_MEMBER_STUDENT_ID, async (tx) => {
      const rows = await tx.$queryRaw<{ pub_vis: boolean; priv_vis: boolean }[]>`
        SELECT
          public.is_student_profile_public(${PUBLIC_LEADER_ID}::uuid) AS pub_vis,
          public.is_student_profile_public(${PRIVATE_LEADER_ID}::uuid) AS priv_vis
      `;
      return rows[0];
    });
    assert.strictEqual(vis.pub_vis, true, 'directoryListed=true profile must be public');
    assert.strictEqual(vis.priv_vis, false, 'directoryListed=false & hidden sections profile must be private');

    // Non-member detail check: no 404/500, accurate count, empty members[], masked private leader_name (requires eventId)
    const team = await getTeamById(NON_MEMBER_STUDENT_ID, privateLeaderTeamId, PUBLISHED_EVENT_ID);
    assert.strictEqual(team.member_count, 2);
    assert.deepStrictEqual(team.members, []);
    assert.strictEqual(team.leader_name, 'Team Leader');

    // Non-member list check via HTTP API: non-member student is forbidden from public squad enumeration
    const nonMemberToken = signJwt(NON_MEMBER_STUDENT_ID);
    const forbiddenRes = await request(app)
      .get(`/v1/events/${PUBLISHED_EVENT_ID}/teams`)
      .set('Authorization', `Bearer ${nonMemberToken}`);
    assert.strictEqual(forbiddenRes.status, 403);

    // Non-member team ID lookup via HTTP API: allowed with eventId, returns empty members[] and masked leader
    const nonMemberTeamRes = await request(app)
      .get(`/v1/teams/${privateLeaderTeamId}?eventId=${PUBLISHED_EVENT_ID}`)
      .set('Authorization', `Bearer ${nonMemberToken}`);
    assert.strictEqual(nonMemberTeamRes.status, 200);
    assert.strictEqual(nonMemberTeamRes.body.member_count, 2);
    assert.deepStrictEqual(nonMemberTeamRes.body.members, []);
    assert.strictEqual(nonMemberTeamRes.body.leader_name, 'Team Leader');

    // Authorized organizer list check via HTTP API: no 500, soft-deleted team excluded, roster accessible
    const organizerToken = signJwt(ORGANIZER_ID);
    const httpList = await request(app)
      .get(`/v1/events/${PUBLISHED_EVENT_ID}/teams`)
      .set('Authorization', `Bearer ${organizerToken}`);
    assert.strictEqual(httpList.status, 200);
    assert.strictEqual(httpList.body.data.length, 2, 'Soft-deleted team must be excluded');
    const privRow = httpList.body.data.find((t: any) => t.id === privateLeaderTeamId);
    const pubRow = httpList.body.data.find((t: any) => t.id === publicLeaderTeamId);
    assert.strictEqual(privRow.member_count, 2);
    assert.strictEqual(privRow.members.length, 2);
    assert.strictEqual(pubRow.leader_name, 'Public Leader');

    // Confirm public student-club lookup still works for directory-listed student
    const publicUserRows = await withAppRoleUser(NON_MEMBER_STUDENT_ID, async (tx) => {
      return tx.$queryRaw<{ id: string; full_name: string }[]>`
        SELECT u.id, u.full_name
        FROM public.users u
        WHERE u.id IN (${PUBLIC_LEADER_ID}::uuid, ${PRIVATE_LEADER_ID}::uuid)
      `;
    });
    assert.deepStrictEqual(
      publicUserRows.map((r) => r.id),
      [PUBLIC_LEADER_ID],
      'Non-member may read public student profile user row, never private student user row'
    );
  });

  it('S5 & S12: Unrelated authenticated student cannot enumerate or view teams on DRAFT/unpublished events (SEC-TEAM-02)', async () => {
    await assert.rejects(
      () => getTeamById(NON_MEMBER_STUDENT_ID, draftEventTeamId),
      (err: any) => err.message === 'Team not found'
    );
    await assert.rejects(
      () => listTeams(NON_MEMBER_STUDENT_ID, DRAFT_EVENT_ID),
      (err: any) => err.message === 'Event not found'
    );

    const directDraftRows = await withAppRoleUser(NON_MEMBER_STUDENT_ID, async (tx) => {
      return tx.$queryRaw<{ id: string }[]>`SELECT id FROM public.teams WHERE id = ${draftEventTeamId}::uuid`;
    });
    assert.strictEqual(directDraftRows.length, 0);

    const nonMemberToken = signJwt(NON_MEMBER_STUDENT_ID);
    const httpDraftDetail = await request(app)
      .get(`/v1/teams/${draftEventTeamId}`)
      .set('Authorization', `Bearer ${nonMemberToken}`);
    assert.strictEqual(httpDraftDetail.status, 404);
  });

  it('S7, S8 & S9: Event creator (non-club, non-admin), club organizer, and PLATFORM_ADMIN all retain legitimate access', async () => {
    // S7: Event creator (ordinary STUDENT with no club role or admin role)
    const creatorPubView = await getTeamById(EVENT_CREATOR_ID, privateLeaderTeamId);
    assert.strictEqual(creatorPubView.member_count, 2);
    assert.strictEqual(creatorPubView.members.length, 2);
    assert.strictEqual(creatorPubView.leader_name, 'Private Leader');

    const creatorDraftView = await getTeamById(EVENT_CREATOR_ID, draftEventTeamId);
    assert.strictEqual(creatorDraftView.id, draftEventTeamId);

    // S8: Club organizer (CLUB_ADMIN)
    const orgView = await getTeamById(ORGANIZER_ID, privateLeaderTeamId);
    assert.strictEqual(orgView.member_count, 2);
    assert.strictEqual(orgView.members.length, 2);
    assert.strictEqual(orgView.leader_name, 'Private Leader');

    const orgDraftView = await getTeamById(ORGANIZER_ID, draftEventTeamId);
    assert.strictEqual(orgDraftView.id, draftEventTeamId);

    // S9: PLATFORM_ADMIN
    const adminView = await getTeamById(PLATFORM_ADMIN_ID, privateLeaderTeamId);
    assert.strictEqual(adminView.member_count, 2);
    assert.strictEqual(adminView.members.length, 2);

    const adminDraftView = await getTeamById(PLATFORM_ADMIN_ID, draftEventTeamId);
    assert.strictEqual(adminDraftView.id, draftEventTeamId);
  });

  it('S11: Soft-deleted teams are hidden from RLS SELECT, service queries, and all RPCs even for leader/admin', async () => {
    for (const callerId of [PRIVATE_LEADER_ID, NON_MEMBER_STUDENT_ID, PLATFORM_ADMIN_ID]) {
      await assert.rejects(
        () => getTeamById(callerId, softDeletedTeamId),
        (err: any) => err.message === 'Team not found'
      );

      const { teamRows, countRows, leaderRows, rosterRows } = await withAppRoleUser(callerId, async (tx) => {
        const teamRows = await tx.$queryRaw<any[]>`SELECT id FROM public.teams WHERE id = ${softDeletedTeamId}::uuid`;
        const countRows = await tx.$queryRaw<any[]>`SELECT * FROM public.get_team_member_counts(ARRAY[${softDeletedTeamId}::uuid])`;
        const leaderRows = await tx.$queryRaw<any[]>`SELECT * FROM public.get_team_leader_display_names(ARRAY[${softDeletedTeamId}::uuid])`;
        const rosterRows = await tx.$queryRaw<any[]>`SELECT * FROM public.get_authorized_team_rosters(ARRAY[${softDeletedTeamId}::uuid])`;
        return { teamRows, countRows, leaderRows, rosterRows };
      });
      assert.strictEqual(teamRows.length, 0);
      assert.strictEqual(countRows.length, 0);
      assert.strictEqual(leaderRows.length, 0);
      assert.strictEqual(rosterRows.length, 0);
    }
  });

  it('S10, S14-S20: Direct PostgreSQL helper & RPC verification under nst_app (zero recursion, strict authorization)', async () => {
    // S10: Anonymous caller (NULL app.user_id)
    const anon = await withAppRoleUser(null, async (tx) => {
      const teamsRows = await tx.$queryRaw<any[]>`SELECT id FROM public.teams WHERE id = ${privateLeaderTeamId}::uuid`;
      const countRows = await tx.$queryRaw<any[]>`SELECT * FROM public.get_team_member_counts(ARRAY[${privateLeaderTeamId}::uuid])`;
      const leaderRows = await tx.$queryRaw<any[]>`SELECT * FROM public.get_team_leader_display_names(ARRAY[${privateLeaderTeamId}::uuid])`;
      const rosterRows = await tx.$queryRaw<any[]>`SELECT * FROM public.get_authorized_team_rosters(ARRAY[${privateLeaderTeamId}::uuid])`;
      return { teamsRows, countRows, leaderRows, rosterRows };
    });
    assert.strictEqual(anon.teamsRows.length, 0);
    assert.strictEqual(anon.countRows.length, 0);
    assert.strictEqual(anon.leaderRows.length, 0);
    assert.strictEqual(anon.rosterRows.length, 0);

    // S14: is_team_member()
    const memChecks = await withAppRoleUser(TEAM_MEMBER_ID, async (tx) => {
      const rows = await tx.$queryRaw<{
        leader_ok: boolean;
        member_ok: boolean;
        non_member_ok: boolean;
        deleted_ok: boolean;
        null_ok: boolean;
      }[]>`
        SELECT
          public.is_team_member(${privateLeaderTeamId}::uuid, ${PRIVATE_LEADER_ID}::uuid) AS leader_ok,
          public.is_team_member(${privateLeaderTeamId}::uuid, ${TEAM_MEMBER_ID}::uuid) AS member_ok,
          public.is_team_member(${privateLeaderTeamId}::uuid, ${NON_MEMBER_STUDENT_ID}::uuid) AS non_member_ok,
          public.is_team_member(${softDeletedTeamId}::uuid, ${PRIVATE_LEADER_ID}::uuid) AS deleted_ok,
          public.is_team_member(NULL::uuid, ${TEAM_MEMBER_ID}::uuid) AS null_ok
      `;
      return rows[0];
    });
    assert.deepStrictEqual(memChecks, {
      leader_ok: true,
      member_ok: true,
      non_member_ok: false,
      deleted_ok: false,
      null_ok: false,
    });

    // S15: can_view_team_event()
    const nonMemberEventChecks = await withAppRoleUser(NON_MEMBER_STUDENT_ID, async (tx) => {
      const rows = await tx.$queryRaw<{ pub_ok: boolean; draft_ok: boolean; null_ok: boolean }[]>`
        SELECT
          public.can_view_team_event(${PUBLISHED_EVENT_ID}::uuid, ${NON_MEMBER_STUDENT_ID}::uuid) AS pub_ok,
          public.can_view_team_event(${DRAFT_EVENT_ID}::uuid, ${NON_MEMBER_STUDENT_ID}::uuid) AS draft_ok,
          public.can_view_team_event(${DRAFT_EVENT_ID}::uuid, NULL::uuid) AS null_ok
      `;
      return rows[0];
    });
    assert.deepStrictEqual(nonMemberEventChecks, { pub_ok: true, draft_ok: false, null_ok: false });

    const creatorDraftEventCheck = await withAppRoleUser(EVENT_CREATOR_ID, async (tx) => {
      const rows = await tx.$queryRaw<{ ok: boolean }[]>`
        SELECT public.can_view_team_event(${DRAFT_EVENT_ID}::uuid, ${EVENT_CREATOR_ID}::uuid) AS ok
      `;
      return rows[0].ok;
    });
    assert.strictEqual(creatorDraftEventCheck, true);

    const orgDraftEventCheck = await withAppRoleUser(ORGANIZER_ID, async (tx) => {
      const rows = await tx.$queryRaw<{ ok: boolean }[]>`
        SELECT public.can_view_team_event(${DRAFT_EVENT_ID}::uuid, ${ORGANIZER_ID}::uuid) AS ok
      `;
      return rows[0].ok;
    });
    assert.strictEqual(orgDraftEventCheck, true);

    // S16: can_view_team_roster()
    const rosterMatrix = {
      leader: await withAppRoleUser(PRIVATE_LEADER_ID, (tx) => tx.$queryRaw<{ ok: boolean }[]>`SELECT public.can_view_team_roster(${privateLeaderTeamId}::uuid, ${PRIVATE_LEADER_ID}::uuid) AS ok`).then((r) => r[0].ok),
      member: await withAppRoleUser(TEAM_MEMBER_ID, (tx) => tx.$queryRaw<{ ok: boolean }[]>`SELECT public.can_view_team_roster(${privateLeaderTeamId}::uuid, ${TEAM_MEMBER_ID}::uuid) AS ok`).then((r) => r[0].ok),
      creator: await withAppRoleUser(EVENT_CREATOR_ID, (tx) => tx.$queryRaw<{ ok: boolean }[]>`SELECT public.can_view_team_roster(${privateLeaderTeamId}::uuid, ${EVENT_CREATOR_ID}::uuid) AS ok`).then((r) => r[0].ok),
      organizer: await withAppRoleUser(ORGANIZER_ID, (tx) => tx.$queryRaw<{ ok: boolean }[]>`SELECT public.can_view_team_roster(${privateLeaderTeamId}::uuid, ${ORGANIZER_ID}::uuid) AS ok`).then((r) => r[0].ok),
      admin: await withAppRoleUser(PLATFORM_ADMIN_ID, (tx) => tx.$queryRaw<{ ok: boolean }[]>`SELECT public.can_view_team_roster(${privateLeaderTeamId}::uuid, ${PLATFORM_ADMIN_ID}::uuid) AS ok`).then((r) => r[0].ok),
      nonMember: await withAppRoleUser(NON_MEMBER_STUDENT_ID, (tx) => tx.$queryRaw<{ ok: boolean }[]>`SELECT public.can_view_team_roster(${privateLeaderTeamId}::uuid, ${NON_MEMBER_STUDENT_ID}::uuid) AS ok`).then((r) => r[0].ok),
      deletedTeam: await withAppRoleUser(PLATFORM_ADMIN_ID, (tx) => tx.$queryRaw<{ ok: boolean }[]>`SELECT public.can_view_team_roster(${softDeletedTeamId}::uuid, ${PLATFORM_ADMIN_ID}::uuid) AS ok`).then((r) => r[0].ok),
    };
    assert.deepStrictEqual(rosterMatrix, {
      leader: true,
      member: true,
      creator: true,
      organizer: true,
      admin: true,
      nonMember: false,
      deletedTeam: false,
    });

    // S17, S18, S19, S20: Batched RPC outputs for authorized vs unauthorized callers
    const nonMemberRpcs = await withAppRoleUser(NON_MEMBER_STUDENT_ID, async (tx) => {
      const counts = await tx.$queryRaw<{ team_id: string; member_count: number }[]>`
        SELECT * FROM public.get_team_member_counts(ARRAY[${privateLeaderTeamId}::uuid, ${draftEventTeamId}::uuid])
      `;
      const leaders = await tx.$queryRaw<{ team_id: string; leader_name: string }[]>`
        SELECT * FROM public.get_team_leader_display_names(ARRAY[${privateLeaderTeamId}::uuid, ${publicLeaderTeamId}::uuid, ${draftEventTeamId}::uuid])
      `;
      const rosters = await tx.$queryRaw<any[]>`
        SELECT * FROM public.get_authorized_team_rosters(ARRAY[${privateLeaderTeamId}::uuid, ${publicLeaderTeamId}::uuid, ${draftEventTeamId}::uuid])
      `;
      return { counts, leaders, rosters };
    });
    assert.deepStrictEqual(nonMemberRpcs.counts, [{ team_id: privateLeaderTeamId, member_count: 2 }]);
    assert.strictEqual(nonMemberRpcs.leaders.length, 2);
    assert.strictEqual(nonMemberRpcs.leaders.find((r) => r.team_id === privateLeaderTeamId)?.leader_name, 'Team Leader');
    assert.strictEqual(nonMemberRpcs.leaders.find((r) => r.team_id === publicLeaderTeamId)?.leader_name, 'Public Leader');
    assert.strictEqual(nonMemberRpcs.rosters.length, 0);
  });

  it('S21, S22, S23 & S24: Function privilege hardening, PUBLIC/nst_worker revocation, and locked search_path verified in pg_proc', async () => {
    const fnRows = await adminPrisma.$queryRaw<{
      fn_name: string;
      is_secdef: boolean;
      proconfig: string[] | null;
      public_exec: boolean;
      nst_app_exec: boolean;
      nst_worker_exec: boolean;
    }[]>`
      SELECT
        p.proname AS fn_name,
        p.prosecdef AS is_secdef,
        p.proconfig AS proconfig,
        has_function_privilege('public', p.oid, 'EXECUTE') AS public_exec,
        has_function_privilege('nst_app', p.oid, 'EXECUTE') AS nst_app_exec,
        has_function_privilege('nst_worker', p.oid, 'EXECUTE') AS nst_worker_exec
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname IN (
          'is_team_member',
          'can_view_team_event',
          'can_view_team_roster',
          'get_team_member_counts',
          'get_team_leader_display_names',
          'get_authorized_team_rosters',
          'get_team_members'
        )
      ORDER BY p.proname
    `;

    assert.strictEqual(fnRows.length, 7, 'All 6 new helpers/RPCs plus legacy get_team_members must exist');
    for (const row of fnRows) {
      assert.strictEqual(row.is_secdef, true, `${row.fn_name} must be SECURITY DEFINER`);
      assert.strictEqual(row.public_exec, false, `${row.fn_name} must revoke EXECUTE from PUBLIC`);
      assert.strictEqual(row.nst_worker_exec, false, `${row.fn_name} must not grant EXECUTE to nst_worker`);
      assert.strictEqual(row.nst_app_exec, true, `${row.fn_name} must grant EXECUTE to nst_app`);
      assert.ok(
        Array.isArray(row.proconfig) && row.proconfig.includes('search_path=public, pg_catalog'),
        `${row.fn_name} must lock search_path to public, pg_catalog (got: ${JSON.stringify(row.proconfig)})`
      );
    }
  });

  it('BUG-04 regression: GET /v1/events returns authoritative participantCount for non-member students without RLS undercount', async () => {
    const nonMemberToken = signJwt(NON_MEMBER_STUDENT_ID);
    const res = await request(app)
      .get('/v1/events')
      .query({ limit: 50, search: `Published Team Event ${RUN_TAG}` })
      .set('Authorization', `Bearer ${nonMemberToken}`);
    assert.strictEqual(res.status, 200);
    const ev = res.body.data.find((e: any) => e.id === PUBLISHED_EVENT_ID);
    assert.ok(ev, 'Published team event must appear in student GET /v1/events');
    // Private Leader Squad (2 REGISTERED members) + Public Leader Squad (1 FORMING -> REGISTERED registration)
    // get_event_participant_count counts REGISTERED registrations across all teams regardless of student RLS.
    const dbCountRows = await adminPrisma.$queryRaw<{ count: number }[]>`
      SELECT public.get_event_participant_count(${PUBLISHED_EVENT_ID}::uuid) AS count
    `;
    const expectedParticipantCount = Number(dbCountRows[0].count);
    assert.ok(expectedParticipantCount >= 2, `Expected >=2 authoritative participants, got ${expectedParticipantCount}`);
    assert.strictEqual(ev.participantCount, expectedParticipantCount);
    assert.strictEqual(ev.participant_count, expectedParticipantCount);
  });
});

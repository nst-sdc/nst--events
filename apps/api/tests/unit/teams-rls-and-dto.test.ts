import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

const migrationPath = path.resolve(
  __dirname,
  '../../../../packages/database/prisma/migrations/20261118000000_harden_teams_hub_rls_and_roster_rpc/migration.sql'
);
const teamsServicePath = path.resolve(__dirname, '../../src/modules/teams/teams.service.ts');

describe('Teams Hub RLS Migration & Service Query Contract (Static + Unit Verification)', () => {
  const migrationSql = fs.readFileSync(migrationPath, 'utf-8');
  const serviceSrc = fs.readFileSync(teamsServicePath, 'utf-8');

  it('1. migration defines all least-privilege SECURITY DEFINER helpers with locked search_path', () => {
    const expectedFns = [
      'public.is_team_member(p_team_id uuid, p_user_id uuid)',
      'public.can_view_team_event(p_event_id uuid, p_user_id uuid)',
      'public.can_view_team_roster(p_team_id uuid, p_user_id uuid)',
      'public.get_team_member_counts(p_team_ids uuid[])',
      'public.get_team_leader_display_names(p_team_ids uuid[])',
      'public.get_authorized_team_rosters(p_team_ids uuid[])',
    ];
    for (const sig of expectedFns) {
      assert.ok(migrationSql.includes(`CREATE OR REPLACE FUNCTION ${sig}`), `Missing function ${sig}`);
    }

    const secDefMatches = migrationSql.match(/^SECURITY DEFINER$/gm) || [];
    const searchPathMatches = migrationSql.match(/^SET search_path TO 'public', 'pg_catalog'$/gm) || [];
    assert.strictEqual(secDefMatches.length, expectedFns.length, 'Every helper must be SECURITY DEFINER');
    assert.strictEqual(searchPathMatches.length, expectedFns.length, 'Every helper must pin search_path to public, pg_catalog');
  });

  it('2. migration revokes PUBLIC execute and grants strictly to nst_app on all helpers', () => {
    const revokes = [
      'REVOKE ALL ON FUNCTION public.is_team_member(uuid, uuid) FROM PUBLIC;',
      'REVOKE ALL ON FUNCTION public.can_view_team_event(uuid, uuid) FROM PUBLIC;',
      'REVOKE ALL ON FUNCTION public.can_view_team_roster(uuid, uuid) FROM PUBLIC;',
      'REVOKE ALL ON FUNCTION public.get_team_member_counts(uuid[]) FROM PUBLIC;',
      'REVOKE ALL ON FUNCTION public.get_team_leader_display_names(uuid[]) FROM PUBLIC;',
      'REVOKE ALL ON FUNCTION public.get_authorized_team_rosters(uuid[]) FROM PUBLIC;',
      'REVOKE ALL ON FUNCTION public.get_team_members(uuid) FROM PUBLIC;',
    ];
    for (const stmt of revokes) {
      assert.ok(migrationSql.includes(stmt), `Missing REVOKE FROM PUBLIC: ${stmt}`);
    }
    assert.ok(!/GRANT EXECUTE.*TO PUBLIC/i.test(migrationSql), 'Must never grant EXECUTE to PUBLIC');
  });

  it('3. migration tightens Allow SELECT on teams without weakening event_registrations or users RLS', () => {
    assert.ok(migrationSql.includes('DROP POLICY IF EXISTS "Allow SELECT on teams" ON public.teams;'));
    assert.ok(migrationSql.includes('CREATE POLICY "Allow SELECT on teams" ON public.teams'));
    assert.ok(migrationSql.includes('public.can_view_team_event(event_id, public.current_user_id())'));
    assert.ok(migrationSql.includes('public.is_team_member(id, public.current_user_id())'));
    assert.ok(!/ON\s+(?:public\.)?"?event_registrations"?/i.test(migrationSql.replace(/FROM public\.event_registrations|JOIN public\.event_registrations/gi, '')), 'Must not alter event_registrations RLS policies');
    assert.ok(!/CREATE POLICY[^\n]*ON\s+(?:public\.)?"?users"?/i.test(migrationSql), 'Must not weaken users RLS policies');
  });

  it('4. migration rejects NULL / anonymous caller identities in every helper and RPC', () => {
    assert.ok(migrationSql.includes('WHEN p_team_id IS NULL OR p_user_id IS NULL THEN FALSE'));
    assert.ok(migrationSql.includes('WHEN p_event_id IS NULL OR p_user_id IS NULL THEN FALSE'));
    const authGuards = migrationSql.match(/public\.current_user_id\(\) IS NOT NULL/g) || [];
    assert.ok(authGuards.length >= 4, 'Policy and all 3 RPCs must guard against NULL current_user_id()');
  });

  it('5. roster projection RPC returns strictly non-PII fields (no email, phone, google_sub, or PRN)', () => {
    const rosterFn = migrationSql.slice(migrationSql.indexOf('CREATE OR REPLACE FUNCTION public.get_authorized_team_rosters'));
    assert.ok(rosterFn.includes('er.team_id'));
    assert.ok(rosterFn.includes('er.user_id'));
    assert.ok(rosterFn.includes("COALESCE(u.full_name, 'Unknown')"));
    assert.ok(rosterFn.includes('er.registration_status::text'));
    assert.ok(rosterFn.includes('er.registered_at'), 'Roster RPC must order by event_registrations.registered_at (not nonexistent created_at)');
    assert.ok(!rosterFn.includes('er.created_at'), 'event_registrations has no created_at column');
    assert.ok(!/\bu\.email\b|\bgoogle_sub\b|\bphone\b|\broll_number\b|\bprn\b/i.test(rosterFn), 'Roster RPC must not select private user PII');

    const canViewRosterFn = migrationSql.slice(
      migrationSql.indexOf('CREATE OR REPLACE FUNCTION public.can_view_team_roster'),
      migrationSql.indexOf('DROP POLICY IF EXISTS "Allow SELECT on teams"')
    );
    assert.ok(canViewRosterFn.includes('e.created_by = p_user_id'), 'can_view_team_roster must preserve event creator authorization');
  });

  it('6. teams.service.ts listTeams & getTeamById eliminate unsafe Prisma leader/eventRegistrations joins', () => {
    const listAndGetBlock = serviceSrc.slice(
      serviceSrc.indexOf('export const listTeams'),
      serviceSrc.indexOf('export const getSentTeamInvitations')
    );
    assert.ok(!listAndGetBlock.includes('include:'), 'listTeams/getTeamById must use explicit scalar select, never Prisma include on restricted relations');
    assert.ok(listAndGetBlock.includes('hydrateAuthorizedTeamProjections'), 'Must hydrate counts, leader names, and authorized rosters via batched RPCs');
    assert.ok(!listAndGetBlock.includes('Field leader is required'), 'Private leader lookup must no longer trigger Prisma required-relation exception');
  });
});

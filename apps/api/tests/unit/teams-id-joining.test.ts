import { describe, it } from 'node:test';
import assert from 'node:assert';
import { ParamTeamIdSchema, GetTeamSchema, JoinTeamSchema } from '../../src/modules/teams/teams.schema';
import * as teamsService from '../../src/modules/teams/teams.service';
import { ForbiddenError, BadRequestError, ConflictError } from '../../src/lib/errors';
import { prisma } from '../../src/lib/prisma';

describe('Team ID-Based Joining & Anti-Enumeration Verification', () => {
  const validTeamId = '11111111-2222-4333-8444-555555555555';
  const validEventId = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
  const otherEventId = '99999999-8888-4777-8666-555555555555';

  describe('1. Zod Schema Validation', () => {
    it('ParamTeamIdSchema accepts valid UUID and rejects non-UUID', () => {
      const valid = ParamTeamIdSchema.safeParse({ params: { id: validTeamId } });
      assert.strictEqual(valid.success, true);

      const invalid = ParamTeamIdSchema.safeParse({ params: { id: 'not-a-uuid' } });
      assert.strictEqual(invalid.success, false);
      if (!invalid.success) {
        assert.ok(invalid.error.issues.some((i) => i.path.includes('id')));
      }
    });

    it('GetTeamSchema validates optional eventId UUID in query', () => {
      const validWithQuery = GetTeamSchema.safeParse({
        params: { id: validTeamId },
        query: { eventId: validEventId },
      });
      assert.strictEqual(validWithQuery.success, true);

      const validWithoutQuery = GetTeamSchema.safeParse({
        params: { id: validTeamId },
        query: {},
      });
      assert.strictEqual(validWithoutQuery.success, true);

      const invalidQuery = GetTeamSchema.safeParse({
        params: { id: validTeamId },
        query: { eventId: 'malformed-uuid' },
      });
      assert.strictEqual(invalidQuery.success, false);
    });

    it('JoinTeamSchema requires eventId UUID in body and rejects missing or malformed eventId', () => {
      const valid = JoinTeamSchema.safeParse({
        params: { id: validTeamId },
        body: { eventId: validEventId },
      });
      assert.strictEqual(valid.success, true);

      const invalidMissing = JoinTeamSchema.safeParse({
        params: { id: validTeamId },
        body: {},
      });
      assert.strictEqual(invalidMissing.success, false);

      const invalidNoBody = JoinTeamSchema.safeParse({
        params: { id: validTeamId },
      });
      assert.strictEqual(invalidNoBody.success, false);

      const invalid = JoinTeamSchema.safeParse({
        params: { id: validTeamId },
        body: { eventId: 'invalid-uuid' },
      });
      assert.strictEqual(invalid.success, false);
    });
  });

  describe('2. Anti-Enumeration RBAC on listTeams', () => {
    const origTransaction = prisma.$transaction;

    it('blocks public directory browsing with 403 Forbidden for non-organizer students', async () => {
      const mockTx: any = {
        $executeRaw: async () => {},
        $queryRaw: async () => [],
        event: {
          findUnique: async () => ({
            id: validEventId,
            deletedAt: null,
            metadata: null,
            createdBy: 'event-creator-uuid',
          }),
        },
        user: {
          findUnique: async () => ({
            id: 'student-user-1',
            globalRole: 'STUDENT',
          }),
        },
        eventClub: {
          findFirst: async () => null, // Not an event club organizer
        },
        eventRegistration: {
          findFirst: async () => null, // Not registered in a squad
        },
      };

      (prisma.$transaction as any) = async (cb: any) => cb(mockTx);

      try {
        await assert.rejects(
          async () => {
            await teamsService.listTeams(
              validEventId,
              'student-user-1',
              'STUDENT',
              { limit: 20 }
            );
          },
          (err: any) => {
            assert.ok(err instanceof ForbiddenError);
            assert.strictEqual(
              err.message,
              'Public squad directory enumeration is disabled. Join using a Squad Identifier.'
            );
            return true;
          }
        );
      } finally {
        prisma.$transaction = origTransaction;
      }
    });

    it('allows organizers/admins to view full team listing', async () => {
      const mockTx: any = {
        $executeRaw: async () => {},
        event: {
          findUnique: async () => ({
            id: validEventId,
            deletedAt: null,
            metadata: null,
            createdBy: 'event-creator-uuid',
          }),
        },
        user: {
          findUnique: async () => ({
            id: 'admin-user-1',
            globalRole: 'PLATFORM_ADMIN',
          }),
        },
        team: {
          findMany: async () => [
            {
              id: validTeamId,
              name: 'Organizer Squad',
              eventId: validEventId,
              leaderId: 'student-user-1',
              status: 'REGISTERED',
            },
          ],
          count: async () => 1,
        },
        $queryRaw: async (query: any) => {
          const text = String(query);
          if (text.includes('get_team_member_counts')) {
            return [{ team_id: validTeamId, member_count: 2 }];
          }
          if (text.includes('get_team_leader_display_names')) {
            return [{ team_id: validTeamId, leader_name: 'Squad Leader Sarah' }];
          }
          if (text.includes('get_authorized_team_rosters')) {
            return [];
          }
          return [];
        },
      };

      (prisma.$transaction as any) = async (cb: any) => cb(mockTx);

      try {
        const result = await teamsService.listTeams(
          validEventId,
          'admin-user-1',
          'PLATFORM_ADMIN',
          { limit: 20 }
        );
        assert.ok(result.data);
        assert.strictEqual(result.data.length, 1);
        assert.strictEqual(result.data[0].id, validTeamId);
      } finally {
        prisma.$transaction = origTransaction;
      }
    });
  });

  describe('3. Event-Scoped Team Lookup on getTeamById', () => {
    const origTransaction = prisma.$transaction;

    it('rejects lookup when student does not provide mandatory eventId', async () => {
      const mockTx: any = {
        $executeRaw: async () => {},
        team: {
          findUnique: async () => ({
            id: validTeamId,
            name: 'Alpha Team',
            eventId: validEventId,
            leaderId: 'lead-1',
            status: 'REGISTERED',
          }),
        },
        user: {
          findUnique: async () => ({
            id: 'student-user-1',
            globalRole: 'STUDENT',
          }),
        },
        event: {
          findUnique: async () => ({
            id: validEventId,
            createdBy: 'other-user',
          }),
        },
        eventClub: {
          findFirst: async () => null,
        },
        eventRegistration: {
          findFirst: async () => null,
        },
      };

      (prisma.$transaction as any) = async (cb: any) => cb(mockTx);

      try {
        await assert.rejects(
          async () => {
            await teamsService.getTeamById('student-user-1', validTeamId, undefined);
          },
          (err: any) => {
            assert.ok(err instanceof BadRequestError);
            assert.strictEqual(err.message, 'Event ID is required for squad lookup');
            return true;
          }
        );
      } finally {
        prisma.$transaction = origTransaction;
      }
    });

    it('rejects lookup when team belongs to a different event than requested', async () => {
      const mockTx: any = {
        $executeRaw: async () => {},
        team: {
          findUnique: async () => ({
            id: validTeamId,
            name: 'Alpha Team',
            eventId: otherEventId,
            leaderId: 'lead-1',
            status: 'REGISTERED',
          }),
        },
        user: {
          findUnique: async () => ({
            id: 'student-user-1',
            globalRole: 'STUDENT',
          }),
        },
        event: {
          findUnique: async () => ({
            id: otherEventId,
            createdBy: 'other-user',
          }),
        },
        eventClub: {
          findFirst: async () => null,
        },
        eventRegistration: {
          findFirst: async () => null,
        },
      };

      (prisma.$transaction as any) = async (cb: any) => cb(mockTx);

      try {
        await assert.rejects(
          async () => {
            await teamsService.getTeamById('student-user-1', validTeamId, validEventId);
          },
          (err: any) => {
            assert.ok(err instanceof BadRequestError);
            assert.strictEqual(err.message, 'This squad does not belong to this event');
            return true;
          }
        );
      } finally {
        prisma.$transaction = origTransaction;
      }
    });

    it('rejects lookup when squad status is CANCELLED', async () => {
      const mockTx: any = {
        $executeRaw: async () => {},
        team: {
          findUnique: async () => ({
            id: validTeamId,
            name: 'Cancelled Team',
            eventId: validEventId,
            leaderId: 'lead-1',
            status: 'CANCELLED',
          }),
        },
        user: {
          findUnique: async () => ({
            id: 'student-user-1',
            globalRole: 'STUDENT',
          }),
        },
        event: {
          findUnique: async () => ({
            id: validEventId,
            deletedAt: null,
            state: 'PUBLISHED',
            isLocked: false,
            endTime: null,
            registrationStartTime: null,
            registrationEndTime: null,
            metadata: null,
            createdBy: 'other-user',
          }),
        },
        eventClub: {
          findFirst: async () => null,
        },
        eventRegistration: {
          findFirst: async () => null,
        },
        $queryRaw: async (query: any) => {
          const text = String(query);
          if (text.includes('get_team_member_counts')) {
            return [{ team_id: validTeamId, member_count: 2 }];
          }
          if (text.includes('get_team_leader_display_names')) {
            return [{ team_id: validTeamId, leader_name: 'Lead User' }];
          }
          if (text.includes('get_authorized_team_rosters')) {
            return [];
          }
          return [];
        },
      };

      (prisma.$transaction as any) = async (cb: any) => cb(mockTx);

      try {
        await assert.rejects(
          async () => {
            await teamsService.getTeamById('student-user-1', validTeamId, validEventId);
          },
          (err: any) => {
            assert.ok(err instanceof BadRequestError);
            assert.strictEqual(err.message, 'This squad has been cancelled and is not accepting members');
            return true;
          }
        );
      } finally {
        prisma.$transaction = origTransaction;
      }
    });

    it('rejects lookup when student is already enrolled in another active squad for the event', async () => {
      const mockTx: any = {
        $executeRaw: async () => {},
        team: {
          findUnique: async () => ({
            id: validTeamId,
            name: 'Target Team',
            eventId: validEventId,
            leaderId: 'lead-1',
            status: 'REGISTERED',
          }),
        },
        user: {
          findUnique: async () => ({
            id: 'student-user-1',
            globalRole: 'STUDENT',
          }),
        },
        event: {
          findUnique: async () => ({
            id: validEventId,
            deletedAt: null,
            state: 'PUBLISHED',
            isLocked: false,
            endTime: null,
            registrationStartTime: null,
            registrationEndTime: null,
            metadata: null,
            createdBy: 'other-user',
          }),
        },
        eventClub: {
          findFirst: async () => null,
        },
        eventRegistration: {
          findFirst: async () => ({
            id: 'reg-existing',
            teamId: 'other-team-uuid',
          }),
        },
        $queryRaw: async (query: any) => {
          const text = String(query);
          if (text.includes('get_team_member_counts')) {
            return [{ team_id: validTeamId, member_count: 2 }];
          }
          if (text.includes('get_team_leader_display_names')) {
            return [{ team_id: validTeamId, leader_name: 'Lead User' }];
          }
          if (text.includes('get_authorized_team_rosters')) {
            return [];
          }
          return [];
        },
      };

      (prisma.$transaction as any) = async (cb: any) => cb(mockTx);

      try {
        await assert.rejects(
          async () => {
            await teamsService.getTeamById('student-user-1', validTeamId, validEventId);
          },
          (err: any) => {
            assert.ok(err instanceof BadRequestError);
            assert.strictEqual(err.message, 'You are already part of another squad for this event');
            return true;
          }
        );
      } finally {
        prisma.$transaction = origTransaction;
      }
    });

    it('returns team verification DTO with capacity info when squad is eligible', async () => {
      const mockTx: any = {
        $executeRaw: async () => {},
        team: {
          findUnique: async () => ({
            id: validTeamId,
            name: 'Victorious Squad',
            eventId: validEventId,
            leaderId: 'lead-1',
            status: 'REGISTERED',
          }),
        },
        user: {
          findUnique: async () => ({
            id: 'student-user-1',
            globalRole: 'STUDENT',
          }),
        },
        event: {
          findUnique: async () => ({
            id: validEventId,
            deletedAt: null,
            state: 'PUBLISHED',
            isLocked: false,
            endTime: null,
            registrationStartTime: null,
            registrationEndTime: null,
            metadata: { minimum_team_size: 2, maximum_team_size: 4 },
            createdBy: 'other-user',
          }),
        },
        eventClub: {
          findFirst: async () => null,
        },
        eventRegistration: {
          findFirst: async () => null,
        },
        $queryRaw: async (query: any) => {
          const text = String(query);
          if (text.includes('get_team_member_counts')) {
            return [{ team_id: validTeamId, member_count: 2 }];
          }
          if (text.includes('get_team_leader_display_names')) {
            return [{ team_id: validTeamId, leader_name: 'Squad Leader Sarah' }];
          }
          if (text.includes('get_authorized_team_rosters')) {
            return [];
          }
          return [];
        },
      };

      (prisma.$transaction as any) = async (cb: any) => cb(mockTx);

      try {
        const result = await teamsService.getTeamById('student-user-1', validTeamId, validEventId);
        assert.strictEqual(result.id, validTeamId);
        assert.strictEqual(result.name, 'Victorious Squad');
        assert.strictEqual(result.event_id, validEventId);
        assert.strictEqual(result.leader_name, 'Squad Leader Sarah');
        assert.strictEqual(result.member_count, 2);
        assert.strictEqual(result.maximum_team_size, 4);
        assert.strictEqual(result.status, 'REGISTERED');
      } finally {
        prisma.$transaction = origTransaction;
      }
    });

    it('allows administrative workflow to lookup team without eventId', async () => {
      const mockTx: any = {
        $executeRaw: async () => {},
        team: {
          findUnique: async () => ({
            id: validTeamId,
            name: 'Admin Inspected Squad',
            eventId: validEventId,
            leaderId: 'lead-1',
            status: 'REGISTERED',
          }),
        },
        user: {
          findUnique: async () => ({
            id: 'admin-user-1',
            globalRole: 'PLATFORM_ADMIN',
          }),
        },
        event: {
          findUnique: async () => ({
            id: validEventId,
            deletedAt: null,
            state: 'PUBLISHED',
            isLocked: false,
            endTime: null,
            registrationStartTime: null,
            registrationEndTime: null,
            metadata: { minimum_team_size: 2, maximum_team_size: 4 },
            createdBy: 'other-user',
          }),
        },
        $queryRaw: async (query: any) => {
          const text = String(query);
          if (text.includes('get_team_member_counts')) {
            return [{ team_id: validTeamId, member_count: 2 }];
          }
          if (text.includes('get_team_leader_display_names')) {
            return [{ team_id: validTeamId, leader_name: 'Squad Leader Sarah' }];
          }
          if (text.includes('get_authorized_team_rosters')) {
            return [];
          }
          return [];
        },
      };

      (prisma.$transaction as any) = async (cb: any) => cb(mockTx);

      try {
        const result = await teamsService.getTeamById('admin-user-1', validTeamId, undefined);
        assert.strictEqual(result.id, validTeamId);
        assert.strictEqual(result.name, 'Admin Inspected Squad');
      } finally {
        prisma.$transaction = origTransaction;
      }
    });
  });

  describe('4. Event Mismatch Check on joinTeam', () => {
    const origTransaction = prisma.$transaction;

    it('rejects joining when expectedEventId does not match team eventId', async () => {
      const mockTx: any = {
        $executeRaw: async () => {},
        user: {
          findUnique: async () => ({
            id: 'student-user-1',
            email: 'student@adypu.edu.in',
            googleSub: 'google-sub-1',
            deletedAt: null,
            globalRole: 'STUDENT',
            clubMemberships: [],
          }),
        },
        team: {
          findUnique: async () => ({
            id: validTeamId,
            name: 'Mismatched Team',
            eventId: otherEventId,
            leaderId: 'lead-1',
            status: 'REGISTERED',
          }),
        },
      };

      (prisma.$transaction as any) = async (cb: any) => cb(mockTx);

      try {
        await assert.rejects(
          async () => {
            await teamsService.joinTeam('student-user-1', validTeamId, undefined, validEventId);
          },
          (err: any) => {
            assert.ok(err instanceof BadRequestError);
            assert.strictEqual(err.message, 'This squad does not belong to this event');
            return true;
          }
        );
      } finally {
        prisma.$transaction = origTransaction;
      }
    });
  });
});

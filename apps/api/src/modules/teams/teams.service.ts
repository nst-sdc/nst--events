import { withUserContext } from '@nst/database';
import { enqueueNotification } from '@nst/shared';
import { prisma } from '../../lib/prisma';
import { NotFoundError, BadRequestError, ForbiddenError } from '../../lib/errors';
import { checkAudienceEligibility } from '../events/audience.service';
import { isInstitutionalEmail, validateRegistrationEligibility } from '../events/events.service';
import { mapDatabaseError } from '../../lib/errors/database-error-mapper';



export interface TeamMemberDto {
  user_id: string;
  full_name: string;
  registration_status: string;
}

export interface TeamListItemDto {
  id: string;
  name: string;
  leader_id: string;
  status: string;
  below_minimum: boolean;
  leader_name: string;
  member_count: number;
  members: TeamMemberDto[];
}

export interface TeamDetailDto extends TeamListItemDto {
  event_id: string;
  minimum_team_size?: number | null;
  maximum_team_size?: number | null;
}

interface TeamCountRow {
  team_id: string;
  member_count: number;
}

interface TeamLeaderNameRow {
  team_id: string;
  leader_name: string;
}

interface AuthorizedRosterRow {
  team_id: string;
  user_id: string;
  full_name: string;
  registration_status: string;
}

/**
 * Fetches batched, RLS-enforced member counts, privacy-safe leader display names,
 * and strictly authorized roster projections without joining restricted Prisma relations
 * (eliminates private-leader 404/500 failures and student teammate RLS undercounts).
 */
async function hydrateAuthorizedTeamProjections(
  tx: any,
  teamIds: string[]
): Promise<{
  countsByTeam: Map<string, number>;
  leaderNamesByTeam: Map<string, string>;
  rostersByTeam: Map<string, TeamMemberDto[]>;
}> {
  const countsByTeam = new Map<string, number>();
  const leaderNamesByTeam = new Map<string, string>();
  const rostersByTeam = new Map<string, TeamMemberDto[]>();

  if (teamIds.length === 0) {
    return { countsByTeam, leaderNamesByTeam, rostersByTeam };
  }

  const [countRows, leaderRows, rosterRows] = await Promise.all([
    tx.$queryRaw`SELECT team_id, member_count FROM public.get_team_member_counts(${teamIds}::uuid[])` as Promise<TeamCountRow[]>,
    tx.$queryRaw`SELECT team_id, leader_name FROM public.get_team_leader_display_names(${teamIds}::uuid[])` as Promise<TeamLeaderNameRow[]>,
    tx.$queryRaw`SELECT team_id, user_id, full_name, registration_status FROM public.get_authorized_team_rosters(${teamIds}::uuid[])` as Promise<AuthorizedRosterRow[]>,
  ]);

  for (const row of countRows || []) {
    countsByTeam.set(row.team_id, Number(row.member_count) || 0);
  }

  for (const row of leaderRows || []) {
    leaderNamesByTeam.set(row.team_id, row.leader_name || 'Team Leader');
  }

  for (const row of rosterRows || []) {
    const existing = rostersByTeam.get(row.team_id) || [];
    existing.push({
      user_id: row.user_id,
      full_name: row.full_name || 'Unknown',
      registration_status: row.registration_status,
    });
    rostersByTeam.set(row.team_id, existing);
  }

  return { countsByTeam, leaderNamesByTeam, rostersByTeam };
}

export const listTeams = async (userId: string, eventId: string, limit: number = 50, cursor?: string) => {
  return withUserContext(userId, async (tx) => {
    const event = await tx.event.findUnique({
      where: { id: eventId },
      select: { id: true, deletedAt: true, metadata: true, createdBy: true },
    });
    if (!event || event.deletedAt) {
      throw new NotFoundError('Event not found');
    }

    const caller = await tx.user.findUnique({
      where: { id: userId },
      select: { id: true, globalRole: true },
    });

    const isGlobalAdmin = caller && ['PLATFORM_ADMIN', 'FACULTY_ADMIN'].includes(caller.globalRole);
    let isEventOrganizer = false;

    if (!isGlobalAdmin) {
      if (event.createdBy === userId) {
        isEventOrganizer = true;
      } else {
        const organizerMembership = await tx.eventClub.findFirst({
          where: {
            eventId,
            club: {
              memberships: {
                some: {
                  userId,
                  role: { in: ['CLUB_ADMIN', 'CORE_MEMBER', 'FACULTY_MENTOR'] },
                  deletedAt: null,
                },
              },
            },
          },
        });
        if (organizerMembership) {
          isEventOrganizer = true;
        }
      }
    }

    // Students and non-organizers are restricted from enumerating all squads to join
    if (!isGlobalAdmin && !isEventOrganizer) {
      const userRegistration = await tx.eventRegistration.findFirst({
        where: {
          eventId,
          userId,
          deletedAt: null,
          registrationStatus: { not: 'CANCELLED' },
          teamId: { not: null },
        },
        select: { teamId: true },
      });

      if (!userRegistration || !userRegistration.teamId) {
        throw new ForbiddenError('Public squad directory enumeration is disabled. Join using a Squad Identifier.');
      }

      const userTeam = await tx.team.findUnique({
        where: { id: userRegistration.teamId, deletedAt: null },
        select: {
          id: true,
          name: true,
          leaderId: true,
          status: true,
        },
      });

      if (!userTeam) {
        return { data: [], pagination: { nextCursor: undefined } };
      }

      const { countsByTeam, leaderNamesByTeam, rostersByTeam } = await hydrateAuthorizedTeamProjections(tx, [userTeam.id]);
      const metadata = event.metadata as any;
      const minTeamSize = metadata && typeof metadata.minimum_team_size === 'number' ? metadata.minimum_team_size : null;
      const memberCount = countsByTeam.get(userTeam.id) ?? 0;
      const below_minimum = userTeam.status === 'REGISTERED' && minTeamSize !== null ? memberCount < minTeamSize : false;

      return {
        data: [{
          id: userTeam.id,
          name: userTeam.name,
          leader_id: userTeam.leaderId,
          status: userTeam.status,
          below_minimum,
          leader_name: leaderNamesByTeam.get(userTeam.id) || 'Team Leader',
          member_count: memberCount,
          members: rostersByTeam.get(userTeam.id) || [],
        }],
        pagination: { nextCursor: undefined },
      };
    }

    const take = limit + 1;
    const teams = await tx.team.findMany({
      where: {
        eventId,
        deletedAt: null,
      },
      take,
      skip: cursor ? 1 : 0,
      cursor: cursor ? { id: cursor } : undefined,
      select: {
        id: true,
        name: true,
        leaderId: true,
        status: true,
      },
      orderBy: { createdAt: 'asc' },
    });

    let nextCursor: string | undefined = undefined;
    if (teams.length > limit) {
      const nextItem = teams.pop();
      nextCursor = nextItem!.id;
    }

    const teamIds = teams.map((t) => t.id);
    const { countsByTeam, leaderNamesByTeam, rostersByTeam } = await hydrateAuthorizedTeamProjections(tx, teamIds);

    const metadata = event.metadata as any;
    const minTeamSize = metadata && typeof metadata.minimum_team_size === 'number' ? metadata.minimum_team_size : null;

    const data: TeamListItemDto[] = teams.map((t) => {
      const memberCount = countsByTeam.get(t.id) ?? 0;
      const below_minimum = t.status === 'REGISTERED' && minTeamSize !== null ? memberCount < minTeamSize : false;

      return {
        id: t.id,
        name: t.name,
        leader_id: t.leaderId,
        status: t.status,
        below_minimum,
        leader_name: leaderNamesByTeam.get(t.id) || 'Team Leader',
        member_count: memberCount,
        members: rostersByTeam.get(t.id) || [],
      };
    });

    return { data, pagination: { nextCursor } };
  });
};

export const getTeamById = async (userId: string, teamId: string, eventId?: string): Promise<TeamDetailDto> => {
  return withUserContext(userId, async (tx) => {
    try {
      const team = await tx.team.findUnique({
        where: { id: teamId, deletedAt: null },
        select: {
          id: true,
          eventId: true,
          name: true,
          leaderId: true,
          status: true,
        },
      });

      if (!team) {
        throw new NotFoundError('Team not found');
      }

      // Check caller role & permissions
      const caller = await tx.user.findUnique({
        where: { id: userId },
        select: { id: true, globalRole: true },
      });

      const isGlobalAdmin = caller && ['PLATFORM_ADMIN', 'FACULTY_ADMIN'].includes(caller.globalRole);
      let isEventOrganizer = false;
      let isTeamMember = team.leaderId === userId;

      if (!isGlobalAdmin) {
        const eventRecord = await tx.event.findUnique({
          where: { id: team.eventId },
          select: { createdBy: true },
        });
        if (eventRecord?.createdBy === userId) {
          isEventOrganizer = true;
        } else {
          const organizerMembership = await tx.eventClub.findFirst({
            where: {
              eventId: team.eventId,
              club: {
                memberships: {
                  some: {
                    userId,
                    role: { in: ['CLUB_ADMIN', 'CORE_MEMBER', 'FACULTY_MENTOR'] },
                    deletedAt: null,
                  },
                },
              },
            },
          });
          if (organizerMembership) {
            isEventOrganizer = true;
          }
        }

        if (!isTeamMember) {
          const userRegistration = await tx.eventRegistration.findFirst({
            where: {
              eventId: team.eventId,
              userId,
              teamId: team.id,
              deletedAt: null,
              registrationStatus: { not: 'CANCELLED' },
            },
            select: { id: true },
          });
          if (userRegistration) {
            isTeamMember = true;
          }
        }
      }

      // Student-facing lookup enforcement:
      // Non-admin, non-organizer, non-team-member must supply eventId
      if (!isGlobalAdmin && !isEventOrganizer && !isTeamMember) {
        if (!eventId) {
          throw new BadRequestError('Event ID is required for squad lookup');
        }
      }

      if (eventId && team.eventId !== eventId) {
        throw new BadRequestError('This squad does not belong to this event');
      }

      const event = await tx.event.findUnique({
        where: { id: team.eventId },
        select: {
          id: true,
          metadata: true,
          deletedAt: true,
          state: true,
          isLocked: true,
          endTime: true,
          registrationStartTime: true,
          registrationEndTime: true,
        },
      });

      if (!event || event.deletedAt) {
        throw new NotFoundError('Team not found');
      }

      const { countsByTeam, leaderNamesByTeam, rostersByTeam } = await hydrateAuthorizedTeamProjections(tx, [team.id]);

      const memberCount = countsByTeam.get(team.id) ?? 0;
      const metadata = event.metadata as any;
      const minTeamSize = metadata && typeof metadata.minimum_team_size === 'number' ? metadata.minimum_team_size : null;
      const maxTeamSize = metadata && typeof metadata.maximum_team_size === 'number' ? metadata.maximum_team_size : null;
      const below_minimum =
        team.status === 'REGISTERED' && minTeamSize !== null
          ? memberCount < minTeamSize
          : false;

      // Event-scoped validation for join verification
      if (eventId) {
        if (team.status === 'CANCELLED') {
          throw new BadRequestError('This squad has been cancelled and is not accepting members');
        }

        const now = new Date();
        if (event.state !== 'PUBLISHED') {
          throw new BadRequestError('Event is not accepting squad registrations');
        }
        if (event.isLocked || (event.endTime && new Date(event.endTime.getTime() + 24 * 60 * 60 * 1000) <= now)) {
          throw new BadRequestError('Event is locked');
        }
        if (event.registrationStartTime && now < event.registrationStartTime) {
          throw new BadRequestError('Registration has not opened yet');
        }
        if (event.registrationEndTime && now >= event.registrationEndTime) {
          throw new BadRequestError('Registration is closed for this event');
        }

        if (maxTeamSize !== null && memberCount >= maxTeamSize) {
          throw new BadRequestError('This squad is full');
        }

        // Prevent lookup confirmation if user already in an active team for this event
        const existingReg = await tx.eventRegistration.findFirst({
          where: {
            eventId: team.eventId,
            userId,
            deletedAt: null,
            registrationStatus: { not: 'CANCELLED' },
          },
          select: { id: true, teamId: true },
        });

        if (existingReg) {
          if (existingReg.teamId === team.id) {
            throw new BadRequestError('You are already a member of this squad');
          } else {
            throw new BadRequestError('You are already part of another squad for this event');
          }
        }
      }

      return {
        id: team.id,
        event_id: team.eventId,
        name: team.name,
        leader_id: team.leaderId,
        status: team.status,
        below_minimum,
        leader_name: leaderNamesByTeam.get(team.id) || 'Team Leader',
        member_count: memberCount,
        minimum_team_size: minTeamSize,
        maximum_team_size: maxTeamSize,
        members: rostersByTeam.get(team.id) || [],
      };
    } catch (err: any) {
      if (err instanceof NotFoundError || err instanceof BadRequestError || err instanceof ForbiddenError) throw err;
      mapDatabaseError(err);
    }
  });
};

export const getSentTeamInvitations = async (userId: string, teamId: string) => {
  return withUserContext(userId, async (tx) => {
    const team = await tx.team.findUnique({
      where: { id: teamId, deletedAt: null },
      select: { id: true, leaderId: true, eventId: true }
    });

    if (!team) {
      throw new NotFoundError('Team not found');
    }

    if (team.leaderId !== userId) {
      throw new ForbiddenError('Only the team leader can view sent invitations');
    }

    return [];
  });
};

import { 
  validateRegistrationResponses, 
  saveRegistrationResponses 
} from '../registrations/registrations.service';

export const createTeam = async (
  userId: string, 
  eventId: string, 
  teamName: string,
  responses?: { fieldDefinitionId: string; value: string }[]
) => {
  return withUserContext(userId, async (tx) => {
    try {
      if (tx.user) {
        const user = await tx.user.findUnique({
          where: { id: userId },
          select: {
            id: true,
            email: true,
            googleSub: true,
            deletedAt: true,
            globalRole: true,
            clubMemberships: {
              where: { deletedAt: null },
              select: { clubId: true, role: true, deletedAt: true },
            },
          },
        });
        const eventClubs = await tx.eventClub.findMany({
          where: { eventId },
          select: { clubId: true },
        });
        validateRegistrationEligibility(user, eventClubs.map((ec) => ec.clubId));
      }

      await validateRegistrationResponses(tx, eventId, responses);

      const result = await tx.$queryRaw<{ create_team: any }[]>`
        SELECT create_team(${eventId}::uuid, ${teamName});
      `;
      const createResult = result[0].create_team;

      if (responses && responses.length > 0 && createResult.registration_id) {
        await saveRegistrationResponses(tx, userId, createResult.registration_id, eventId, responses);
      }

      return { 
        team_id: createResult.team_id, 
        name: teamName, 
        leader_id: userId, 
        status: createResult.status, 
        registration_id: createResult.registration_id 
      };
    } catch (err: any) {
      mapDatabaseError(err);
    }
  });
};

export const joinTeam = async (
  userId: string, 
  teamId: string,
  responses?: { fieldDefinitionId: string; value: string }[],
  expectedEventId?: string
) => {
  return withUserContext(userId, async (tx) => {
    const team = await tx.team.findUnique({ where: { id: teamId, deletedAt: null } });
    if (!team) throw new NotFoundError('Team not found');

    if (expectedEventId && team.eventId !== expectedEventId) {
      throw new BadRequestError('This squad does not belong to this event');
    }

    if (tx.user) {
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          googleSub: true,
          deletedAt: true,
          globalRole: true,
          clubMemberships: {
            where: { deletedAt: null },
            select: { clubId: true, role: true, deletedAt: true },
          },
        },
      });
      const eventClubs = tx.eventClub
        ? await tx.eventClub.findMany({ where: { eventId: team.eventId }, select: { clubId: true } })
        : [];
      validateRegistrationEligibility(user, eventClubs.map((ec) => ec.clubId));
    }

    await validateRegistrationResponses(tx, team.eventId, responses);

    // Fetch all members before mutation using helper SQL function to bypass RLS
    const resultMembers = await tx.$queryRaw<{ get_team_members: string[] }[]>`
      SELECT get_team_members(${teamId}::uuid);
    `;
    const preMembers = resultMembers[0].get_team_members;
    const wasRegistered = team.status === 'REGISTERED';

    try {
      const result = await tx.$queryRaw<{ join_team: any }[]>`
        SELECT join_team(${team.eventId}::uuid, ${teamId}::uuid);
      `;
      const joinResult = result[0].join_team;

      if (responses && responses.length > 0 && joinResult.registration_id) {
        await saveRegistrationResponses(tx, userId, joinResult.registration_id, team.eventId, responses);
      }

      if (joinResult.status === 'REGISTERED') {
        await enqueueNotification({
          tx, userId, type: 'TEAM_REGISTERED', title: 'Team Registered', body: 'Your team is now registered.',
          metadata: { schema_version: 1, routing: { target: 'event_details', fallback: '/events', params: { id: team.eventId } }, entity_ids: { event_id: team.eventId } },
          preferenceGate: 'push_enabled', idempotencyString: `TEAM_REGISTERED:${joinResult.registration_id}`
        });
      } else if (joinResult.status === 'WAITLISTED') {
        await enqueueNotification({
          tx, userId, type: 'TEAM_WAITLISTED', title: 'Team Waitlisted', body: 'Your team has been waitlisted.',
          metadata: { schema_version: 1, routing: { target: 'event_details', fallback: '/events', params: { id: team.eventId } }, entity_ids: { event_id: team.eventId } },
          preferenceGate: 'push_enabled', idempotencyString: `TEAM_WAITLISTED:${joinResult.registration_id}`
        });
      }

      return joinResult;
    } catch (err: any) {
      mapDatabaseError(err);
    }
  });
};

export const leaveTeam = async (userId: string, teamId: string) => {
  return withUserContext(userId, async (tx) => {
    const team = await tx.team.findUnique({ where: { id: teamId } });
    if (!team) throw new NotFoundError('Team not found');

    // Fetch all members before mutation using helper SQL function to bypass RLS
    const resultMembers = await tx.$queryRaw<{ get_team_members: string[] }[]>`
      SELECT get_team_members(${teamId}::uuid);
    `;
    const preMembers = resultMembers[0].get_team_members;
    const wasRegistered = team.status === 'REGISTERED';

    try {
      const result = await tx.$queryRaw<{ leave_team: string[] }[]>`
        SELECT leave_team(${team.eventId}::uuid, ${teamId}::uuid, ${userId}::uuid);
      `;

      const promotedUserIds = result[0].leave_team;
      if (promotedUserIds && promotedUserIds.length > 0) {
        for (const uid of promotedUserIds) {
          await enqueueNotification({
            tx,
            userId: uid,
            type: 'WAITLIST_PROMOTED',
            title: 'You are off the waitlist!',
            body: 'A spot opened up and your team is now registered.',
            metadata: {
              schema_version: 1,
              routing: { target: 'event_details', fallback: '/events', params: { id: team.eventId } },
              entity_ids: { event_id: team.eventId }
            },
            preferenceGate: 'push_enabled',
            idempotencyString: `WAITLIST_PROMOTED:${uid}:${team.eventId}`
          });
        }
      }

      // When the leader leaves, leave_team() marks the team CANCELLED and sets deleted_at = now(),
      // so the tightened teams SELECT RLS policy hides the soft-deleted row from subsequent SELECTs.
      const wasDissolvedByLeader = team.leaderId === userId;
      const postTeamResult = wasDissolvedByLeader
        ? [{ status: 'CANCELLED' }]
        : await tx.$queryRaw<{ status: string }[]>`SELECT status FROM teams WHERE id = ${teamId}::uuid`;
      const postTeamStatus = postTeamResult[0]?.status;
      const remainingUserIds = preMembers.filter((m: string) => m !== userId);

      if (postTeamStatus === 'CANCELLED') {
        for (const uid of remainingUserIds) {
          await enqueueNotification({
            tx, userId: uid, type: 'TEAM_CANCELLED', title: 'Team Cancelled', body: 'Your team leader left, causing the team to dissolve.',
            metadata: { schema_version: 1, routing: { target: 'event_details', fallback: '/events', params: { id: team.eventId } }, entity_ids: { event_id: team.eventId } },
            preferenceGate: 'push_enabled', idempotencyString: `TEAM_CANCEL_LEAD:${teamId}:${uid}`
          });
        }
      } else if (wasRegistered && postTeamStatus === 'WAITLISTED') {
        for (const uid of remainingUserIds) {
          await enqueueNotification({
            tx, userId: uid, type: 'TEAM_WAITLISTED', title: 'Team Demoted to Waitlist', body: 'A member left and your team fell below the minimum size.',
            metadata: { schema_version: 1, routing: { target: 'event_details', fallback: '/events', params: { id: team.eventId } }, entity_ids: { event_id: team.eventId } },
            preferenceGate: 'push_enabled', idempotencyString: `TEAM_DEMOTE:${teamId}:${uid}`
          });
        }
      }

      return promotedUserIds;
    } catch (err: any) {
      mapDatabaseError(err);
      throw err;
    }
  });
};



export const transferLeadership = async (userId: string, teamId: string, newLeaderId: string) => {
  return withUserContext(userId, async (tx) => {
    const team = await tx.team.findUnique({ where: { id: teamId } });
    if (!team) throw new NotFoundError('Team not found');
    if (team.leaderId !== userId) throw new BadRequestError('Only the leader can transfer leadership');

    try {
      const result = await tx.$queryRaw<{ transfer_leadership: any }[]>`
        SELECT transfer_leadership(${team.eventId}::uuid, ${teamId}::uuid, ${newLeaderId}::uuid);
      `;

      await enqueueNotification({
        tx, userId: newLeaderId, type: 'TEAM_LEADERSHIP_TRANSFERRED', title: 'Leadership Transferred', body: 'You are now the leader of your team.',
        metadata: { schema_version: 1, routing: { target: 'event_details', fallback: '/events', params: { id: team.eventId } }, entity_ids: { event_id: team.eventId } },
        preferenceGate: 'push_enabled', idempotencyString: `TEAM_LEAD_TRANS:${teamId}:${newLeaderId}`
      });

      return result[0].transfer_leadership;
    } catch (err: any) {
      mapDatabaseError(err);
    }
  });
};

export const removeMember = async (userId: string, teamId: string, targetUserId: string) => {
  return withUserContext(userId, async (tx) => {
    const team = await tx.team.findUnique({ where: { id: teamId } });
    if (!team) throw new NotFoundError('Team not found');
    if (team.leaderId !== userId) throw new BadRequestError('Only the leader can remove members');
    if (targetUserId === userId) throw new BadRequestError('Leader cannot be removed. Transfer leadership or leave team instead.');

    try {
      const result = await tx.$queryRaw<{ leave_team: string[] }[]>`
        SELECT leave_team(${team.eventId}::uuid, ${teamId}::uuid, ${targetUserId}::uuid);
      `;

      await enqueueNotification({
        tx, userId: targetUserId, type: 'TEAM_MEMBER_REMOVED', title: 'Removed from Team', body: 'You have been removed from your team.',
        metadata: { schema_version: 1, routing: { target: 'event_details', fallback: '/events', params: { id: team.eventId } }, entity_ids: { event_id: team.eventId } },
        preferenceGate: 'push_enabled', idempotencyString: `TEAM_MEM_REM:${teamId}:${targetUserId}`
      });

      // Process waitlist promotion notifications
      const promotedUserIds = result[0].leave_team;
      if (promotedUserIds && promotedUserIds.length > 0) {
        for (const uid of promotedUserIds) {
          await enqueueNotification({
            tx, userId: uid, type: 'TEAM_WAITLIST_PROMOTED', title: 'Team Registered!', body: 'A spot opened up and your team is now registered.',
            metadata: { schema_version: 1, routing: { target: 'event_details', fallback: '/events', params: { id: team.eventId } }, entity_ids: { event_id: team.eventId } },
            preferenceGate: 'push_enabled', idempotencyString: `TEAM_WAIT_PROM:${team.eventId}:${uid}`
          });
        }
      }
    } catch (err: any) {
      mapDatabaseError(err);
    }
  });
};

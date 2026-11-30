import { z } from 'zod';

export const ParamTeamIdSchema = z.object({
  params: z.object({
    id: z.string().uuid({ message: 'Invalid Squad Identifier (must be a valid UUID)' })
  }).passthrough(),
  query: z.object({
    eventId: z.string().uuid({ message: 'Invalid event ID' }).optional()
  }).passthrough().optional(),
}).passthrough();

export const GetTeamSchema = ParamTeamIdSchema;

export const TransferLeadershipSchema = z.object({
  params: z.object({ id: z.string().uuid() }).passthrough(),
  body: z.object({
    new_leader_id: z.string().uuid()
  })
}).passthrough();

export const RemoveMemberSchema = z.object({
  params: z.object({ id: z.string().uuid(), userId: z.string().uuid() }).passthrough(),
}).passthrough();

export const CreateTeamSchema = z.object({
  params: z.object({ id: z.string().uuid() }).passthrough(),
  body: z.object({
    team_name: z.string().min(3).max(50),
    responses: z.array(
      z.object({
        fieldDefinitionId: z.string().uuid(),
        value: z.string(),
      })
    ).optional(),
  })
}).passthrough();

export const JoinTeamSchema = z.object({
  params: z.object({
    id: z.string().uuid({ message: 'Invalid Squad Identifier (must be a valid UUID)' })
  }).passthrough(),
  body: z.object({
    eventId: z.string().uuid({ message: 'Event ID is required and must be a valid UUID' }),
    responses: z.array(
      z.object({
        fieldDefinitionId: z.string().uuid(),
        value: z.string(),
      })
    ).optional(),
  }),
}).passthrough();

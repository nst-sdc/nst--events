import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/authorize';
import { validate } from '../../middleware/validate';
import { adminAcademicProgramsService } from './academic-programs.service';

export const adminAcademicProgramsRouter: Router = Router();

const createProgramSchema = z.object({
  body: z.object({
    name: z.string().trim().min(1).max(120),
    code: z.string().trim().min(1).max(32),
  }),
});

const updateProgramSchema = z.object({
  params: z.object({
    programId: z.string().uuid(),
  }),
  body: z.object({
    name: z.string().trim().min(1).max(120).optional(),
    code: z.string().trim().min(1).max(32).optional(),
  }),
});

// POST /v1/admin/academic-programs
adminAcademicProgramsRouter.post(
  '/',
  authenticate,
  requireRole(['PLATFORM_ADMIN']),
  validate(createProgramSchema),
  async (req, res, next) => {
    try {
      const callerId = req.user!.id;
      const { name, code } = req.body;
      const result = await adminAcademicProgramsService.createProgram(callerId, { name, code });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /v1/admin/academic-programs/:programId
adminAcademicProgramsRouter.patch(
  '/:programId',
  authenticate,
  requireRole(['PLATFORM_ADMIN']),
  validate(updateProgramSchema),
  async (req, res, next) => {
    try {
      const callerId = req.user!.id;
      const programId = req.params.programId;
      const { name, code } = req.body;
      const result = await adminAcademicProgramsService.updateProgram(callerId, programId, { name, code });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  }
);

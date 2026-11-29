import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/authorize';
import { validate } from '../../middleware/validate';
import { adminAcademicBatchesService } from './academic-batches.service';

export const adminAcademicBatchesRouter: Router = Router();

const createBatchSchema = z.object({
  body: z.object({
    program_id: z.string().uuid(),
    admission_year: z.coerce.number().int().min(2000).max(2100),
    graduation_year: z.coerce.number().int().min(2000).max(2110),
  }),
});

const updateBatchSchema = z.object({
  params: z.object({
    batchId: z.string().uuid(),
  }),
  body: z.object({
    admission_year: z.coerce.number().int().min(2000).max(2100).optional(),
    graduation_year: z.coerce.number().int().min(2000).max(2110).optional(),
  }),
});

// POST /v1/admin/academic-batches
adminAcademicBatchesRouter.post(
  '/',
  authenticate,
  requireRole(['PLATFORM_ADMIN']),
  validate(createBatchSchema),
  async (req, res, next) => {
    try {
      const callerId = req.user!.id;
      const { program_id, admission_year, graduation_year } = req.body;
      const result = await adminAcademicBatchesService.createBatch(callerId, {
        programId: program_id,
        admissionYear: admission_year,
        graduationYear: graduation_year,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /v1/admin/academic-batches/:batchId
adminAcademicBatchesRouter.patch(
  '/:batchId',
  authenticate,
  requireRole(['PLATFORM_ADMIN']),
  validate(updateBatchSchema),
  async (req, res, next) => {
    try {
      const callerId = req.user!.id;
      const batchId = req.params.batchId;
      const { admission_year, graduation_year } = req.body; // program_id change not allowed according to general identity preservation rule
      const result = await adminAcademicBatchesService.updateBatch(callerId, batchId, {
        admissionYear: admission_year,
        graduationYear: graduation_year,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  }
);

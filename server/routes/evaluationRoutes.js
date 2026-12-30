import { Router } from 'express';
import { body, param } from 'express-validator';
import requireRole from '../middleware/requireRole.js';
import {
  submitEvaluation,
  getEvaluation,
} from '../controllers/evaluationController.js';

const router = Router();

router.post(
  '/',
  requireRole('supervisor'),
  body('internship_id').isInt({ min: 1 }).withMessage('A valid internship_id is required.'),
  body('period_from').isISO8601({ strict: true }).withMessage('period_from must be a valid date.'),
  body('period_to').isISO8601({ strict: true }).withMessage('period_to must be a valid date.'),
  body('areas_of_strength').trim().notEmpty().withMessage('areas_of_strength is required.'),
  body('areas_to_improve').trim().notEmpty().withMessage('areas_to_improve is required.'),
  submitEvaluation
);

router.get(
  '/internship/:internshipId',
  requireRole('supervisor', 'student', 'coordinator'),
  param('internshipId').isInt({ min: 1 }).withMessage('A valid internshipId is required.'),
  getEvaluation
);

export default router;

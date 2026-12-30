import { Router } from 'express';
import { body, param } from 'express-validator';
import requireRole from '../middleware/requireRole.js';
import {
  myInternships,
  myReports,
  decideReport,
} from '../controllers/supervisorController.js';

const router = Router();

router.use(requireRole('supervisor'));

router.get('/internships', myInternships);

router.get('/reports', myReports);

router.patch(
  '/reports/:reportId/decision',
  param('reportId').isInt({ min: 1 }).withMessage('A valid reportId is required.'),
  body('decision').isIn(['approved', 'rejected']).withMessage('decision must be approved or rejected.'),
  decideReport
);

export default router;

import { Router } from 'express';
import { body, param } from 'express-validator';
import requireRole from '../middleware/requireRole.js';
import {
  myReports,
  submitReport,
  resubmitReport,
} from '../controllers/reportController.js';

const router = Router();

router.use(requireRole('student'));

router.get('/me', myReports);

router.post(
  '/',
  body('internship_id').isInt({ min: 1 }).withMessage('A valid internship_id is required.'),
  body('report_number')
    .isInt({ min: 1, max: 4 })
    .withMessage('report_number must be between 1 and 4.'),
  body('due_date').isISO8601({ strict: true }).withMessage('A valid due_date (YYYY-MM-DD) is required.'),
  submitReport
);

router.put(
  '/:reportId',
  param('reportId').isInt({ min: 1 }).withMessage('A valid reportId is required.'),
  resubmitReport
);

export default router;

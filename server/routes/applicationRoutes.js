import { Router } from 'express';
import requireRole from '../middleware/requireRole.js';
import {
  myApplications,
  decideApplication,
} from '../controllers/applicationsController.js';

const router = Router();

router.get('/me', requireRole('student'), myApplications);
router.patch('/:applicationId/decision', requireRole('company'), decideApplication);

export default router;

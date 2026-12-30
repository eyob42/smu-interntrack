import { Router } from 'express';
import { body } from 'express-validator';
import requireRole from '../middleware/requireRole.js';
import {
  createPosting,
  listOpenPostings,
  updatePosting,
  closePosting,
  listPostingApplications,
  applyToPosting,
} from '../controllers/postingsController.js';

const router = Router();

// Students browse and apply; companies publish and manage. Same base path,
// different role gates per method.

router.get('/', requireRole('student'), listOpenPostings);

router.post(
  '/',
  requireRole('company'),
  body('title').trim().notEmpty().withMessage('Title is required.'),
  body('positions').optional({ values: 'falsy' }).isInt({ min: 1 }).withMessage('positions must be an integer of at least 1.'),
  body('deadline').isISO8601({ strict: true }).withMessage('A valid deadline (YYYY-MM-DD) is required.'),
  body('department')
    .optional({ values: 'falsy' })
    .isIn(['Accounting', 'Marketing Management', 'Management', 'Informatics', 'THM', 'Economics'])
    .withMessage('A valid department is required.'),
  createPosting
);

router.patch('/:postingId', requireRole('company'), updatePosting);
router.patch('/:postingId/close', requireRole('company'), closePosting);

router.get(
  '/:postingId/applications',
  requireRole('company'),
  listPostingApplications
);

router.post('/:postingId/apply', requireRole('student'), applyToPosting);

export default router;

import { Router } from 'express';
import { body } from 'express-validator';
import requireRole from '../middleware/requireRole.js';
import {
  listCompanies,
  decideCompany,
  createUser,
  createSelfFoundInternship,
  dashboard,
} from '../controllers/coordinatorController.js';

const router = Router();

router.use(requireRole('coordinator'));

router.get('/dashboard', dashboard);

router.get('/companies', listCompanies);

router.patch(
  '/companies/:companyId/decision',
  body('decision').isIn(['approved', 'rejected']).withMessage('decision must be approved or rejected.'),
  decideCompany
);

router.post(
  '/users',
  body('fullName').trim().notEmpty().withMessage('Full name is required.'),
  body('email').trim().isEmail().withMessage('A valid email is required.'),
  body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters.'),
  body('accountType').isIn(['student', 'supervisor']).withMessage('accountType must be student or supervisor.'),
  createUser
);

router.post(
  '/internships',
  body('studentId').isInt({ min: 1 }).withMessage('A valid studentId is required.'),
  body('supervisorId').isInt({ min: 1 }).withMessage('A valid supervisorId is required.'),
  body('companyName').trim().notEmpty().withMessage('companyName is required.'),
  body('startDate').isISO8601({ strict: true }).withMessage('startDate must be a valid date.'),
  body('endDate').isISO8601({ strict: true }).withMessage('endDate must be a valid date.'),
  createSelfFoundInternship
);

export default router;

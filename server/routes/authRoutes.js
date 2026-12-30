import { Router } from 'express';
import { body } from 'express-validator';
import { register, login, logout, me } from '../controllers/authController.js';
import jwtAuth from '../middleware/jwtAuth.js';

const router = Router();

// express-validator chains (camelCase body fields). The client-supplied role
// field is intentionally never validated or read — the controller derives the
// role from accountType only.
router.post(
  '/register',
  body('fullName').trim().notEmpty().withMessage('Full name is required.'),
  body('email').trim().isEmail().withMessage('A valid email is required.'),
  body('password')
    .isLength({ min: 6 })
    .withMessage('Password must be at least 6 characters.'),
  body('accountType')
    .optional({ values: 'falsy' })
    .isIn(['student', 'company'])
    .withMessage('Account type must be student or company.'),
  body('universityId').optional({ values: 'falsy' }).trim().notEmpty(),
  body('department')
    .optional({ checkFalsy: true })
    .isIn([
      'Accounting',
      'Marketing Management',
      'Management',
      'Informatics',
      'THM',
      'Economics',
    ])
    .withMessage('A valid department is required.'),
  body('companyName').optional({ values: 'falsy' }).trim().notEmpty(),
  register
);

router.post(
  '/login',
  body('email').isEmail().withMessage('A valid email is required.'),
  body('password').notEmpty().withMessage('Password is required.'),
  login
);

router.post('/logout', logout);

router.get('/me', jwtAuth, me);

export default router;

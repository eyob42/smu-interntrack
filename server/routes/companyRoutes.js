import { Router } from 'express';
import requireRole from '../middleware/requireRole.js';
import {
  getProfile,
  updateProfile,
  createSupervisor,
  listMyPostings,
  listMySupervisors,
} from '../controllers/companyController.js';

const router = Router();

router.use(requireRole('company'));

router.get('/profile', getProfile);
router.put('/profile', updateProfile);
router.get('/postings', listMyPostings);
router.get('/supervisors', listMySupervisors);
router.post('/supervisors', createSupervisor);

export default router;

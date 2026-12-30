import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import pool from './db/pool.js';
import authRoutes from './routes/authRoutes.js';
import coordinatorRoutes from './routes/coordinatorRoutes.js';
import companyRoutes from './routes/companyRoutes.js';
import postingsRoutes from './routes/postingsRoutes.js';
import applicationRoutes from './routes/applicationRoutes.js';
import reportRoutes from './routes/reportRoutes.js';
import supervisorRoutes from './routes/supervisorRoutes.js';
import evaluationRoutes from './routes/evaluationRoutes.js';
import { startNotificationCron } from './services/notificationService.js';

const REQUIRED_ENV = ['DB_HOST', 'DB_USER', 'DB_PASS', 'DB_NAME', 'JWT_SECRET', 'EMAIL_USER', 'EMAIL_PASS'];
const missing = REQUIRED_ENV.filter((key) => !process.env[key] || !String(process.env[key]).trim());
if (missing.length > 0) {
  console.error(`Missing required environment variables: ${missing.join(', ')}`);
  process.exit(1);
}

const app = express();
app.disable('x-powered-by');

app.use(express.json());
app.use(cookieParser());

app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', uptime: process.uptime() });
  } catch (err) {
    console.error('health check error:', err.message);
    res.status(503).json({ status: 'error', error: 'Database unavailable.' });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/coordinator', coordinatorRoutes);
app.use('/api/company', companyRoutes);
app.use('/api/postings', postingsRoutes);
app.use('/api/applications', applicationRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/supervisor', supervisorRoutes);
app.use('/api/evaluations', evaluationRoutes);

// Unknown API routes -> JSON 404 (never fall through to an HTML error page).
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

// Central error handler -> JSON 500 (400 for malformed JSON bodies).
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.statusCode === 400)) {
    return res.status(400).json({ error: 'Invalid JSON request body.' });
  }
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error.' });
});

const PORT = Number(process.env.PORT) || 4000;
const server = app.listen(PORT, () => {
  console.log(`SMU InternTrack API listening on port ${PORT}`);
});

// Daily 08:00 overdue-reminder job (SDD 3.4.7); DISABLE_CRON=1 skips it
// (e.g. for tests or running multiple instances).
const cronTask = process.env.DISABLE_CRON === '1' ? null : startNotificationCron();

// Graceful shutdown on SIGTERM (Railway deploys) — also cover SIGINT for local runs.
async function shutdown(signal) {
  console.log(`${signal} received — shutting down gracefully.`);
  server.close(async () => {
    try {
      // Stop the cron task before closing the MySQL pool (SDD 3.4.7).
      if (cronTask) cronTask.stop();
      console.log('Notification cron stopped.');
      await pool.end();
      console.log('DB pool closed.');
      process.exit(0);
    } catch (err) {
      console.error('Error closing DB pool:', err.message);
      process.exit(1);
    }
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

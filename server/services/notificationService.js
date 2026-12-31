import nodemailer from 'nodemailer';
import cron from 'node-cron';
import pool from '../db/pool.js';

// Gmail SMTP transport from EMAIL_USER / EMAIL_PASS (validated at startup).
export function createTransporter() {
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT) || 465,
    secure: (Number(process.env.SMTP_PORT) || 465) === 465,
    auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
  });
}

// Optional Resend delivery: when RESEND_API_KEY is set, use the Resend HTTPS
// API instead of SMTP. Falls back transparently to the transporter.sendMail
// path so all existing unit tests (which inject a mock transporter) remain
// untouched and green — they never set RESEND_API_KEY.
async function sendWithResend(to, subject, text) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: process.env.EMAIL_USER || 'noreply@smu-interntrack.et',
      to,
      subject,
      text,
    }),
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Resend API error ${response.status}: ${body.slice(0, 200)}`);
  }
  return response.json();
}

/**
 * Send a mail using Resend when RESEND_API_KEY is set, otherwise fall back to
 * transporter.sendMail. This keeps the unit-test interface (injected mock
 * transporter) fully intact.
 */
async function sendMail(transporter, mailOptions) {
  if (process.env.RESEND_API_KEY) {
    return sendWithResend(mailOptions.to, mailOptions.subject, mailOptions.text);
  }
  return transporter.sendMail(mailOptions);
}

const OVERDUE_REPORTS_SQL = `SELECT r.report_id, r.report_number, r.due_date,
    i.internship_id, s.university_id, u.user_id AS student_user_id,
    u.full_name AS student_name, u.email AS student_email
  FROM biweekly_reports r
  JOIN internships i ON i.internship_id = r.internship_id
  JOIN students s ON s.student_id = i.student_id
  JOIN users u ON u.user_id = s.user_id
  WHERE r.status = 'not_submitted'
    AND CURDATE() > DATE_ADD(r.due_date, INTERVAL 5 DAY)`;

function reminderTag(reportId) {
  return `[report ${reportId}]`;
}

function reminderMessage(row) {
  return (
    `Dear ${row.student_name}, your biweekly report #${row.report_number} for internship ` +
    `${row.internship_id} was due ${row.due_date} (5-day grace period passed) and is still ` +
    `not submitted. Please submit it as soon as possible. ${reminderTag(row.report_id)}`
  );
}

// Daily 08:00 overdue sweep (SDD 3.4.7). pool and transporter are injected so
// the job is unit-testable without live MySQL/SMTP. Returns counters and
// never throws for a single bad recipient.
export async function runOverdueCheck(dbPool = pool, transporter = createTransporter()) {
  const summary = { overdue: 0, sent: 0, failed: 0, skipped: 0 };

  const [rows] = await dbPool.query(OVERDUE_REPORTS_SQL);
  summary.overdue = rows.length;

  for (const row of rows) {
    try {
      // Idempotent per day per report: skip when an overdue_reminder for this
      // exact report was already logged today for this student.
      const [remindedRows] = await dbPool.query(
        `SELECT EXISTS (
           SELECT 1 FROM notifications
            WHERE user_id = ? AND type = 'overdue_reminder'
              AND message LIKE ?
              AND DATE(created_at) = CURDATE()
         ) AS reminded`,
        [row.student_user_id, `%${reminderTag(row.report_id)}%`]
      );
      if (Number(remindedRows[0]?.reminded ?? 0) > 0) {
        summary.skipped += 1;
        continue;
      }

      const message = reminderMessage(row);
      let status = 'sent';
      try {
        await sendMail(transporter, {
          from: process.env.EMAIL_USER,
          to: row.student_email,
          subject: 'SMU InternTrack: overdue biweekly report reminder',
          text: message,
        });
        summary.sent += 1;
      } catch (mailErr) {
        // One bad recipient must never crash the sweep.
        status = 'failed';
        summary.failed += 1;
        console.error(
          `overdue reminder send failed for user ${row.student_user_id}:`,
          mailErr.code || mailErr.message
        );
      }

      await dbPool.query(
        `INSERT INTO notifications (user_id, type, title, message, status, sent_at)
         VALUES (?, 'overdue_reminder', ?, ?, ?, NOW())`,
        [row.student_user_id, 'Overdue biweekly report', message, status]
      );
    } catch (err) {
      summary.failed += 1;
      console.error('overdue reminder processing failed:', err.code || err.message);
    }
  }

  return summary;
}

// Schedules the 08:00 AM (server time) job and returns the cron task handle.
export function startNotificationCron() {
  const task = cron.schedule('0 8 * * *', async () => {
    try {
      const summary = await runOverdueCheck();
      console.log('overdue cron summary:', summary);
    } catch (err) {
      console.error('overdue cron run failed:', err.code || err.message);
    }
  });
  console.log('Overdue notification cron scheduled at 08:00 daily.');
  return task;
}

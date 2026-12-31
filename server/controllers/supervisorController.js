import pool from '../db/pool.js';
import { resolveSupervisor, badRequest } from '../lib/dbHelpers.js';

const REPORT_STATUS_VALUES = ['not_submitted', 'pending', 'approved', 'rejected'];

const REPORT_LIST_COLUMNS = `r.report_id, r.internship_id, r.report_number, r.due_date, r.status,
  r.submitted_at, r.h1, r.h2, r.supervisor_feedback, r.reflection,
  (r.status = 'not_submitted' AND CURDATE() > DATE_ADD(r.due_date, INTERVAL 5 DAY)) AS is_overdue`;

// GET /api/supervisor/internships — only this supervisor's assigned interns.
export async function myInternships(req, res) {
  try {
    const supervisor = await resolveSupervisor(req.user.id);
    if (!supervisor) return res.status(404).json({ error: 'Supervisor profile not found.' });

    const [rows] = await pool.query(
      `SELECT i.internship_id, i.company_name, i.start_date, i.end_date, i.status AS internship_status,
              s.university_id, s.section, s.department, u.full_name, u.email,
              (SELECT COUNT(*) FROM biweekly_reports r
                WHERE r.internship_id = i.internship_id AND r.status = 'approved') AS approved_reports,
              (SELECT COUNT(*) FROM biweekly_reports r
                WHERE r.internship_id = i.internship_id
                  AND r.status = 'not_submitted'
                  AND CURDATE() > DATE_ADD(r.due_date, INTERVAL 5 DAY)) AS overdue_reports,
              EXISTS (SELECT 1 FROM evaluations e WHERE e.internship_id = i.internship_id) AS evaluation_submitted
         FROM internships i
         JOIN students s ON s.student_id = i.student_id
         JOIN users u ON u.user_id = s.user_id
        WHERE i.supervisor_id = ?
        ORDER BY i.start_date DESC`,
      [supervisor.supervisor_id]
    );

    return res.json({
      internships: rows.map((row) => ({
        id: row.internship_id,
        companyName: row.company_name,
        startDate: row.start_date,
        endDate: row.end_date,
        status: row.internship_status,
        student: {
          universityId: row.university_id,
          fullName: row.full_name,
          email: row.email,
          section: row.section,
          department: row.department,
        },
        approvedReports: Number(row.approved_reports),
        overdueReports: Number(row.overdue_reports),
        evaluationSubmitted: Boolean(row.evaluation_submitted),
      })),
    });
  } catch (err) {
    console.error('myInternships error:', err);
    return res.status(500).json({ error: 'Failed to load internships.' });
  }
}

// GET /api/supervisor/reports?status=pending
export async function myReports(req, res) {
  const status = req.query.status;
  if (status !== undefined && !REPORT_STATUS_VALUES.includes(status)) {
    return badRequest(
      res,
      'status must be not_submitted, pending, approved or rejected.'
    );
  }

  try {
    const supervisor = await resolveSupervisor(req.user.id);
    if (!supervisor) return res.status(404).json({ error: 'Supervisor profile not found.' });

    const base = `SELECT ${REPORT_LIST_COLUMNS}, s.university_id, s.section, u.full_name AS student_name
         FROM biweekly_reports r
         JOIN internships i ON i.internship_id = r.internship_id
         JOIN students s ON s.student_id = i.student_id
         JOIN users u ON u.user_id = s.user_id
        WHERE i.supervisor_id = ?`;
    const [rows] = status
      ? await pool.query(`${base} AND r.status = ? ORDER BY r.due_date ASC`, [
          supervisor.supervisor_id,
          status,
        ])
      : await pool.query(`${base} ORDER BY r.due_date ASC`, [supervisor.supervisor_id]);

    return res.json({
      reports: rows.map((row) => ({
        id: row.report_id,
        internshipId: row.internship_id,
        reportNumber: row.report_number,
        studentName: row.student_name,
        universityId: row.university_id,
        section: row.section,
        dueDate: row.due_date,
        status: row.status,
        submittedAt: row.submitted_at,
        supervisorFeedback: row.supervisor_feedback,
        reportTotal: Number(row.h1) + Number(row.h2),
        isOverdue: Boolean(row.is_overdue),
      })),
    });
  } catch (err) {
    console.error('myReports error:', err);
    return res.status(500).json({ error: 'Failed to load reports.' });
  }
}

// Best-effort notification row; never blocks the decision flow.
// status = 'queued' because no SMTP is sent here (no transporter available in
// this synchronous path; the nightly cron handles actual email delivery).
async function insertNotification(conn, userId, type, title, message) {
  try {
    await conn.query(
      `INSERT INTO notifications (user_id, type, title, message, status)
       VALUES (?, ?, ?, ?, 'queued')`,
      [userId, type, title, message]
    );
  } catch (err) {
    console.error(`notification insert failed (${type}):`, err.code || err.message);
  }
}

// PATCH /api/supervisor/reports/:reportId/decision — UC-07 report review.
export async function decideReport(req, res) {
  const reportId = Number(req.params.reportId);
  if (!Number.isInteger(reportId) || reportId <= 0) {
    return badRequest(res, 'A valid reportId is required.');
  }

  const decision = req.body?.decision;
  const supervisorFeedback =
    req.body?.supervisor_feedback === undefined || req.body?.supervisor_feedback === null
      ? null
      : String(req.body.supervisor_feedback);

  if (decision !== 'approved' && decision !== 'rejected') {
    return badRequest(res, 'decision must be approved or rejected.');
  }
  if (decision === 'rejected' && (!supervisorFeedback || !supervisorFeedback.trim())) {
    return badRequest(res, 'supervisor_feedback is required when rejecting a report.');
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.query(
      `SELECT r.report_id, r.internship_id, r.report_number, r.status,
              i.supervisor_id, s.user_id AS student_user_id, u.full_name AS student_name
         FROM biweekly_reports r
         JOIN internships i ON i.internship_id = r.internship_id
         JOIN students s ON s.student_id = i.student_id
         JOIN users u ON u.user_id = s.user_id
        WHERE r.report_id = ? LIMIT 1`,
      [reportId]
    );
    const report = rows[0];
    if (!report) {
      await conn.rollback();
      return res.status(404).json({ error: 'Report not found.' });
    }

    const supervisor = await resolveSupervisor(req.user.id);
    if (!supervisor || report.supervisor_id !== supervisor.supervisor_id) {
      await conn.rollback();
      return res.status(403).json({ error: 'Access denied. Insufficient permissions.' });
    }
    if (report.status !== 'pending') {
      await conn.rollback();
      return badRequest(res, 'Only pending reports can be reviewed.');
    }

    await conn.query(
      'UPDATE biweekly_reports SET status = ?, supervisor_feedback = ? WHERE report_id = ?',
      [decision === 'approved' ? 'approved' : 'rejected', supervisorFeedback, reportId]
    );

    if (decision === 'approved') {
      const [countRows] = await conn.query(
        "SELECT COUNT(*) AS approved_total FROM biweekly_reports WHERE internship_id = ? AND status = 'approved'",
        [report.internship_id]
      );
      if (Number(countRows[0].approved_total) >= 4) {
        await conn.query(
          "UPDATE internships SET status = 'evaluation_pending' WHERE internship_id = ? AND status = 'active'",
          [report.internship_id]
        );
      }
    }

    await insertNotification(
      conn,
      report.student_user_id,
      decision === 'approved' ? 'report_approved' : 'report_rejected',
      decision === 'approved' ? 'Biweekly report approved' : 'Biweekly report rejected',
      decision === 'approved'
        ? `Your report #${report.report_number} was approved by your supervisor.`
        : `Your report #${report.report_number} was rejected by your supervisor. Please revise and resubmit.`
    );

    await conn.commit();

    const [updated] = await conn.query(
      'SELECT * FROM biweekly_reports WHERE report_id = ?',
      [reportId]
    );
    return res.json({
      message: decision === 'approved' ? 'Report approved.' : 'Report rejected.',
      report: updated[0],
    });
  } catch (err) {
    await conn.rollback();
    console.error('decideReport error:', err);
    return res.status(500).json({ error: 'Failed to review report.' });
  } finally {
    conn.release();
  }
}

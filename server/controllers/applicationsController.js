import pool from '../db/pool.js';
import { resolveCompany, resolveStudent, badRequest, isValidDateString } from '../lib/dbHelpers.js';
import { createInitialReportSlots } from '../lib/reportSlots.js';

// GET /api/applications/me — student-only.
export async function myApplications(req, res) {
  try {
    const student = await resolveStudent(req.user.id);
    if (!student) return res.status(404).json({ error: 'Student profile not found.' });

    const [rows] = await pool.query(
      `SELECT a.application_id, a.status, a.message, a.applied_at,
              p.posting_id, p.title AS posting_title, p.deadline AS posting_deadline,
              c.company_name, c.status AS company_status
         FROM applications a
         JOIN internship_postings p ON p.posting_id = a.posting_id
         JOIN companies c ON c.company_id = p.company_id
        WHERE a.student_id = ?
        ORDER BY a.applied_at DESC`,
      [student.student_id]
    );
    return res.json({ applications: rows });
  } catch (err) {
    console.error('myApplications error:', err);
    return res.status(500).json({ error: 'Failed to list your applications.' });
  }
}

// PATCH /api/applications/:applicationId/decision — company-only, ownership via posting.
export async function decideApplication(req, res) {
  const applicationId = Number(req.params.applicationId);
  if (!Number.isInteger(applicationId) || applicationId <= 0) {
    return badRequest(res, 'A valid applicationId is required.');
  }

  const body = req.body ?? {};
  const decision = body.decision;
  if (decision !== 'accepted' && decision !== 'rejected') {
    return badRequest(res, 'decision must be accepted or rejected.');
  }

  const supervisorId = body.supervisorId ? Number(body.supervisorId) : null;
  const startDate = body.startDate;
  const endDate = body.endDate;

  if (decision === 'accepted') {
    if (!Number.isInteger(supervisorId) || supervisorId <= 0) {
      return badRequest(res, 'A valid supervisorId is required to accept.');
    }
    if (!isValidDateString(startDate) || !isValidDateString(endDate)) {
      return badRequest(res, 'startDate and endDate must be valid dates (YYYY-MM-DD).');
    }
    if (String(startDate) >= String(endDate)) {
      return badRequest(res, 'Start date must be before end date.');
    }
  }

  try {
    const company = await resolveCompany(req.user.id);
    if (!company) return res.status(404).json({ error: 'Company profile not found.' });

    const [rows] = await pool.query(
      `SELECT a.*, p.company_id AS posting_company_id, p.title AS posting_title
         FROM applications a
         JOIN internship_postings p ON p.posting_id = a.posting_id
        WHERE a.application_id = ? LIMIT 1`,
      [applicationId]
    );
    const application = rows[0];
    if (!application) return res.status(404).json({ error: 'Application not found.' });
    if (application.posting_company_id !== company.company_id) {
      return res.status(403).json({ error: 'Access denied. Insufficient permissions.' });
    }

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      let internship = null;
      if (decision === 'rejected') {
        await conn.query(
          "UPDATE applications SET status = 'rejected' WHERE application_id = ?",
          [applicationId]
        );
      } else {
        const [supervisorRows] = await conn.query(
          'SELECT supervisor_id FROM supervisors WHERE supervisor_id = ? AND company_id = ? LIMIT 1',
          [supervisorId, company.company_id]
        );
        if (supervisorRows.length === 0) {
          await conn.rollback();
          return res
            .status(404)
            .json({ error: 'Supervisor not found for this company.' });
        }

        // BR-02: a student may only have one active internship at a time.
        const [activeRows] = await conn.query(
          `SELECT internship_id FROM internships
            WHERE student_id = ? AND status IN ('not_started','active','evaluation_pending') LIMIT 1`,
          [application.student_id]
        );
        if (activeRows.length > 0) {
          await conn.rollback();
          return res.status(409).json({ error: 'Student already has an active internship.' });
        }

        await conn.query(
          "UPDATE applications SET status = 'accepted' WHERE application_id = ?",
          [applicationId]
        );

        const [result] = await conn.query(
          `INSERT INTO internships
             (application_id, student_id, company_id, company_name, supervisor_id,
              start_date, end_date, status)
           VALUES (?, ?, ?, NULL, ?, ?, ?, 'active')`,
          [
            application.application_id,
            application.student_id,
            company.company_id,
            supervisorId,
            startDate,
            endDate,
          ]
        );
        const internshipId = result.insertId;

        // FR-08 / FR-15: create 4 server-assigned due-date report slots.
        await createInitialReportSlots(conn, internshipId, startDate);

        const [internshipRows] = await conn.query(
          'SELECT * FROM internships WHERE internship_id = ?',
          [internshipId]
        );
        internship = internshipRows[0];
      }

      await conn.commit();

      const [updatedRows] = await pool.query(
        'SELECT application_id, posting_id, student_id, status, applied_at FROM applications WHERE application_id = ?',
        [applicationId]
      );
      return res.json({
        message:
          decision === 'accepted'
            ? 'Application accepted and internship created.'
            : 'Application rejected.',
        application: updatedRows[0],
        ...(internship ? { internship } : {}),
      });
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.error('decideApplication error:', err);
    return res.status(500).json({ error: 'Failed to process application decision.' });
  }
}

import pool from '../db/pool.js';
import { APPRAISAL_AREAS, validateAppraisalRatings } from '../config/appraisalAreas.js';
import {
  resolveSupervisor,
  resolveStudent,
  badRequest,
  isValidDateString,
} from '../lib/dbHelpers.js';

// POST /api/evaluations — UC-08 supervisor appraisal (23 areas).
export async function submitEvaluation(req, res) {
  const body = req.body ?? {};
  const internshipId = Number(body.internship_id);
  const periodFrom = body.period_from;
  const periodTo = body.period_to;
  const areasOfStrength = String(body.areas_of_strength ?? '').trim();
  const areasToImprove = String(body.areas_to_improve ?? '').trim();

  if (!Number.isInteger(internshipId) || internshipId <= 0) {
    return badRequest(res, 'A valid internship_id is required.');
  }
  if (!isValidDateString(periodFrom) || !isValidDateString(periodTo)) {
    return badRequest(res, 'period_from and period_to must be valid dates (YYYY-MM-DD).');
  }
  if (String(periodFrom) > String(periodTo)) {
    return badRequest(res, 'period_from must be on or before period_to.');
  }
  if (!areasOfStrength) return badRequest(res, 'areas_of_strength is required.');
  if (!areasToImprove) return badRequest(res, 'areas_to_improve is required.');

  const ratingsCheck = validateAppraisalRatings(body.ratings);
  if (!ratingsCheck.valid) {
    return res.status(400).json({
      error: ratingsCheck.errors[0],
      errors: ratingsCheck.errors,
    });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [internshipRows] = await conn.query(
      `SELECT i.internship_id, i.supervisor_id, s.user_id AS student_user_id, u.full_name AS student_name
         FROM internships i
         JOIN students s ON s.student_id = i.student_id
         JOIN users u ON u.user_id = s.user_id
        WHERE i.internship_id = ? LIMIT 1`,
      [internshipId]
    );
    const internship = internshipRows[0];
    if (!internship) {
      await conn.rollback();
      return res.status(404).json({ error: 'Internship not found.' });
    }

    const supervisor = await resolveSupervisor(req.user.id);
    if (!supervisor || internship.supervisor_id !== supervisor.supervisor_id) {
      await conn.rollback();
      return res.status(403).json({ error: 'Access denied. Insufficient permissions.' });
    }

    const ratings = body.ratings;
    const [result] = await conn.query(
      `INSERT INTO evaluations
         (internship_id, supervisor_id, period_from, period_to,
          ${APPRAISAL_AREAS.join(', ')}, areas_of_strength, areas_to_improve)
       VALUES (?, ?, ?, ?, ${APPRAISAL_AREAS.map(() => '?').join(', ')}, ?, ?)`,
      [
        internshipId,
        supervisor.supervisor_id,
        periodFrom,
        periodTo,
        ...APPRAISAL_AREAS.map((col) => ratings[col]),
        areasOfStrength,
        areasToImprove,
      ]
    );

    // Completion is derived from approved reports — never from any grade.
    const [countRows] = await conn.query(
      "SELECT COUNT(*) AS approved_total FROM biweekly_reports WHERE internship_id = ? AND status = 'approved'",
      [internshipId]
    );
    const allReportsApproved = Number(countRows[0].approved_total) >= 4;
    await conn.query(
      `UPDATE internships SET status = ? WHERE internship_id = ?`,
      [allReportsApproved ? 'complete' : 'evaluation_pending', internshipId]
    );

    await conn.commit();

    const [evaluation] = await conn.query('SELECT * FROM evaluations WHERE evaluation_id = ?', [
      result.insertId,
    ]);
    return res.status(201).json({
      message: 'Evaluation submitted.',
      evaluation: evaluation[0],
      internshipStatus: allReportsApproved ? 'complete' : 'evaluation_pending',
    });
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_DUP_ENTRY') {
      return res
        .status(409)
        .json({ error: 'An evaluation has already been submitted for this internship.' });
    }
    console.error('submitEvaluation error:', err);
    return res.status(500).json({ error: 'Failed to submit evaluation.' });
  } finally {
    conn.release();
  }
}

// GET /api/evaluations/internship/:internshipId — assigned supervisor,
// owning student, or coordinator only.
export async function getEvaluation(req, res) {
  const internshipId = Number(req.params.internshipId);
  if (!Number.isInteger(internshipId) || internshipId <= 0) {
    return badRequest(res, 'A valid internshipId is required.');
  }

  try {
    const [rows] = await pool.query(
      `SELECT e.*, i.supervisor_id, i.student_id, s.user_id AS student_user_id
         FROM evaluations e
         JOIN internships i ON i.internship_id = e.internship_id
         JOIN students s ON s.student_id = i.student_id
        WHERE e.internship_id = ? LIMIT 1`,
      [internshipId]
    );
    const evaluation = rows[0];
    if (!evaluation) return res.status(404).json({ error: 'Evaluation not found.' });

    let allowed = false;
    if (req.user.role === 'coordinator') {
      allowed = true;
    } else if (req.user.role === 'supervisor') {
      const supervisor = await resolveSupervisor(req.user.id);
      allowed = Boolean(supervisor) && evaluation.supervisor_id === supervisor.supervisor_id;
    } else if (req.user.role === 'student') {
      allowed = evaluation.student_user_id === req.user.id;
    }
    if (!allowed) {
      return res.status(403).json({ error: 'Access denied. Insufficient permissions.' });
    }

    const ratings = Object.fromEntries(
      APPRAISAL_AREAS.map((col) => [col, evaluation[col] === null ? null : Number(evaluation[col])])
    );
    return res.json({
      evaluation: {
        id: evaluation.evaluation_id,
        internshipId: evaluation.internship_id,
        supervisorId: evaluation.supervisor_id,
        periodFrom: evaluation.period_from,
        periodTo: evaluation.period_to,
        ratings,
        areasOfStrength: evaluation.areas_of_strength,
        areasToImprove: evaluation.areas_to_improve,
        submittedAt: evaluation.submitted_at,
      },
    });
  } catch (err) {
    console.error('getEvaluation error:', err);
    return res.status(500).json({ error: 'Failed to load evaluation.' });
  }
}

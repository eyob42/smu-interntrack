import { validationResult } from 'express-validator';
import pool from '../db/pool.js';
import { TRACK_RULES } from '../config/trackRules.js';
import { computeReportDueDates } from '../config/reportSchedule.js';
import {
  calculateReportHours,
  HOUR_CATEGORIES,
  serializeDailyHours,
  deserializeDailyHours,
} from '../services/hourCalculator.js';
import { resolveStudent, badRequest } from '../lib/dbHelpers.js';

const REPORT_COLUMNS = `r.report_id, r.internship_id, r.report_number, r.week1_activities,
  r.week2_activities, r.daily_hours_json, r.h1, r.h2, r.observing_hrs, r.planning_hrs, r.assisting_hrs,
  r.heading_hrs, r.admin_hrs, r.meeting_hrs, r.misc_hrs, r.misc_description,
  r.reflection, r.meetings_and_readings, r.course_feedback, r.due_date, r.status,
  r.submitted_at,
  (r.status = 'not_submitted' AND CURDATE() > DATE_ADD(r.due_date, INTERVAL 5 DAY)) AS is_overdue`;

function firstValidationError(req, res) {
  const errors = validationResult(req).array().map((e) => e.msg);
  if (errors.length > 0) {
    res.status(400).json({ error: errors[0], errors });
    return true;
  }
  return false;
}

function sumCategories(row) {
  return HOUR_CATEGORIES.reduce((sum, key) => sum + Number(row[key] ?? 0), 0);
}

function decorateReport(row, rule) {
  const reportTotal = Number(row.h1) + Number(row.h2);
  const categoryTotal = sumCategories(row);
  return {
    id: row.report_id,
    internshipId: row.internship_id,
    reportNumber: row.report_number,
    week1Activities: row.week1_activities,
    week2Activities: row.week2_activities,
    // Exact submitted daily breakdown when available; otherwise the derived
    // even split of the stored week totals.
    hours_per_day: deserializeDailyHours(row.daily_hours_json, Number(row.h1), Number(row.h2)),
    h1: Number(row.h1),
    h2: Number(row.h2),
    categories: Object.fromEntries(HOUR_CATEGORIES.map((k) => [k, Number(row[k] ?? 0)])),
    miscDescription: row.misc_description,
    reflection: row.reflection,
    meetingsAndReadings: row.meetings_and_readings,
    courseFeedback: row.course_feedback,
    dueDate: row.due_date,
    status: row.status,
    submittedAt: row.submitted_at,
    // Overdue is ALWAYS computed here — it is never a status ENUM value.
    isOverdue: Boolean(row.is_overdue),
    isApproved: row.status === 'approved',
    approvedHours: row.status === 'approved' ? reportTotal : 0,
    reportTotal,
    categoryTotal,
    isBalanced: Math.abs(categoryTotal - reportTotal) <= 0.001,
    expectedCumulative: rule.cumulativeTargets[row.report_number],
    deviationWarning:
      Math.abs(reportTotal - rule.biweeklyTarget) > 5,
  };
}

// Fetch the internship (joined to students for the section — the section is
// never taken from client input) for the authenticated student.
async function findStudentInternship(userId, internshipId = null) {
  const [rows] = await pool.query(
    `SELECT i.*, s.section, s.student_id
       FROM internships i
       JOIN students s ON s.student_id = i.student_id
      WHERE s.user_id = ?
        ${internshipId ? 'AND i.internship_id = ?' : ''}
      ORDER BY CASE i.status WHEN 'active' THEN 0 ELSE 1 END, i.created_at DESC
      LIMIT 1`,
    internshipId ? [userId, internshipId] : [userId]
  );
  return rows[0] ?? null;
}

async function approvedHoursFor(internshipId, excludeReportId = null) {
  const [rows] = await pool.query(
    `SELECT COALESCE(SUM(h1 + h2), 0) AS approved_hours
       FROM biweekly_reports
      WHERE internship_id = ? AND status = 'approved'
        ${excludeReportId ? 'AND report_id <> ?' : ''}`,
    excludeReportId ? [internshipId, excludeReportId] : [internshipId]
  );
  return Number(rows[0]?.approved_hours ?? 0);
}

// GET /api/reports/me
export async function myReports(req, res) {
  try {
    const student = await resolveStudent(req.user.id);
    if (!student) return res.status(404).json({ error: 'Student profile not found.' });

    const internship = await findStudentInternship(req.user.id);
    if (!internship) {
      return res.status(404).json({ error: 'No internship found for this student.' });
    }

    const rule = TRACK_RULES[internship.section];
    const [reportRows] = await pool.query(
      `SELECT ${REPORT_COLUMNS} FROM biweekly_reports r
        WHERE r.internship_id = ? ORDER BY r.report_number ASC`,
      [internship.internship_id]
    );

    const reports = reportRows.map((row) => decorateReport(row, rule));
    const approvedHours = reports.reduce((sum, r) => sum + r.approvedHours, 0);
    const totalTarget = rule.totalTarget;
    const progressPercent =
      totalTarget > 0 ? Math.round((approvedHours / totalTarget) * 10000) / 100 : 0;

    return res.json({
      internship: {
        id: internship.internship_id,
        section: internship.section,
        startDate: internship.start_date,
        endDate: internship.end_date,
        status: internship.status,
        companyName: internship.company_name,
      },
      trackRule: {
        dailyHours: rule.dailyHours,
        weeklyTarget: rule.weeklyTarget,
        biweeklyTarget: rule.biweeklyTarget,
        cumulativeTargets: rule.cumulativeTargets,
      },
      approvedHours,
      totalTarget,
      progressPercent,
      reports,
    });
  } catch (err) {
    console.error('myReports error:', err);
    return res.status(500).json({ error: 'Failed to load reports.' });
  }
}

function parseCategories(body) {
  const categories = {};
  for (const key of HOUR_CATEGORIES) {
    const value = Number(body[key]);
    if (!Number.isFinite(value) || value < 0) return null;
    categories[key] = value;
  }
  return categories;
}

function parseHoursPerDay(body) {
  const raw = body.hours_per_day;
  if (!Array.isArray(raw) || raw.length !== 10) return null;
  const parsed = raw.map(Number);
  if (parsed.some((v) => !Number.isFinite(v) || v < 0)) return null;
  return parsed;
}

// POST /api/reports
export async function submitReport(req, res) {
  if (firstValidationError(req, res)) return;

  const body = req.body ?? {};
  const internshipId = Number(body.internship_id);
  const reportNumber = Number(body.report_number);

  const categories = parseCategories(body);
  const hoursPerDay = parseHoursPerDay(body);

  if (!categories) {
    return badRequest(res, 'Each of the 7 hour categories is required and must be a non-negative number.');
  }
  if (!hoursPerDay) {
    return badRequest(
      res,
      'hours_per_day must contain exactly 10 non-negative numbers (2 weeks x 5 days).'
    );
  }
  // due_date is server-assigned from the slot; client input is ignored.
  for (const narrative of ['reflection', 'meetings_and_readings', 'course_feedback']) {
    if (body[narrative] === undefined || body[narrative] === null || String(body[narrative]).trim() === '') {
      return badRequest(res, `${narrative} is required.`);
    }
  }

  try {
    // Ownership + section straight from the DB.
    const internship = await findStudentInternship(req.user.id, internshipId);
    if (!internship) return res.status(404).json({ error: 'Internship not found.' });

    // Cap check: count rows that have actually been submitted (not_submitted
    // slots created by createInitialReportSlots do NOT count toward the cap).
    const [capRows] = await pool.query(
      `SELECT COUNT(*) AS submitted_total
         FROM biweekly_reports
        WHERE internship_id = ? AND status <> 'not_submitted'`,
      [internshipId]
    );
    if (Number(capRows[0].submitted_total) >= 4) {
      return badRequest(res, 'Maximum of 4 reports already submitted.');
    }

    // Look up the existing slot for this report_number.
    const [slotRows] = await pool.query(
      'SELECT * FROM biweekly_reports WHERE internship_id = ? AND report_number = ? LIMIT 1',
      [internshipId, reportNumber]
    );
    const existingSlot = slotRows[0] ?? null;

    // If a slot already exists and is NOT not_submitted, it has already been
    // submitted (pending/approved/rejected). Reject with 409.
    if (existingSlot && existingSlot.status !== 'not_submitted') {
      return res.status(409).json({
        error: 'This report number has already been submitted for this internship.',
      });
    }

    // Server-assigned due_date: use the slot's due_date if a slot exists,
    // otherwise compute from the internship start_date (backfill path).
    let serverDueDate;
    if (existingSlot) {
      serverDueDate = typeof existingSlot.due_date === 'string'
        ? existingSlot.due_date
        : new Date(existingSlot.due_date).toISOString().slice(0, 10);
    } else {
      const dueDates = computeReportDueDates(
        typeof internship.start_date === 'string'
          ? internship.start_date
          : new Date(internship.start_date).toISOString().slice(0, 10)
      );
      serverDueDate = dueDates[reportNumber - 1];
    }

    const approvedPreviousHours = await approvedHoursFor(internshipId);

    let calculation;
    try {
      calculation = calculateReportHours({
        section: internship.section,
        reportNumber,
        hoursPerDay,
        approvedPreviousHours,
        categories,
      });
    } catch (err) {
      return badRequest(res, err.message);
    }

    if (!calculation.isBalanced) {
      return res.status(400).json({
        error: `The 7 category hours (${calculation.categoryTotal}) must equal h1 + h2 (${calculation.reportTotal}).`,
        details: {
          categoryTotal: calculation.categoryTotal,
          hoursTotal: calculation.reportTotal,
          h1: calculation.h1,
          h2: calculation.h2,
        },
      });
    }

    const sharedValues = [
      body.week1_activities ?? null,
      body.week2_activities ?? null,
      serializeDailyHours(hoursPerDay),
      calculation.h1,
      calculation.h2,
      ...HOUR_CATEGORIES.map((k) => categories[k]),
      body.misc_description ?? null,
      body.reflection,
      body.meetings_and_readings,
      body.course_feedback,
      serverDueDate,
    ];

    let reportId;
    if (existingSlot) {
      // UPDATE the not_submitted slot in place (FR-15 — slot already created).
      await pool.query(
        `UPDATE biweekly_reports SET
           week1_activities = ?, week2_activities = ?, daily_hours_json = ?,
           h1 = ?, h2 = ?,
           observing_hrs = ?, planning_hrs = ?, assisting_hrs = ?, heading_hrs = ?,
           admin_hrs = ?, meeting_hrs = ?, misc_hrs = ?,
           misc_description = ?, reflection = ?, meetings_and_readings = ?,
           course_feedback = ?, due_date = ?,
           status = 'pending', submitted_at = NOW()
         WHERE report_id = ?`,
        [...sharedValues, existingSlot.report_id]
      );
      reportId = existingSlot.report_id;
    } else {
      // INSERT for internships created before the slot-creation change.
      const [result] = await pool.query(
        `INSERT INTO biweekly_reports
           (internship_id, report_number, week1_activities, week2_activities,
            daily_hours_json, h1, h2, observing_hrs, planning_hrs, assisting_hrs, heading_hrs,
            admin_hrs, meeting_hrs, misc_hrs, misc_description, reflection,
            meetings_and_readings, course_feedback, due_date, status, submitted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', NOW())`,
        [internshipId, reportNumber, ...sharedValues]
      );
      reportId = result.insertId;
    }

    const [rows] = await pool.query('SELECT * FROM biweekly_reports WHERE report_id = ?', [reportId]);
    return res.status(201).json({
      message: 'Report submitted and pending review.',
      report: rows[0],
      calculation,
    });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res
        .status(409)
        .json({ error: 'This report number has already been submitted for this internship.' });
    }
    console.error('submitReport error:', err);
    return res.status(500).json({ error: 'Failed to submit report.' });
  }
}

// PUT /api/reports/:reportId — resubmit a rejected report (UC-05).
export async function resubmitReport(req, res) {
  const reportId = Number(req.params.reportId);
  if (!Number.isInteger(reportId) || reportId <= 0) {
    return badRequest(res, 'A valid reportId is required.');
  }

  const body = req.body ?? {};

  try {
    const [rows] = await pool.query(
      `SELECT r.*, s.section, s.user_id AS student_user_id
         FROM biweekly_reports r
         JOIN internships i ON i.internship_id = r.internship_id
         JOIN students s ON s.student_id = i.student_id
        WHERE r.report_id = ? LIMIT 1`,
      [reportId]
    );
    const report = rows[0];
    if (!report || report.student_user_id !== req.user.id) {
      return res.status(404).json({ error: 'Report not found.' });
    }
    if (report.status !== 'rejected') {
      return badRequest(res, 'Only rejected reports can be resubmitted.');
    }

    const categories = parseCategories(body);
    const hoursPerDay = parseHoursPerDay(body);
    if (!categories) {
      return badRequest(res, 'Each of the 7 hour categories is required and must be a non-negative number.');
    }
    if (!hoursPerDay) {
      return badRequest(
        res,
        'hours_per_day must contain exactly 10 non-negative numbers (2 weeks x 5 days).'
      );
    }
    const dueDate = typeof report.due_date === 'string'
      ? report.due_date
      : new Date(report.due_date).toISOString().slice(0, 10);

    const approvedPreviousHours = await approvedHoursFor(
      report.internship_id,
      report.report_id
    );

    let calculation;
    try {
      calculation = calculateReportHours({
        section: report.section,
        reportNumber: report.report_number,
        hoursPerDay,
        approvedPreviousHours,
        categories,
      });
    } catch (err) {
      return badRequest(res, err.message);
    }

    if (!calculation.isBalanced) {
      return res.status(400).json({
        error: `The 7 category hours (${calculation.categoryTotal}) must equal h1 + h2 (${calculation.reportTotal}).`,
        details: {
          categoryTotal: calculation.categoryTotal,
          hoursTotal: calculation.reportTotal,
          h1: calculation.h1,
          h2: calculation.h2,
        },
      });
    }

    await pool.query(
      `UPDATE biweekly_reports SET
         week1_activities = ?, week2_activities = ?, daily_hours_json = ?,
         h1 = ?, h2 = ?,
         observing_hrs = ?, planning_hrs = ?, assisting_hrs = ?, heading_hrs = ?,
         admin_hrs = ?, meeting_hrs = ?, misc_hrs = ?, misc_description = ?,
         reflection = ?, meetings_and_readings = ?, course_feedback = ?,
         due_date = ?, status = 'pending', submitted_at = NOW()
       WHERE report_id = ?`,
      [
        body.week1_activities ?? report.week1_activities,
        body.week2_activities ?? report.week2_activities,
        serializeDailyHours(hoursPerDay),
        calculation.h1,
        calculation.h2,
        ...HOUR_CATEGORIES.map((k) => categories[k]),
        body.misc_description ?? report.misc_description,
        body.reflection ?? report.reflection,
        body.meetings_and_readings ?? report.meetings_and_readings,
        body.course_feedback ?? report.course_feedback,
        dueDate,
        reportId,
      ]
    );

    const [updated] = await pool.query('SELECT * FROM biweekly_reports WHERE report_id = ?', [
      reportId,
    ]);
    return res.json({
      message: 'Report resubmitted and pending review.',
      report: updated[0],
      calculation,
    });
  } catch (err) {
    console.error('resubmitReport error:', err);
    return res.status(500).json({ error: 'Failed to resubmit report.' });
  }
}

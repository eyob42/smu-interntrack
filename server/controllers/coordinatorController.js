import bcrypt from 'bcrypt';
import { validationResult } from 'express-validator';
import pool from '../db/pool.js';
import { DEPARTMENTS, badRequest, isValidDateString } from '../lib/dbHelpers.js';

const SALT_ROUNDS = 10;
const COMPANY_COLUMNS = `c.company_id, c.company_name, c.description, c.contact_person,
  c.contact_phone, c.address, c.status, c.created_at, u.full_name, u.email, u.phone`;

function firstValidationError(req, res) {
  const errors = validationResult(req).array().map((e) => e.msg);
  if (errors.length > 0) {
    res.status(400).json({ error: errors[0], errors });
    return true;
  }
  return false;
}

// GET /api/coordinator/companies?status=pending
export async function listCompanies(req, res) {
  try {
    const status = req.query.status;
    if (status !== undefined && !['pending', 'approved', 'rejected'].includes(status)) {
      return badRequest(res, 'status must be pending, approved or rejected.');
    }
    const [rows] = status
      ? await pool.query(
          `SELECT ${COMPANY_COLUMNS} FROM companies c
             JOIN users u ON u.user_id = c.user_id
            WHERE c.status = ? ORDER BY c.created_at DESC`,
          [status]
        )
      : await pool.query(
          `SELECT ${COMPANY_COLUMNS} FROM companies c
             JOIN users u ON u.user_id = c.user_id ORDER BY c.created_at DESC`
        );
    return res.json({ companies: rows });
  } catch (err) {
    console.error('listCompanies error:', err);
    return res.status(500).json({ error: 'Failed to list companies.' });
  }
}

// PATCH /api/coordinator/companies/:companyId/decision  { decision: 'approved' | 'rejected' }
export async function decideCompany(req, res) {
  const companyId = Number(req.params.companyId);
  const decision = req.body?.decision;

  if (!Number.isInteger(companyId) || companyId <= 0) {
    return badRequest(res, 'A valid companyId is required.');
  }
  if (decision !== 'approved' && decision !== 'rejected') {
    return badRequest(res, 'decision must be approved or rejected.');
  }

  try {
    const [result] = await pool.query(
      'UPDATE companies SET status = ? WHERE company_id = ?',
      [decision, companyId]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Company not found.' });
    }
    const [rows] = await pool.query(
      `SELECT ${COMPANY_COLUMNS} FROM companies c
         JOIN users u ON u.user_id = c.user_id WHERE c.company_id = ?`,
      [companyId]
    );
    return res.json({ company: rows[0] });
  } catch (err) {
    console.error('decideCompany error:', err);
    return res.status(500).json({ error: 'Failed to update company status.' });
  }
}

// POST /api/coordinator/users — register a student or supervisor on their behalf.
export async function createUser(req, res) {
  if (firstValidationError(req, res)) return;

  const body = req.body ?? {};
  const fullName = String(body.fullName ?? '').trim();
  const email = String(body.email ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');
  const accountType = body.accountType === 'supervisor' ? 'supervisor' : 'student';

  if (!fullName) return badRequest(res, 'Full name is required.');
  if (password.length < 6) return badRequest(res, 'Password must be at least 6 characters.');

  let studentProfile = null;
  let supervisorProfile = null;

  if (accountType === 'student') {
    const universityId = String(body.universityId ?? '').trim();
    const department = String(body.department ?? '').trim();
    const section = body.section === 'extension' ? 'extension' : 'regular';
    const year = body.year === undefined || body.year === null || body.year === '' ? null : Number(body.year);

    if (!universityId) return badRequest(res, 'University ID is required.');
    if (!DEPARTMENTS.includes(department)) return badRequest(res, 'A valid department is required.');
    if (year !== null && (!Number.isInteger(year) || year < 1 || year > 6)) {
      return badRequest(res, 'Year must be between 1 and 6.');
    }
    studentProfile = { universityId, department, section, year };
  } else {
    const position = String(body.position ?? '').trim();
    const department = body.department ? String(body.department).trim() : null;
    let companyId = body.companyId ? Number(body.companyId) : null;
    let companyName = body.companyName ? String(body.companyName).trim() : '';

    if (companyId !== null && (!Number.isInteger(companyId) || companyId <= 0)) {
      return badRequest(res, 'A valid companyId is required.');
    }
    if (!position) return badRequest(res, 'Position is required.');
    if (department !== null && !DEPARTMENTS.includes(department)) {
      return badRequest(res, 'A valid department is required.');
    }
    if (companyId === null && !companyName) {
      return badRequest(res, 'Provide companyId or companyName for the supervisor.');
    }
    supervisorProfile = { position, department, companyId, companyName };
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [emailRows] = await conn.query('SELECT user_id FROM users WHERE email = ? LIMIT 1', [
      email,
    ]);
    if (emailRows.length > 0) {
      await conn.rollback();
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    if (accountType === 'student') {
      const [idRows] = await conn.query(
        'SELECT student_id FROM students WHERE university_id = ? LIMIT 1',
        [studentProfile.universityId]
      );
      if (idRows.length > 0) {
        await conn.rollback();
        return res.status(409).json({ error: 'This university ID is already registered.' });
      }
    } else if (supervisorProfile.companyId !== null) {
      const [companyRows] = await conn.query(
        'SELECT company_id, company_name FROM companies WHERE company_id = ? LIMIT 1',
        [supervisorProfile.companyId]
      );
      if (companyRows.length === 0) {
        await conn.rollback();
        return res.status(404).json({ error: 'Company not found.' });
      }
      supervisorProfile.companyId = companyRows[0].company_id;
      supervisorProfile.companyName = companyRows[0].company_name;
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    const [userResult] = await conn.query(
      'INSERT INTO users (role, full_name, email, password_hash, phone) VALUES (?, ?, ?, ?, ?)',
      [accountType, fullName, email, passwordHash, body.phone ? String(body.phone).trim() : null]
    );
    const userId = userResult.insertId;

    if (accountType === 'student') {
      await conn.query(
        'INSERT INTO students (user_id, university_id, department, section, year_of_study) VALUES (?, ?, ?, ?, ?)',
        [
          userId,
          studentProfile.universityId,
          studentProfile.department,
          studentProfile.section,
          studentProfile.year,
        ]
      );
    } else {
      await conn.query(
        'INSERT INTO supervisors (user_id, department, company_id, workplace, position) VALUES (?, ?, ?, ?, ?)',
        [
          userId,
          supervisorProfile.department,
          supervisorProfile.companyId,
          supervisorProfile.companyName || null,
          supervisorProfile.position,
        ]
      );
    }

    await conn.commit();
    return res.status(201).json({
      message: `${accountType === 'student' ? 'Student' : 'Supervisor'} created successfully.`,
      user: { id: userId, role: accountType, fullName, email },
    });
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_DUP_ENTRY') {
      const field = err.message.includes('university_id') ? 'university ID' : 'email';
      return res.status(409).json({ error: `An account with this ${field} already exists.` });
    }
    console.error('createUser error:', err);
    return res.status(500).json({ error: 'Failed to create user.' });
  } finally {
    conn.release();
  }
}

// POST /api/coordinator/internships — UC-12 self-found internship.
export async function createSelfFoundInternship(req, res) {
  const body = req.body ?? {};
  const studentId = body.studentId ? Number(body.studentId) : null;
  const supervisorId = body.supervisorId ? Number(body.supervisorId) : null;
  const companyName = String(body.companyName ?? '').trim();
  const startDate = body.startDate;
  const endDate = body.endDate;

  if (!Number.isInteger(studentId) || studentId <= 0) {
    return badRequest(res, 'A valid studentId is required.');
  }
  if (!Number.isInteger(supervisorId) || supervisorId <= 0) {
    return badRequest(res, 'A valid supervisorId is required.');
  }
  if (!companyName) return badRequest(res, 'companyName is required.');
  if (!isValidDateString(startDate) || !isValidDateString(endDate)) {
    return badRequest(res, 'startDate and endDate must be valid dates (YYYY-MM-DD).');
  }
  if (String(startDate) >= String(endDate)) {
    return badRequest(res, 'Start date must be before end date.');
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [studentRows] = await conn.query(
      `SELECT s.student_id, u.full_name FROM students s
         JOIN users u ON u.user_id = s.user_id WHERE s.student_id = ? LIMIT 1`,
      [studentId]
    );
    if (studentRows.length === 0) {
      await conn.rollback();
      return res.status(404).json({ error: 'Student not found.' });
    }

    const [supervisorRows] = await conn.query(
      'SELECT supervisor_id FROM supervisors WHERE supervisor_id = ? LIMIT 1',
      [supervisorId]
    );
    if (supervisorRows.length === 0) {
      await conn.rollback();
      return res.status(404).json({ error: 'Supervisor not found.' });
    }

    const [result] = await conn.query(
      `INSERT INTO internships
         (application_id, student_id, company_id, company_name, supervisor_id, start_date, end_date, status)
       VALUES (NULL, ?, NULL, ?, ?, ?, ?, 'active')`,
      [studentId, companyName, supervisorId, startDate, endDate]
    );

    await conn.commit();

    const [rows] = await conn.query('SELECT * FROM internships WHERE internship_id = ?', [
      result.insertId,
    ]);
    return res.status(201).json({
      message: 'Self-found internship created.',
      internship: rows[0],
    });
  } catch (err) {
    await conn.rollback();
    console.error('createSelfFoundInternship error:', err);
    return res.status(500).json({ error: 'Failed to create internship.' });
  } finally {
    conn.release();
  }
}

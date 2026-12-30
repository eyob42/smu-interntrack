import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { validationResult } from 'express-validator';
import pool from '../db/pool.js';

const SALT_ROUNDS = 10;
const TOKEN_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24h
const COOKIE_NAME = 'smu_token';

const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  maxAge: TOKEN_MAX_AGE_MS,
};

function issueTokenCookie(res, user) {
  const token = jwt.sign({ sub: user.user_id, role: user.role }, process.env.JWT_SECRET, {
    expiresIn: '24h',
  });
  res.cookie(COOKIE_NAME, token, cookieOptions);
  return token;
}

// POST /api/auth/register
// The client-provided role field is ALWAYS ignored; only accountType decides
// whether a student or company account is created. Companies always start pending.
export async function register(req, res) {
  const validatorErrors = validationResult(req);
  const errors = validatorErrors.array().map((e) => e.msg);
  const body = req.body ?? {};

  const fullName = String(body.fullName ?? '').trim();
  const email = String(body.email ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');
  const accountType = body.accountType === 'company' ? 'company' : 'student';

  if (!fullName) errors.push('Full name is required.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('A valid email is required.');
  if (password.length < 6) errors.push('Password must be at least 6 characters.');

  let studentProfile = null;
  let companyProfile = null;

  if (accountType === 'student') {
    const universityId = String(body.universityId ?? '').trim();
    const department = String(body.department ?? '').trim();
    const departments = [
      'Accounting',
      'Marketing Management',
      'Management',
      'Informatics',
      'THM',
      'Economics',
    ];
    if (!universityId) errors.push('University ID is required.');
    if (!departments.includes(department)) errors.push('A valid department is required.');
    const section = body.section === 'extension' ? 'extension' : 'regular';
    if (body.section !== undefined && body.section !== null && !['regular', 'extension'].includes(String(body.section))) {
      errors.push('section must be regular or extension.');
    }
    const year =
      body.yearOfStudy === undefined || body.yearOfStudy === null || body.yearOfStudy === ''
        ? null
        : Number(body.yearOfStudy);
    if (year !== null && (!Number.isInteger(year) || year < 1 || year > 6)) {
      errors.push('Year of study must be between 1 and 6.');
    }
    studentProfile = { universityId, department, section, year };
  } else {
    const companyName = String(body.companyName ?? '').trim();
    if (!companyName) errors.push('Company name is required.');
    companyProfile = {
      companyName,
      contactPerson: body.contactPerson ? String(body.contactPerson).trim() : null,
      contactPhone: body.contactPhone ? String(body.contactPhone).trim() : null,
      address: body.address ? String(body.address).trim() : null,
      description: body.description ? String(body.description).trim() : null,
    };
  }

  if (errors.length > 0) {
    const unique = [...new Set(errors)];
    return res.status(400).json({ error: unique[0], errors: unique });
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
        `INSERT INTO companies
           (user_id, company_name, description, contact_person, contact_phone, address, status)
         VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
        [
          userId,
          companyProfile.companyName,
          companyProfile.description,
          companyProfile.contactPerson,
          companyProfile.contactPhone,
          companyProfile.address,
        ]
      );
    }

    await conn.commit();

    const [rows] = await conn.query(
      'SELECT user_id, role, full_name, email, phone FROM users WHERE user_id = ?',
      [userId]
    );
    const user = rows[0];

    issueTokenCookie(res, user);
    return res.status(201).json({
      message:
        accountType === 'company'
          ? 'Registration successful. Your company account is pending coordinator approval.'
          : 'Registration successful.',
      user: { id: user.user_id, role: user.role, fullName: user.full_name, email: user.email },
    });
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_DUP_ENTRY') {
      const field = err.message.includes('university_id') ? 'university ID' : 'email';
      return res
        .status(409)
        .json({ error: `An account with this ${field} already exists.` });
    }
    console.error('register error:', err);
    return res.status(500).json({ error: 'Registration failed. Please try again.' });
  } finally {
    conn.release();
  }
}

// POST /api/auth/login
export async function login(req, res) {
  const validatorErrors = validationResult(req).array().map((e) => e.msg);
  if (validatorErrors.length > 0) {
    return res.status(400).json({ error: validatorErrors[0], errors: validatorErrors });
  }

  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  try {
    const [rows] = await pool.query(
      'SELECT user_id, role, full_name, email, phone, password_hash FROM users WHERE email = ? LIMIT 1',
      [email]
    );
    const user = rows[0];
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    issueTokenCookie(res, user);
    return res.json({
      message: 'Login successful.',
      user: { id: user.user_id, role: user.role, fullName: user.full_name, email: user.email },
    });
  } catch (err) {
    console.error('login error:', err);
    return res.status(500).json({ error: 'Login failed. Please try again.' });
  }
}

// POST /api/auth/logout
export async function logout(req, res) {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  });
  return res.json({ message: 'Logged out successfully.' });
}

// GET /api/auth/me (protected by jwtAuth)
export async function me(req, res) {
  try {
    const [rows] = await pool.query(
      'SELECT user_id, role, full_name, email, phone, created_at FROM users WHERE user_id = ?',
      [req.user.id]
    );
    const user = rows[0];
    if (!user) {
      return res.status(401).json({ error: 'Authentication required. Please log in.' });
    }

    const payload = {
      id: user.user_id,
      role: user.role,
      fullName: user.full_name,
      email: user.email,
      phone: user.phone,
      createdAt: user.created_at,
    };

    if (user.role === 'student') {
      const [profile] = await pool.query(
        'SELECT university_id, department, section, year_of_study FROM students WHERE user_id = ?',
        [user.user_id]
      );
      if (profile[0]) {
        payload.student = {
          universityId: profile[0].university_id,
          department: profile[0].department,
          section: profile[0].section,
          yearOfStudy: profile[0].year_of_study,
        };
      }
    } else if (user.role === 'company') {
      const [profile] = await pool.query(
        `SELECT company_name, contact_person, contact_phone, address, status
           FROM companies WHERE user_id = ?`,
        [user.user_id]
      );
      if (profile[0]) {
        payload.company = {
          companyName: profile[0].company_name,
          contactPerson: profile[0].contact_person,
          contactPhone: profile[0].contact_phone,
          address: profile[0].address,
          status: profile[0].status,
        };
      }
    } else if (user.role === 'supervisor') {
      const [profile] = await pool.query(
        'SELECT department, workplace FROM supervisors WHERE user_id = ?',
        [user.user_id]
      );
      if (profile[0]) {
        payload.supervisor = {
          department: profile[0].department,
          workplace: profile[0].workplace,
        };
      }
    }

    return res.json({ user: payload });
  } catch (err) {
    console.error('me error:', err);
    return res.status(500).json({ error: 'Failed to load current user.' });
  }
}

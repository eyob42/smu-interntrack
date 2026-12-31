import bcrypt from 'bcrypt';
import pool from '../db/pool.js';
import { DEPARTMENTS, resolveCompany, badRequest } from '../lib/dbHelpers.js';

const SALT_ROUNDS = 10;

async function companyProfilePayload(userId) {
  const [rows] = await pool.query(
    `SELECT c.company_id, c.company_name, c.description, c.contact_person, c.contact_phone,
            c.address, c.status, c.created_at, u.full_name, u.email, u.phone
       FROM companies c JOIN users u ON u.user_id = c.user_id
      WHERE c.user_id = ? LIMIT 1`,
    [userId]
  );
  return rows[0] ?? null;
}

// GET /api/company/profile
export async function getProfile(req, res) {
  try {
    const company = await companyProfilePayload(req.user.id);
    if (!company) return res.status(404).json({ error: 'Company profile not found.' });
    return res.json({ company });
  } catch (err) {
    console.error('getProfile error:', err);
    return res.status(500).json({ error: 'Failed to load company profile.' });
  }
}

// PUT /api/company/profile — companies.status is never writable by the client.
export async function updateProfile(req, res) {
  const body = req.body ?? {};

  const company = await resolveCompany(req.user.id);
  if (!company) return res.status(404).json({ error: 'Company profile not found.' });

  const updates = {};
  if (body.companyName !== undefined) {
    const name = String(body.companyName).trim();
    if (!name) return badRequest(res, 'companyName cannot be empty.');
    updates.company_name = name;
  }
  if (body.description !== undefined) {
    updates.description = body.description === null ? null : String(body.description);
  }
  if (body.address !== undefined) {
    updates.address = body.address === null ? null : String(body.address).trim();
  }
  if (body.contactPerson !== undefined) {
    updates.contact_person = body.contactPerson === null ? null : String(body.contactPerson).trim();
  }
  if (body.contactPhone !== undefined) {
    updates.contact_phone = body.contactPhone === null ? null : String(body.contactPhone).trim();
  }
  if (body.status !== undefined) {
    return badRequest(res, 'Company status cannot be changed from this endpoint.');
  }

  if (Object.keys(updates).length === 0) {
    return badRequest(res, 'At least one profile field is required.');
  }

  try {
    const keys = Object.keys(updates);
    const values = keys.map((k) => updates[k]);
    await pool.query(
      `UPDATE companies SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE company_id = ?`,
      [...values, company.company_id]
    );
    const updated = await companyProfilePayload(req.user.id);
    return res.json({ company: updated });
  } catch (err) {
    console.error('updateProfile error:', err);
    return res.status(500).json({ error: 'Failed to update company profile.' });
  }
}

// GET /api/company/postings — this company's postings, newest first.
export async function listMyPostings(req, res) {
  try {
    const company = await resolveCompany(req.user.id);
    if (!company) return res.status(404).json({ error: 'Company profile not found.' });

    const [rows] = await pool.query(
      `SELECT * FROM internship_postings WHERE company_id = ?
        ORDER BY created_at DESC, posting_id DESC`,
      [company.company_id]
    );
    return res.json({
      postings: rows.map((row) => ({
        id: row.posting_id,
        companyId: row.company_id,
        title: row.title,
        description: row.description,
        location: row.location,
        department: row.department,
        positions: row.positions,
        deadline: row.deadline,
        isOpen: Boolean(row.is_open),
        createdAt: row.created_at,
      })),
    });
  } catch (err) {
    console.error('listMyPostings error:', err);
    return res.status(500).json({ error: 'Failed to list postings.' });
  }
}

// GET /api/company/supervisors — supervisors linked to this company.
// password_hash is never selected.
export async function listMySupervisors(req, res) {
  try {
    const company = await resolveCompany(req.user.id);
    if (!company) return res.status(404).json({ error: 'Company profile not found.' });

    const [rows] = await pool.query(
      `SELECT s.supervisor_id, s.department, s.position, s.workplace,
              u.full_name, u.email
         FROM supervisors s
         JOIN users u ON u.user_id = s.user_id
        WHERE s.company_id = ?
        ORDER BY u.full_name ASC`,
      [company.company_id]
    );
    return res.json({
      supervisors: rows.map((row) => ({
        id: row.supervisor_id,
        fullName: row.full_name,
        email: row.email,
        department: row.department,
        position: row.position,
        workplace: row.workplace,
      })),
    });
  } catch (err) {
    console.error('listMySupervisors error:', err);
    return res.status(500).json({ error: 'Failed to list supervisors.' });
  }
}

// POST /api/company/supervisors — supervisor tied to this company.
export async function createSupervisor(req, res) {
  const body = req.body ?? {};
  const fullName = String(body.fullName ?? '').trim();
  const email = String(body.email ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');
  const position = String(body.position ?? '').trim();
  const department = body.department ? String(body.department).trim() : null;

  if (!fullName) return badRequest(res, 'Full name is required.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return badRequest(res, 'A valid email is required.');
  if (password.length < 6) return badRequest(res, 'Password must be at least 6 characters.');
  if (!position) return badRequest(res, 'Position is required.');
  if (department !== null && !DEPARTMENTS.includes(department)) {
    return badRequest(res, 'A valid department is required.');
  }

  const company = await resolveCompany(req.user.id);
  if (!company) return res.status(404).json({ error: 'Company profile not found.' });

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

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    const [userResult] = await conn.query(
      'INSERT INTO users (role, full_name, email, password_hash, phone) VALUES (?, ?, ?, ?, ?)',
      ['supervisor', fullName, email, passwordHash, body.phone ? String(body.phone).trim() : null]
    );

    const [supResult] = await conn.query(
      'INSERT INTO supervisors (user_id, department, company_id, workplace, position) VALUES (?, ?, ?, ?, ?)',
      [userResult.insertId, department, company.company_id, company.company_name, position]
    );

    await conn.commit();
    return res.status(201).json({
      message: 'Supervisor created successfully.',
      // Return both user_id and supervisor_id so the company portal can pass the
      // correct supervisor_id to PATCH /api/applications/:id/decision.
      user: { id: userResult.insertId, supervisorId: supResult.insertId, role: 'supervisor', fullName, email },
    });
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }
    console.error('createSupervisor error:', err);
    return res.status(500).json({ error: 'Failed to create supervisor.' });
  } finally {
    conn.release();
  }
}

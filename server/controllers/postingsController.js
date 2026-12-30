import pool from '../db/pool.js';
import { DEPARTMENTS, escapeLike, resolveCompany, resolveStudent, badRequest, isValidDateString } from '../lib/dbHelpers.js';

function mapPosting(row) {
  return {
    id: row.posting_id,
    companyId: row.company_id,
    companyName: row.company_name,
    title: row.title,
    description: row.description,
    location: row.location,
    department: row.department,
    positions: row.positions,
    deadline: row.deadline,
    isOpen: row.is_open === null || row.is_open === undefined ? undefined : Boolean(row.is_open),
    createdAt: row.created_at,
  };
}

function normalizeOptionalString(value) {
  return value === undefined ? undefined : value === null ? null : String(value);
}

// POST /api/postings — company-only; requires companies.status = 'approved'.
export async function createPosting(req, res) {
  const body = req.body ?? {};
  const title = String(body.title ?? '').trim();
  const positions = body.positions === undefined || body.positions === null || body.positions === ''
    ? 1
    : Number(body.positions);
  const deadline = body.deadline;
  const department = body.department ? String(body.department).trim() : null;

  if (!title) return badRequest(res, 'Title is required.');
  if (!Number.isInteger(positions) || positions < 1) {
    return badRequest(res, 'positions must be an integer of at least 1.');
  }
  if (!isValidDateString(deadline)) {
    return badRequest(res, 'A valid deadline (YYYY-MM-DD) is required.');
  }
  if (department !== null && !DEPARTMENTS.includes(department)) {
    return badRequest(res, 'A valid department is required.');
  }

  try {
    const company = await resolveCompany(req.user.id);
    if (!company) return res.status(404).json({ error: 'Company profile not found.' });
    if (company.status !== 'approved') {
      return res.status(403).json({ error: 'Company not approved.' });
    }

    const [result] = await pool.query(
      `INSERT INTO internship_postings
         (company_id, title, description, location, department, positions, deadline, is_open)
       VALUES (?, ?, ?, ?, ?, ?, ?, TRUE)`,
      [
        company.company_id,
        title,
        normalizeOptionalString(body.description) ?? null,
        normalizeOptionalString(body.location) ?? null,
        department,
        positions,
        deadline,
      ]
    );

    const [rows] = await pool.query(
      `SELECT p.*, c.company_name FROM internship_postings p
         JOIN companies c ON c.company_id = p.company_id
        WHERE p.posting_id = ?`,
      [result.insertId]
    );
    return res.status(201).json({ posting: mapPosting(rows[0]) });
  } catch (err) {
    console.error('createPosting error:', err);
    return res.status(500).json({ error: 'Failed to create posting.' });
  }
}

// GET /api/postings — student-only; open and not expired, optional ?q= search.
export async function listOpenPostings(req, res) {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const base = `SELECT p.*, c.company_name FROM internship_postings p
         JOIN companies c ON c.company_id = p.company_id
        WHERE p.is_open = TRUE AND p.deadline >= CURDATE()`;
    const [rows] = q
      ? await pool.query(
          `${base} AND (p.title LIKE ? ESCAPE '\\\\' OR p.description LIKE ? ESCAPE '\\\\'
             OR c.company_name LIKE ? ESCAPE '\\\\') ORDER BY p.deadline ASC`,
          [`%${escapeLike(q)}%`, `%${escapeLike(q)}%`, `%${escapeLike(q)}%`]
        )
      : await pool.query(`${base} ORDER BY p.deadline ASC`);
    return res.json({ postings: rows.map(mapPosting) });
  } catch (err) {
    console.error('listOpenPostings error:', err);
    return res.status(500).json({ error: 'Failed to list postings.' });
  }
}

// PATCH /api/postings/:postingId — company-only, ownership enforced.
export async function updatePosting(req, res) {
  const postingId = Number(req.params.postingId);
  if (!Number.isInteger(postingId) || postingId <= 0) {
    return badRequest(res, 'A valid postingId is required.');
  }

  try {
    const company = await resolveCompany(req.user.id);
    if (!company) return res.status(404).json({ error: 'Company profile not found.' });

    const [rows] = await pool.query(
      'SELECT * FROM internship_postings WHERE posting_id = ? LIMIT 1',
      [postingId]
    );
    const posting = rows[0];
    if (!posting) return res.status(404).json({ error: 'Posting not found.' });
    if (posting.company_id !== company.company_id) {
      return res.status(403).json({ error: 'Access denied. Insufficient permissions.' });
    }

    const updates = {};
    const body = req.body ?? {};
    if (body.title !== undefined) {
      const title = String(body.title).trim();
      if (!title) return badRequest(res, 'Title cannot be empty.');
      updates.title = title;
    }
    if (body.description !== undefined) {
      updates.description = normalizeOptionalString(body.description);
    }
    if (body.location !== undefined) {
      updates.location = normalizeOptionalString(body.location);
    }
    if (body.department !== undefined) {
      if (body.department === null) {
        updates.department = null;
      } else {
        const department = String(body.department).trim();
        if (!DEPARTMENTS.includes(department)) {
          return badRequest(res, 'A valid department is required.');
        }
        updates.department = department;
      }
    }
    if (body.positions !== undefined) {
      const positions = Number(body.positions);
      if (!Number.isInteger(positions) || positions < 1) {
        return badRequest(res, 'positions must be an integer of at least 1.');
      }
      updates.positions = positions;
    }
    if (body.deadline !== undefined) {
      if (!isValidDateString(body.deadline)) {
        return badRequest(res, 'A valid deadline (YYYY-MM-DD) is required.');
      }
      updates.deadline = body.deadline;
    }
    if (body.isOpen !== undefined) {
      updates.is_open = Boolean(body.isOpen);
    }

    if (Object.keys(updates).length === 0) {
      return badRequest(res, 'At least one updatable field is required.');
    }

    const keys = Object.keys(updates);
    await pool.query(
      `UPDATE internship_postings SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE posting_id = ?`,
      [...keys.map((k) => updates[k]), postingId]
    );

    const [updatedRows] = await pool.query(
      `SELECT p.*, c.company_name FROM internship_postings p
         JOIN companies c ON c.company_id = p.company_id
        WHERE p.posting_id = ?`,
      [postingId]
    );
    return res.json({ posting: mapPosting(updatedRows[0]) });
  } catch (err) {
    console.error('updatePosting error:', err);
    return res.status(500).json({ error: 'Failed to update posting.' });
  }
}

// PATCH /api/postings/:postingId/close — company-only, ownership enforced.
export async function closePosting(req, res) {
  const postingId = Number(req.params.postingId);
  if (!Number.isInteger(postingId) || postingId <= 0) {
    return badRequest(res, 'A valid postingId is required.');
  }

  try {
    const company = await resolveCompany(req.user.id);
    if (!company) return res.status(404).json({ error: 'Company profile not found.' });

    const [rows] = await pool.query(
      'SELECT * FROM internship_postings WHERE posting_id = ? LIMIT 1',
      [postingId]
    );
    const posting = rows[0];
    if (!posting) return res.status(404).json({ error: 'Posting not found.' });
    if (posting.company_id !== company.company_id) {
      return res.status(403).json({ error: 'Access denied. Insufficient permissions.' });
    }

    await pool.query('UPDATE internship_postings SET is_open = FALSE WHERE posting_id = ?', [
      postingId,
    ]);
    const [updatedRows] = await pool.query(
      `SELECT p.*, c.company_name FROM internship_postings p
         JOIN companies c ON c.company_id = p.company_id
        WHERE p.posting_id = ?`,
      [postingId]
    );
    return res.json({ posting: mapPosting(updatedRows[0]) });
  } catch (err) {
    console.error('closePosting error:', err);
    return res.status(500).json({ error: 'Failed to close posting.' });
  }
}

// GET /api/postings/:postingId/applications — company-only, ownership enforced.
export async function listPostingApplications(req, res) {
  const postingId = Number(req.params.postingId);
  if (!Number.isInteger(postingId) || postingId <= 0) {
    return badRequest(res, 'A valid postingId is required.');
  }

  try {
    const company = await resolveCompany(req.user.id);
    if (!company) return res.status(404).json({ error: 'Company profile not found.' });

    const [rows] = await pool.query(
      `SELECT a.application_id, a.posting_id, a.student_id, a.status, a.message,
              a.applied_at, s.university_id, s.department, s.section, s.year_of_study,
              u.full_name, u.email, u.phone
         FROM applications a
         JOIN internship_postings p ON p.posting_id = a.posting_id
         JOIN students s ON s.student_id = a.student_id
         JOIN users u ON u.user_id = s.user_id
        WHERE a.posting_id = ? AND p.company_id = ?
        ORDER BY a.applied_at DESC`,
      [postingId, company.company_id]
    );
    if (rows.length === 0) {
      // Distinguish "not yours / not found" from an owned posting with no
      // applicants by verifying ownership first.
      const [postings] = await pool.query(
        'SELECT posting_id FROM internship_postings WHERE posting_id = ? LIMIT 1',
        [postingId]
      );
      if (postings.length === 0) return res.status(404).json({ error: 'Posting not found.' });
      const [owned] = await pool.query(
        'SELECT posting_id FROM internship_postings WHERE posting_id = ? AND company_id = ? LIMIT 1',
        [postingId, company.company_id]
      );
      if (owned.length === 0) {
        return res.status(403).json({ error: 'Access denied. Insufficient permissions.' });
      }
    }
    return res.json({ applications: rows });
  } catch (err) {
    console.error('listPostingApplications error:', err);
    return res.status(500).json({ error: 'Failed to list applications.' });
  }
}

// POST /api/postings/:postingId/apply — student-only (BR-13 duplicate guard).
export async function applyToPosting(req, res) {
  const postingId = Number(req.params.postingId);
  if (!Number.isInteger(postingId) || postingId <= 0) {
    return badRequest(res, 'A valid postingId is required.');
  }
  const message =
    req.body?.message === undefined || req.body?.message === null
      ? null
      : String(req.body.message);

  try {
    const [rows] = await pool.query(
      `SELECT p.*, (p.is_open = TRUE AND p.deadline >= CURDATE()) AS open_now
         FROM internship_postings p WHERE p.posting_id = ? LIMIT 1`,
      [postingId]
    );
    const posting = rows[0];
    if (!posting) return res.status(404).json({ error: 'Posting not found.' });
    if (!posting.open_now) {
      return badRequest(res, 'This posting is closed or expired.');
    }

    const student = await resolveStudent(req.user.id);
    if (!student) return res.status(404).json({ error: 'Student profile not found.' });

    const [dup] = await pool.query(
      'SELECT application_id FROM applications WHERE posting_id = ? AND student_id = ? LIMIT 1',
      [postingId, student.student_id]
    );
    if (dup.length > 0) {
      return res
        .status(409)
        .json({ error: 'You have already applied to this posting.' });
    }

    const [result] = await pool.query(
      'INSERT INTO applications (posting_id, student_id, message) VALUES (?, ?, ?)',
      [postingId, student.student_id, message]
    );
    const [created] = await pool.query(
      'SELECT application_id, posting_id, student_id, status, applied_at FROM applications WHERE application_id = ?',
      [result.insertId]
    );
    return res.status(201).json({
      message: 'Application submitted.',
      application: created[0],
    });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'You have already applied to this posting.' });
    }
    console.error('applyToPosting error:', err);
    return res.status(500).json({ error: 'Failed to submit application.' });
  }
}

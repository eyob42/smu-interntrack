import pool from '../db/pool.js';

export const DEPARTMENTS = [
  'Accounting',
  'Marketing Management',
  'Management',
  'Informatics',
  'THM',
  'Economics',
];
export const SECTIONS = ['regular', 'extension'];

// Strict YYYY-MM-DD that is also a real calendar date.
export function isValidDateString(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return false;
  const [y, m, day] = value.split('-').map(Number);
  return d.getUTCFullYear() === y && d.getUTCMonth() + 1 === m && d.getUTCDate() === day;
}

// Escape %, _ and backslashes so LIKE patterns stay literal.
export function escapeLike(value) {
  return String(value).replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

// Resolve the profile row for the authenticated user, by role.
export async function resolveCompany(userId) {
  const [rows] = await pool.query('SELECT * FROM companies WHERE user_id = ? LIMIT 1', [userId]);
  return rows[0] ?? null;
}

export async function resolveStudent(userId) {
  const [rows] = await pool.query('SELECT * FROM students WHERE user_id = ? LIMIT 1', [userId]);
  return rows[0] ?? null;
}

export async function resolveSupervisor(userId) {
  const [rows] = await pool.query('SELECT * FROM supervisors WHERE user_id = ? LIMIT 1', [userId]);
  return rows[0] ?? null;
}

export function badRequest(res, error) {
  return res.status(400).json({ error });
}

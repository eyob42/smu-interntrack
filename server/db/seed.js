/**
 * server/db/seed.js — idempotent coordinator seed
 *
 * Creates exactly one coordinator account from environment variables.
 * Safe to run multiple times: does nothing if the email already exists.
 *
 * Required env vars (exit 1 if missing):
 *   SEED_COORDINATOR_NAME     Full display name of the coordinator account
 *   SEED_COORDINATOR_EMAIL    Email address (used to log in)
 *   SEED_COORDINATOR_PASSWORD Plain-text password (hashed with bcrypt, 10 rounds)
 *
 * Also requires the standard DB_* vars (DB_HOST, DB_USER, DB_PASS, DB_NAME).
 * Load server/.env before running:
 *
 *   node -r dotenv/config db/seed.js   (or)   npm run seed
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcrypt';
import pool from './pool.js';

const REQUIRED_SEED_VARS = [
  'SEED_COORDINATOR_NAME',
  'SEED_COORDINATOR_EMAIL',
  'SEED_COORDINATOR_PASSWORD',
];

const REQUIRED_DB_VARS = ['DB_HOST', 'DB_USER', 'DB_PASS', 'DB_NAME'];

const missingSeed = REQUIRED_SEED_VARS.filter((k) => !process.env[k]?.trim());
const missingDb = REQUIRED_DB_VARS.filter((k) => !process.env[k]?.trim());
const missing = [...missingDb, ...missingSeed];

if (missing.length > 0) {
  console.error(
    `seed.js: missing required environment variable(s): ${missing.join(', ')}\n` +
      'Set them in server/.env before running npm run seed.'
  );
  process.exit(1);
}

const name = process.env.SEED_COORDINATOR_NAME.trim();
const email = process.env.SEED_COORDINATOR_EMAIL.trim().toLowerCase();
const password = process.env.SEED_COORDINATOR_PASSWORD;

async function seed() {
  const conn = await pool.getConnection();
  try {
    const [existing] = await conn.query(
      "SELECT user_id FROM users WHERE email = ? LIMIT 1",
      [email]
    );

    if (existing.length > 0) {
      console.log(
        `seed.js: coordinator with email "${email}" already exists (user_id ${existing[0].user_id}). Nothing changed.`
      );
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const [result] = await conn.query(
      "INSERT INTO users (role, full_name, email, password_hash) VALUES ('coordinator', ?, ?, ?)",
      [name, email, passwordHash]
    );

    console.log(
      `seed.js: coordinator "${name}" <${email}> created (user_id ${result.insertId}).`
    );
  } finally {
    conn.release();
  }
}

// Allow programmatic import without auto-running.
const invokedDirectly =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  seed()
    .then(() => pool.end())
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('seed.js failed:', err.code || err.message);
      pool.end().finally(() => process.exit(1));
    });
}

export default seed;

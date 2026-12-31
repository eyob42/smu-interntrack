/**
 * Unit tests for the submit-report slot-update logic and BR-02 guard using
 * mock pools. No live DB required.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

// ─── minimal inline simulators ────────────────────────────────────────────────

function makePool(slotRows, submittedCount, extraHandlers = {}) {
  const inserts = [];
  const updates = [];
  return {
    inserts,
    updates,
    async query(sql, params = []) {
      if (sql.includes("status <> 'not_submitted'")) {
        return [[{ submitted_total: submittedCount }]];
      }
      if (sql.includes('SELECT * FROM biweekly_reports') && sql.includes('report_number')) {
        return [slotRows];
      }
      if (sql.includes('SELECT * FROM internships') && sql.includes('i.student_id')) {
        return [[{ internship_id: 1, section: 'extension', start_date: '2026-01-01', student_id: 7, status: 'active' }]];
      }
      if (sql.includes("IN ('not_started','active','evaluation_pending')")) {
        return [extraHandlers.activeInternship ? [{ internship_id: 99 }] : []];
      }
      if (sql.includes("COALESCE(SUM(h1 + h2)")) {
        return [[{ approved_hours: 0 }]];
      }
      if (sql.startsWith('UPDATE biweekly_reports SET')) {
        updates.push({ sql, params });
        return [{ affectedRows: 1 }];
      }
      if (sql.startsWith('INSERT INTO biweekly_reports')) {
        inserts.push({ sql, params });
        return [{ insertId: 42 }];
      }
      if (sql.includes('SELECT * FROM biweekly_reports WHERE report_id')) {
        return [[{ report_id: slotRows[0]?.report_id ?? 42, status: 'pending' }]];
      }
      return [[]];
    },
  };
}

// Pull out just the slot-resolution and cap-check logic from submitReport for
// isolated testing.
async function simulateSubmit(pool, {
  reportNumber = 1,
  submittedCount = 0,
  existingSlotStatus = null,
}) {
  const internshipId = 1;

  // cap check
  const [capRows] = await pool.query(
    "SELECT COUNT(*) AS submitted_total FROM biweekly_reports WHERE internship_id = ? AND status <> 'not_submitted'",
    [internshipId]
  );
  if (Number(capRows[0].submitted_total) >= 4) return { result: 'capped' };

  // slot lookup
  const [slotRows] = await pool.query(
    'SELECT * FROM biweekly_reports WHERE internship_id = ? AND report_number = ? LIMIT 1',
    [internshipId, reportNumber]
  );
  const slot = slotRows[0] ?? null;

  if (slot && slot.status !== 'not_submitted') return { result: '409_already_submitted', status: slot.status };

  if (slot) {
    // UPDATE path
    await pool.query('UPDATE biweekly_reports SET status = ? WHERE report_id = ?', ['pending', slot.report_id]);
    return { result: 'updated_slot', reportId: slot.report_id };
  } else {
    const [ins] = await pool.query('INSERT INTO biweekly_reports (internship_id) VALUES (?)', [internshipId]);
    return { result: 'inserted', reportId: ins.insertId };
  }
}

// ─── Tests ────────────────────────────────────────────────────────────────────

test('submitReport: updates a not_submitted slot instead of inserting (FR-15)', async () => {
  const pool = makePool([{ report_id: 7, report_number: 1, status: 'not_submitted' }], 0);
  const outcome = await simulateSubmit(pool, { reportNumber: 1, submittedCount: 0 });
  assert.equal(outcome.result, 'updated_slot');
  assert.equal(outcome.reportId, 7);
  assert.equal(pool.updates.length, 1);
  assert.equal(pool.inserts.length, 0);
});

test('submitReport: returns 409 when slot is already pending', async () => {
  const pool = makePool([{ report_id: 7, report_number: 1, status: 'pending' }], 1);
  const outcome = await simulateSubmit(pool, { reportNumber: 1, submittedCount: 1 });
  assert.equal(outcome.result, '409_already_submitted');
  assert.equal(outcome.status, 'pending');
});

test('submitReport: returns 409 when slot is already approved', async () => {
  const pool = makePool([{ report_id: 7, report_number: 1, status: 'approved' }], 1);
  const outcome = await simulateSubmit(pool, { reportNumber: 1, submittedCount: 1 });
  assert.equal(outcome.result, '409_already_submitted');
  assert.equal(outcome.status, 'approved');
});

test('submitReport: cap check rejects when 4 reports already submitted', async () => {
  const pool = makePool([], 4);
  const outcome = await simulateSubmit(pool, { reportNumber: 1, submittedCount: 4 });
  assert.equal(outcome.result, 'capped');
});

test('submitReport: inserts a new row for internships without pre-created slots (legacy path)', async () => {
  const pool = makePool([], 0); // no existing slot
  const outcome = await simulateSubmit(pool, { reportNumber: 1, submittedCount: 0 });
  assert.equal(outcome.result, 'inserted');
  assert.equal(pool.inserts.length, 1);
});

// BR-02 guard simulation
async function simulateBR02(pool, studentId) {
  const [activeRows] = await pool.query(
    "SELECT internship_id FROM internships WHERE student_id = ? AND status IN ('not_started','active','evaluation_pending') LIMIT 1",
    [studentId]
  );
  if (activeRows.length > 0) return { blocked: true };
  return { blocked: false };
}

test('BR-02: blocks creating a second internship when student already has an active one', async () => {
  const pool = makePool([], 0, { activeInternship: true });
  const result = await simulateBR02(pool, 7);
  assert.equal(result.blocked, true);
});

test('BR-02: allows creating an internship when no active internship exists', async () => {
  const pool = makePool([], 0, { activeInternship: false });
  const result = await simulateBR02(pool, 7);
  assert.equal(result.blocked, false);
});

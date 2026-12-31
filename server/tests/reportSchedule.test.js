import test from 'node:test';
import assert from 'node:assert/strict';
import { computeReportDueDates } from '../config/reportSchedule.js';

// Save and restore REPORT_DUE_DATES between tests.
const original = process.env.REPORT_DUE_DATES;
function cleanup() {
  if (original === undefined) delete process.env.REPORT_DUE_DATES;
  else process.env.REPORT_DUE_DATES = original;
}

test('computeReportDueDates: default offsets +14/+28/+42/+56 days from startDate', () => {
  delete process.env.REPORT_DUE_DATES;
  const dates = computeReportDueDates('2026-01-01');
  assert.deepEqual(dates, ['2026-01-15', '2026-01-29', '2026-02-12', '2026-02-26']);
  cleanup();
});

test('computeReportDueDates: wraps correctly across month and year boundaries', () => {
  delete process.env.REPORT_DUE_DATES;
  const dates = computeReportDueDates('2025-12-20');
  assert.deepEqual(dates, ['2026-01-03', '2026-01-17', '2026-01-31', '2026-02-14']);
  cleanup();
});

test('computeReportDueDates: returns exactly 4 items', () => {
  delete process.env.REPORT_DUE_DATES;
  assert.equal(computeReportDueDates('2026-06-01').length, 4);
  cleanup();
});

test('computeReportDueDates: REPORT_DUE_DATES env override is respected', () => {
  process.env.REPORT_DUE_DATES = '2027-02-14,2027-02-28,2027-03-14,2027-03-28';
  const dates = computeReportDueDates('2027-01-01');
  assert.deepEqual(dates, ['2027-02-14', '2027-02-28', '2027-03-14', '2027-03-28']);
  cleanup();
});

test('computeReportDueDates: malformed env override falls back to computed offsets', () => {
  process.env.REPORT_DUE_DATES = 'bad,data,only,three';
  // 'three' is not a valid YYYY-MM-DD, so falls back
  const dates = computeReportDueDates('2026-03-01');
  assert.equal(dates.length, 4);
  assert.match(dates[0], /^\d{4}-\d{2}-\d{2}$/);
  cleanup();
});

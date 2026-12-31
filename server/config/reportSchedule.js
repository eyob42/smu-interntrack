/**
 * server/config/reportSchedule.js
 *
 * Server-assigned due dates for the 4 biweekly reports (FR-08, FR-15).
 * Default offsets from internship start_date: +14, +28, +42, +56 days.
 *
 * Override with env var REPORT_DUE_DATES as comma-separated YYYY-MM-DD dates
 * (useful for demo resets or coordinator-adjusted schedules):
 *   REPORT_DUE_DATES=2026-02-14,2026-02-28,2026-03-14,2026-03-28
 */

const DEFAULT_OFFSETS_DAYS = [14, 28, 42, 56];

function addDays(dateString, days) {
  const d = new Date(`${dateString}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Returns an array of 4 YYYY-MM-DD due-date strings for reports 1..4.
 * @param {string} startDate - internship start_date (YYYY-MM-DD)
 * @returns {string[]} [dueDate1, dueDate2, dueDate3, dueDate4]
 */
export function computeReportDueDates(startDate) {
  const override = process.env.REPORT_DUE_DATES;
  if (override && override.trim()) {
    const parts = override.split(',').map((s) => s.trim());
    if (parts.length === 4 && parts.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))) {
      return parts;
    }
    console.warn(
      'REPORT_DUE_DATES env var is set but malformed (need 4 comma-separated YYYY-MM-DD dates). ' +
        'Falling back to default offsets.'
    );
  }
  return DEFAULT_OFFSETS_DAYS.map((offset) => addDays(startDate, offset));
}

export default computeReportDueDates;

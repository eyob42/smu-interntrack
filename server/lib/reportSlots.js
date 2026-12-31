/**
 * server/lib/reportSlots.js
 *
 * Shared transactional helper that creates the 4 biweekly report slots for a
 * newly created internship (FR-08, FR-15). Slots start as 'not_submitted'
 * with all hour columns set to 0. Due dates are computed server-side from the
 * internship's start_date via computeReportDueDates.
 *
 * Call this inside an already-open transaction immediately after the
 * internships INSERT in both applicationsController and coordinatorController.
 */

import { computeReportDueDates } from '../config/reportSchedule.js';

/**
 * @param {import('mysql2/promise').PoolConnection} conn - open DB connection
 * @param {number} internshipId
 * @param {string} startDate - YYYY-MM-DD (internship start_date)
 */
export async function createInitialReportSlots(conn, internshipId, startDate) {
  const dueDates = computeReportDueDates(startDate);
  for (let reportNumber = 1; reportNumber <= 4; reportNumber++) {
    await conn.query(
      `INSERT IGNORE INTO biweekly_reports
         (internship_id, report_number, h1, h2,
          observing_hrs, planning_hrs, assisting_hrs, heading_hrs,
          admin_hrs, meeting_hrs, misc_hrs,
          due_date, status)
       VALUES (?, ?, 0, 0, 0, 0, 0, 0, 0, 0, 0, ?, 'not_submitted')`,
      [internshipId, reportNumber, dueDates[reportNumber - 1]]
    );
  }
}

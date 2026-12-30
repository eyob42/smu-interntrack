import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APPRAISAL_AREAS } from '../config/appraisalAreas.js';
import { HOUR_CATEGORIES } from '../services/hourCalculator.js';
import { TRACK_RULES } from '../config/trackRules.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const migrateSource = readFileSync(path.join(here, '../db/migrate.js'), 'utf8');
const reportControllerSource = readFileSync(
  path.join(here, '../controllers/reportController.js'),
  'utf8'
);
const clientAppraisalSource = readFileSync(
  path.join(here, '../../client/src/config/appraisalAreas.js'),
  'utf8'
);
const clientReportFormSource = readFileSync(
  path.join(here, '../../client/src/pages/student/BiWeeklyReportForm.jsx'),
  'utf8'
);

test('all 23 SDD Table 3.10 appraisal columns exist in schema, server config, and client config', () => {
  assert.equal(APPRAISAL_AREAS.length, 23);
  for (const column of APPRAISAL_AREAS) {
    assert.ok(
      new RegExp(`\\b${column}\\b`).test(migrateSource),
      `migrate.js missing appraisal column ${column}`
    );
    assert.ok(
      clientAppraisalSource.includes(column),
      `client appraisal config missing ${column}`
    );
  }
});

test('all 7 OF/CIU/004 hour columns match across schema, calculator, controller, and UI', () => {
  assert.deepEqual(HOUR_CATEGORIES, [
    'observing_hrs',
    'planning_hrs',
    'assisting_hrs',
    'heading_hrs',
    'admin_hrs',
    'meeting_hrs',
    'misc_hrs',
  ]);
  for (const column of HOUR_CATEGORIES) {
    assert.ok(migrateSource.includes(column), `migrate.js missing ${column}`);
    assert.ok(reportControllerSource.includes(column), `reportController missing ${column}`);
    assert.ok(clientReportFormSource.includes(column), `BiWeeklyReportForm missing ${column}`);
  }
  // The hour-sum CHECK constraint references all seven columns plus h1/h2.
  const checkMatch = migrateSource.match(/chk_reports_hours_sum CHECK \(([^)]+)\)/);
  assert.ok(checkMatch, 'hours-sum CHECK constraint present');
  for (const column of [...HOUR_CATEGORIES, 'h1', 'h2']) {
    assert.ok(checkMatch[1].includes(column), `CHECK constraint missing ${column}`);
  }
});

test('hard SDD rules: no final_grade column, no track column on internships, section only on students', () => {
  assert.ok(!/^\s*final_grade\b/m.test(migrateSource), 'no final_grade column definition');
  assert.ok(!/^\s*track\s+ENUM\b/m.test(migrateSource), 'no internships.track column');
  assert.ok(
    /section ENUM\('regular','extension'\) NOT NULL DEFAULT 'regular'/.test(migrateSource),
    'students.section enum present'
  );
  assert.equal(
    (migrateSource.match(/section ENUM\('regular','extension'\)/g) || []).length,
    1,
    'section enum appears only on students'
  );
});

test('overdue is computed, never stored: report status enum has no overdue value', () => {
  assert.ok(
    /status ENUM\('not_submitted','pending','approved','rejected'\)/.test(migrateSource),
    'biweekly status enum exactly the four stored states'
  );
  assert.ok(
    !/ENUM\([^)]*'overdue'[^)]*\)/.test(migrateSource),
    'no enum anywhere contains an overdue value'
  );
  // Overdue is derived wherever it surfaces: report listing, supervisor views,
  // coordinator dashboard/KPIs, and the 08:00 cron sweep.
  const querySources = [
    reportControllerSource,
    readFileSync(path.join(here, '../controllers/supervisorController.js'), 'utf8'),
    readFileSync(path.join(here, '../controllers/coordinatorController.js'), 'utf8'),
    readFileSync(path.join(here, '../services/notificationService.js'), 'utf8'),
  ].join('\n');
  const overdueComputations = (querySources.match(/INTERVAL 5 DAY/g) || []).length;
  assert.ok(
    overdueComputations >= 6,
    `CURDATE() > due_date + 5 day computations present across query sources (found ${overdueComputations})`
  );
});

test('internship status lifecycle and track-rule targets match SDD 3.8', () => {
  assert.ok(
    /ENUM\('not_started','active','evaluation_pending','complete','incomplete'\)/.test(
      migrateSource
    ),
    'internships.status lifecycle matches SDD Table 3.8'
  );
  assert.deepEqual(TRACK_RULES.regular.cumulativeTargets, { 1: 80, 2: 160, 3: 240, 4: 320 });
  assert.deepEqual(TRACK_RULES.extension.cumulativeTargets, { 1: 40, 2: 80, 3: 120, 4: 160 });
  assert.equal(TRACK_RULES.regular.totalTarget, 320);
  assert.equal(TRACK_RULES.extension.totalTarget, 160);
  assert.equal(TRACK_RULES.regular.dailyHours, 8);
  assert.equal(TRACK_RULES.extension.dailyHours, 4);
});

test('report payloads persist and return the daily hours snapshot', () => {
  assert.ok(
    reportControllerSource.includes('daily_hours_json'),
    'report controller reads the snapshot column'
  );
  assert.ok(
    reportControllerSource.includes('serializeDailyHours(hoursPerDay)'),
    'submissions persist the daily array'
  );
  assert.ok(
    reportControllerSource.includes('hours_per_day: deserializeDailyHours('),
    'GET /api/reports/me returns hours_per_day'
  );
  assert.ok(
    clientReportFormSource.includes('existing.hours_per_day'),
    'the edit form prefills exact saved daily hours'
  );
});

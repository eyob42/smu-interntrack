import test from 'node:test';
import assert from 'node:assert/strict';
import { runOverdueCheck } from '../services/notificationService.js';

// Mock pool: routes each query by its SQL shape and records inserts.
function makeMockPool({ overdueRows, remindedReportIds = [] }) {
  const inserts = [];
  const pool = {
    async query(sql, params = []) {
      // Order matters: the INSERT statement also contains the literal
      // 'overdue_reminder', so match INSERT before the reminder EXISTS check.
      if (sql.startsWith('INSERT INTO notifications')) {
        inserts.push({ sql, params });
        return [{ affectedRows: 1 }];
      }
      if (sql.includes("'overdue_reminder'")) {
        const pattern = String(params[1]);
        const reminded = remindedReportIds.some((id) => pattern.includes(`[report ${id}]`));
        return [[{ reminded: reminded ? 1 : 0 }]];
      }
      if (sql.includes('FROM biweekly_reports r')) {
        return [overdueRows];
      }
      throw new Error(`Unexpected SQL in mock pool: ${sql.slice(0, 80)}`);
    },
  };
  return { pool, inserts };
}

// Mock transporter: fails for the email(s) listed in failingEmails.
function makeMockTransporter({ failingEmails = [] } = {}) {
  const sent = [];
  const transporter = {
    async sendMail(mail) {
      if (failingEmails.includes(mail.to)) {
        throw new Error('SMTP refused');
      }
      sent.push(mail);
      return { messageId: 'mock' };
    },
  };
  return { transporter, sent };
}

test('runOverdueCheck sends reminders and logs sent rows', async () => {
  const overdueRows = [
    {
      report_id: 11,
      report_number: 2,
      due_date: '2026-12-10',
      internship_id: 4,
      university_id: 'SMU-001',
      student_user_id: 7,
      student_name: 'Abebe',
      student_email: 'abebe@example.com',
    },
  ];
  const { pool, inserts } = makeMockPool({ overdueRows });
  const { transporter, sent } = makeMockTransporter();

  const summary = await runOverdueCheck(pool, transporter);

  assert.equal(summary.overdue, 1);
  assert.equal(summary.sent, 1);
  assert.equal(summary.failed, 0);
  assert.equal(summary.skipped, 0);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'abebe@example.com');
  assert.match(sent[0].text, /report #2/);

  assert.equal(inserts.length, 1);
  assert.equal(inserts[0].params[0], 7); // student user_id
  assert.equal(inserts[0].params[3], 'sent');
  assert.match(inserts[0].params[2], /\[report 11\]/);
});

test('runOverdueCheck skips students already reminded today for that report', async () => {
  const overdueRows = [
    {
      report_id: 21,
      report_number: 3,
      due_date: '2026-12-05',
      internship_id: 6,
      student_user_id: 9,
      student_name: 'Kebede',
      student_email: 'kebede@example.com',
    },
    {
      report_id: 22,
      report_number: 4,
      due_date: '2026-12-05',
      internship_id: 6,
      student_user_id: 9,
      student_name: 'Kebede',
      student_email: 'kebede@example.com',
    },
  ];
  // Report 21 was already reminded today; report 22 was not.
  const { pool, inserts } = makeMockPool({ overdueRows, remindedReportIds: [21] });
  const { transporter, sent } = makeMockTransporter();

  const summary = await runOverdueCheck(pool, transporter);

  assert.equal(summary.overdue, 2);
  assert.equal(summary.skipped, 1);
  assert.equal(summary.sent, 1);
  assert.equal(sent.length, 1);
  assert.equal(inserts.length, 1);
  assert.match(inserts[0].params[2], /\[report 22\]/);
});

test('runOverdueCheck logs failed rows on SMTP errors and never throws', async () => {
  const overdueRows = [
    {
      report_id: 31,
      report_number: 1,
      due_date: '2026-12-01',
      internship_id: 8,
      student_user_id: 12,
      student_name: 'Marta',
      student_email: 'broken@example.com',
    },
    {
      report_id: 32,
      report_number: 1,
      due_date: '2026-12-01',
      internship_id: 9,
      student_user_id: 13,
      student_name: 'Dawit',
      student_email: 'dawit@example.com',
    },
  ];
  const { pool, inserts } = makeMockPool({ overdueRows });
  const { transporter, sent } = makeMockTransporter({
    failingEmails: ['broken@example.com'],
  });

  const summary = await runOverdueCheck(pool, transporter);

  assert.equal(summary.overdue, 2);
  assert.equal(summary.failed, 1);
  assert.equal(summary.sent, 1);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'dawit@example.com');

  const failed = inserts.find((i) => i.params[3] === 'failed');
  const ok = inserts.find((i) => i.params[3] === 'sent');
  assert.ok(failed, 'a failed notification row is logged');
  assert.match(failed.params[2], /\[report 31\]/);
  assert.ok(ok, 'the good recipient still logs sent');
  assert.match(ok.params[2], /\[report 32\]/);
});

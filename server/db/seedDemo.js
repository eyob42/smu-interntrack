/**
 * server/db/seedDemo.js — idempotent demo data for Senior Project II
 *
 * Creates a complete, realistic dataset covering every dashboard state:
 *   • An approved company + supervisor
 *   • A pending company (Coordinator Pending Approvals)
 *   • One open posting
 *   • Four students across four lifecycle states
 *
 * SDD invariants enforced throughout:
 *   ✓ section lives ONLY on students — internships never store it
 *   ✓ overdue is NEVER stored in biweekly_reports.status; Report 2 of
 *     student 3 has due_date in the past so CURDATE() > due_date + 5 days
 *     triggers live on every dashboard
 *   ✓ all 7 OF/CIU/004 columns sum exactly to h1 + h2 (MySQL CHECK enforced)
 *   ✓ all 23 SDD Table 3.10 appraisal areas are present, each 1..5 or null
 *   ✓ no final_grade column touched anywhere
 *
 * Usage:
 *   npm run seed:demo          (loads server/.env automatically)
 *   node -r dotenv/config db/seedDemo.js
 *
 * Env:
 *   SEED_DEMO_PASSWORD   password for every demo account
 *                        (defaults to 'DemoPass2026!' with a console notice)
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcrypt';
import pool from './pool.js';
import { APPRAISAL_AREAS } from '../config/appraisalAreas.js';

// ─── password ────────────────────────────────────────────────────────────────

const DEMO_PASSWORD_DEFAULT = 'DemoPass2026!';
const rawPassword = process.env.SEED_DEMO_PASSWORD;
let demoPassword;
if (!rawPassword || !rawPassword.trim()) {
  demoPassword = DEMO_PASSWORD_DEFAULT;
  console.log(
    `seedDemo: SEED_DEMO_PASSWORD not set — using default "${DEMO_PASSWORD_DEFAULT}". ` +
      'Set the env var before running in a shared environment.'
  );
} else {
  demoPassword = rawPassword.trim();
}

const SALT_ROUNDS = 10;

// ─── helpers ─────────────────────────────────────────────────────────────────

async function getOrCreateUser(conn, { role, fullName, email, phone = null }) {
  const [rows] = await conn.query(
    'SELECT user_id FROM users WHERE email = ? LIMIT 1',
    [email]
  );
  if (rows.length > 0) {
    console.log(`  skip user  ${email} (already exists)`);
    return rows[0].user_id;
  }
  const hash = await bcrypt.hash(demoPassword, SALT_ROUNDS);
  const [result] = await conn.query(
    'INSERT INTO users (role, full_name, email, password_hash, phone) VALUES (?, ?, ?, ?, ?)',
    [role, fullName, email, hash, phone]
  );
  console.log(`  created    ${role}  ${email}  (#${result.insertId})`);
  return result.insertId;
}

async function getOrCreateStudent(conn, userId, { universityId, department, section, yearOfStudy = null }) {
  const [rows] = await conn.query(
    'SELECT student_id FROM students WHERE user_id = ? LIMIT 1',
    [userId]
  );
  if (rows.length > 0) return rows[0].student_id;
  const [result] = await conn.query(
    'INSERT INTO students (user_id, university_id, department, section, year_of_study) VALUES (?, ?, ?, ?, ?)',
    [userId, universityId, department, section, yearOfStudy]
  );
  return result.insertId;
}

async function getOrCreateCompany(conn, userId, { companyName, description, address, contactPerson, contactPhone, status }) {
  const [rows] = await conn.query(
    'SELECT company_id FROM companies WHERE user_id = ? LIMIT 1',
    [userId]
  );
  if (rows.length > 0) return rows[0].company_id;
  const [result] = await conn.query(
    `INSERT INTO companies
       (user_id, company_name, description, contact_person, contact_phone, address, status)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [userId, companyName, description, contactPerson, contactPhone, address, status]
  );
  return result.insertId;
}

async function getOrCreateSupervisor(conn, userId, { companyId, position, department = null }) {
  const [rows] = await conn.query(
    'SELECT supervisor_id FROM supervisors WHERE user_id = ? LIMIT 1',
    [userId]
  );
  if (rows.length > 0) return rows[0].supervisor_id;
  const [result] = await conn.query(
    'INSERT INTO supervisors (user_id, department, company_id, workplace, position) VALUES (?, ?, ?, NULL, ?)',
    [userId, department, companyId, position]
  );
  return result.insertId;
}

async function getOrCreatePosting(conn, { companyId, title }) {
  const [rows] = await conn.query(
    'SELECT posting_id FROM internship_postings WHERE company_id = ? AND title = ? LIMIT 1',
    [companyId, title]
  );
  if (rows.length > 0) {
    console.log(`  skip posting  "${title}" (already exists)`);
    return rows[0].posting_id;
  }
  const [result] = await conn.query(
    `INSERT INTO internship_postings
       (company_id, title, description, location, department, positions, deadline, is_open)
     VALUES (?, ?, ?, ?, ?, ?, ?, TRUE)`,
    [
      companyId,
      title,
      'Build and maintain web applications using modern JavaScript frameworks. ' +
        'You will work on real client projects under the guidance of senior engineers.',
      'Addis Ababa, Ethiopia (Hybrid)',
      'Informatics',
      2,
      new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10), // 60 days from now
    ]
  );
  console.log(`  created    posting  "${title}"  (#${result.insertId})`);
  return result.insertId;
}

async function getOrCreateInternship(conn, { studentId, companyId, companyName, supervisorId, applicationId, startDate, endDate, status }) {
  const [rows] = await conn.query(
    'SELECT internship_id FROM internships WHERE student_id = ? LIMIT 1',
    [studentId]
  );
  if (rows.length > 0) {
    console.log(`  skip internship  student_id=${studentId} (already exists)`);
    return rows[0].internship_id;
  }
  const [result] = await conn.query(
    `INSERT INTO internships
       (application_id, student_id, company_id, company_name, supervisor_id, start_date, end_date, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [applicationId ?? null, studentId, companyId ?? null, companyName ?? null, supervisorId ?? null, startDate, endDate, status]
  );
  return result.insertId;
}

// 7 OF/CIU/004 categories — each row must satisfy the CHECK constraint:
//   observing + planning + assisting + heading + admin + meeting + misc = h1 + h2
// Also stores daily_hours_json for the BiWeeklyReportForm edit prefill.
async function getOrCreateReport(conn, {
  internshipId, reportNumber, h1, h2,
  observing, planning, assisting, heading, admin, meeting, misc,
  dailyHoursJson, miscDescription, reflection, meetingsAndReadings, courseFeedback,
  supervisorFeedback, dueDate, status, submittedAt,
}) {
  const [rows] = await conn.query(
    'SELECT report_id FROM biweekly_reports WHERE internship_id = ? AND report_number = ? LIMIT 1',
    [internshipId, reportNumber]
  );
  if (rows.length > 0) {
    console.log(`  skip report  internship=${internshipId} #${reportNumber} (already exists)`);
    return rows[0].report_id;
  }
  // Enforce the CHECK before hitting the DB so the error is clear in logs.
  const catSum = observing + planning + assisting + heading + admin + meeting + misc;
  const hoursTotal = h1 + h2;
  if (Math.abs(catSum - hoursTotal) > 0.001) {
    throw new Error(
      `seedDemo: category sum ${catSum} ≠ h1+h2 ${hoursTotal} for internship ${internshipId} report ${reportNumber}`
    );
  }
  const [result] = await conn.query(
    `INSERT INTO biweekly_reports
       (internship_id, report_number, daily_hours_json, h1, h2,
        observing_hrs, planning_hrs, assisting_hrs, heading_hrs,
        admin_hrs, meeting_hrs, misc_hrs,
        misc_description, reflection, meetings_and_readings, course_feedback,
        supervisor_feedback, due_date, status, submitted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      internshipId, reportNumber,
      dailyHoursJson !== undefined ? JSON.stringify(dailyHoursJson) : null,
      h1, h2,
      observing, planning, assisting, heading, admin, meeting, misc,
      miscDescription ?? null, reflection, meetingsAndReadings, courseFeedback,
      supervisorFeedback ?? null,
      dueDate, status,
      submittedAt ?? null,
    ]
  );
  return result.insertId;
}

async function getOrCreateEvaluation(conn, { internshipId, supervisorId, periodFrom, periodTo, ratings, areasOfStrength, areasToImprove }) {
  const [rows] = await conn.query(
    'SELECT evaluation_id FROM evaluations WHERE internship_id = ? LIMIT 1',
    [internshipId]
  );
  if (rows.length > 0) {
    console.log(`  skip evaluation  internship=${internshipId} (already exists)`);
    return rows[0].evaluation_id;
  }
  // Validate all 23 areas are present and in range.
  for (const col of APPRAISAL_AREAS) {
    const val = ratings[col];
    if (val !== null && (typeof val !== 'number' || !Number.isInteger(val) || val < 1 || val > 5)) {
      throw new Error(`seedDemo: ${col} = ${val} is not null or 1..5`);
    }
  }
  const areaValues = APPRAISAL_AREAS.map((col) => ratings[col]);
  const [result] = await conn.query(
    `INSERT INTO evaluations
       (internship_id, supervisor_id, period_from, period_to,
        ${APPRAISAL_AREAS.join(', ')},
        areas_of_strength, areas_to_improve)
     VALUES (?, ?, ?, ?, ${APPRAISAL_AREAS.map(() => '?').join(', ')}, ?, ?)`,
    [internshipId, supervisorId, periodFrom, periodTo, ...areaValues, areasOfStrength, areasToImprove]
  );
  return result.insertId;
}

function daysAgo(n) {
  return new Date(Date.now() - n * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
function daysFromNow(n) {
  return new Date(Date.now() + n * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

// ─── seed ─────────────────────────────────────────────────────────────────────

async function seedDemo() {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // ── 1. Approved company: Abay Tech Solutions PLC ─────────────────────────
    console.log('\n[1] Abay Tech Solutions PLC (approved)');
    const abayUserId = await getOrCreateUser(conn, {
      role: 'company',
      fullName: 'Abay Tech Solutions PLC',
      email: 'company@abaytech.et',
      phone: '+251-11-556-7890',
    });
    const abayCompanyId = await getOrCreateCompany(conn, abayUserId, {
      companyName: 'Abay Tech Solutions PLC',
      description: 'Addis Ababa-based software house specialising in fintech, e-government, and enterprise solutions for Ethiopian institutions.',
      address: 'Bole Sub-City, Woreda 03, Addis Ababa, Ethiopia',
      contactPerson: 'Hirut Alemu',
      contactPhone: '+251-91-123-4567',
      status: 'approved',
    });

    // ── 2. Supervisor at Abay Tech ────────────────────────────────────────────
    console.log('\n[2] Supervisor: Dawit Bekele (Abay Tech)');
    const dawitUserId = await getOrCreateUser(conn, {
      role: 'supervisor',
      fullName: 'Dawit Bekele',
      email: 'supervisor@abaytech.et',
      phone: '+251-91-234-5678',
    });
    const dawitSupervisorId = await getOrCreateSupervisor(conn, dawitUserId, {
      companyId: abayCompanyId,
      position: 'Senior Software Engineer',
      department: 'Informatics',
    });

    // ── 3. Pending company: Selam Cloud Logistics ─────────────────────────────
    console.log('\n[3] Selam Cloud Logistics (pending)');
    const selamUserId = await getOrCreateUser(conn, {
      role: 'company',
      fullName: 'Selam Cloud Logistics',
      email: 'pending@selamlogistics.et',
    });
    await getOrCreateCompany(conn, selamUserId, {
      companyName: 'Selam Cloud Logistics',
      description: 'Pan-African logistics platform connecting shippers to carriers across Ethiopia, Kenya, and Rwanda.',
      address: 'Megenagna, Addis Ababa, Ethiopia',
      contactPerson: 'Yonas Tesfaye',
      contactPhone: '+251-92-345-6789',
      status: 'pending',
    });

    // ── 4. Open posting ───────────────────────────────────────────────────────
    console.log('\n[4] Open posting under Abay Tech');
    await getOrCreatePosting(conn, {
      companyId: abayCompanyId,
      title: 'Junior Full-Stack Developer Intern',
    });

    // ── 5a. Student: ECD/2873/2014 — extension / active / 2 approved + 1 pending ─
    console.log('\n[5a] Student ECD/2873/2014 (extension, active internship)');
    const bethUserId = await getOrCreateUser(conn, {
      role: 'student',
      fullName: 'Bethlehem Girma',
      email: 'bethlehem.girma@student.smu.et',
    });
    const bethStudentId = await getOrCreateStudent(conn, bethUserId, {
      universityId: 'ECD/2873/2014',
      department: 'Informatics',
      section: 'extension',   // section lives ONLY here on students
      yearOfStudy: 3,
    });
    const bethInternshipId = await getOrCreateInternship(conn, {
      studentId: bethStudentId,
      companyId: abayCompanyId,
      companyName: null,
      supervisorId: dawitSupervisorId,
      applicationId: null,
      startDate: daysAgo(120),
      endDate: daysFromNow(40),
      status: 'active',
    });
    // Report 1 — approved 40 h (extension week target)
    // observing(14) + planning(8) + assisting(12) + heading(2) + admin(2) + meeting(2) + misc(0) = 40 = h1+h2 ✓
    await getOrCreateReport(conn, {
      internshipId: bethInternshipId, reportNumber: 1,
      h1: 20, h2: 20,
      observing: 14, planning: 8, assisting: 12, heading: 2, admin: 2, meeting: 2, misc: 0,
      dailyHoursJson: [4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
      reflection: 'Gained hands-on experience with the company\'s React codebase, attending code reviews and observing senior engineers debug production issues. Strengthened my understanding of component lifecycle and state management patterns.',
      meetingsAndReadings: 'Attended sprint planning and daily stand-up meetings. Read through the internal API documentation and MDN guides on Fetch and async/await.',
      courseFeedback: 'The project structure mirrors what we studied in Web Technologies. The real-world scale of the codebase made the design-pattern lectures click.',
      dueDate: daysAgo(85),
      status: 'approved',
      submittedAt: daysAgo(90) + ' 09:00:00',
    });
    // Report 2 — approved 40 h
    await getOrCreateReport(conn, {
      internshipId: bethInternshipId, reportNumber: 2,
      h1: 20, h2: 20,
      observing: 8, planning: 6, assisting: 10, heading: 2, admin: 2, meeting: 2, misc: 10,
      dailyHoursJson: [4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
      miscDescription: 'Setting up local dev environment and reading the internal coding standards document.',
      reflection: 'Contributed my first pull request — a small UI fix on the customer dashboard — which was reviewed and merged. The code-review comments taught me more than any textbook.',
      meetingsAndReadings: 'Participated in the retrospective for Sprint 4. Read "Clean Code" chapter 2 on meaningful names as assigned by my supervisor.',
      courseFeedback: 'Database module is directly applicable: the team\'s MySQL schema uses normalisation principles we learned in DBM301.',
      dueDate: daysAgo(50),
      status: 'approved',
      submittedAt: daysAgo(55) + ' 10:30:00',
    });
    // Report 3 — pending 40 h
    // observing(14)+planning(8)+assisting(12)+heading(2)+admin(2)+meeting(2)+misc(0) = 40 = h1+h2 ✓
    await getOrCreateReport(conn, {
      internshipId: bethInternshipId, reportNumber: 3,
      h1: 20, h2: 20,
      observing: 14, planning: 8, assisting: 12, heading: 2, admin: 2, meeting: 2, misc: 0,
      dailyHoursJson: [4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
      reflection: 'Led the front-end implementation of the new notification centre. Had to co-ordinate with the back-end team to agree on a REST contract — my first experience owning a cross-team interface.',
      meetingsAndReadings: 'Attended two client demos. Read the official React documentation on useReducer to handle the complex notification state.',
      courseFeedback: 'The Software Engineering unit on requirements gathering made me appreciate how much the client-demo feedback loop matters.',
      dueDate: daysAgo(15),
      status: 'pending',
      submittedAt: daysAgo(14) + ' 08:45:00',
    });

    // ── 5b. Student: RCD/1420/2014 — regular / complete / 4 approved + evaluation ─
    console.log('\n[5b] Student RCD/1420/2014 (regular, complete)');
    const abebeUserId = await getOrCreateUser(conn, {
      role: 'student',
      fullName: 'Abebe Kebede',
      email: 'abebe.kebede@student.smu.et',
    });
    const abebeStudentId = await getOrCreateStudent(conn, abebeUserId, {
      universityId: 'RCD/1420/2014',
      department: 'Informatics',
      section: 'regular',     // section lives ONLY here on students
      yearOfStudy: 4,
    });
    const abebeInternshipId = await getOrCreateInternship(conn, {
      studentId: abebeStudentId,
      companyId: abayCompanyId,
      companyName: null,
      supervisorId: dawitSupervisorId,
      applicationId: null,
      startDate: daysAgo(300),
      endDate: daysAgo(10),
      status: 'complete',
    });
    const regularReports = [
      { rn: 1, dueAgo: 260, submitAgo: 265, supervisorFeedback: null },
      { rn: 2, dueAgo: 190, submitAgo: 195, supervisorFeedback: null },
      { rn: 3, dueAgo: 120, submitAgo: 125, supervisorFeedback: null },
      { rn: 4, dueAgo: 50,  submitAgo: 55,  supervisorFeedback: 'Excellent final report. Comprehensive analysis of the system architecture and clear reflection on personal growth. Highly recommended.' },
    ];
    for (const r of regularReports) {
      // 80 h: observing(22)+planning(14)+assisting(20)+heading(8)+admin(6)+meeting(6)+misc(4)=80=h1+h2 ✓
      await getOrCreateReport(conn, {
        internshipId: abebeInternshipId, reportNumber: r.rn,
        h1: 40, h2: 40,
        observing: 22, planning: 14, assisting: 20, heading: 8, admin: 6, meeting: 6, misc: 4,
        dailyHoursJson: [8, 8, 8, 8, 8, 8, 8, 8, 8, 8],
        miscDescription: r.rn === 4 ? 'Wrote the internal handover document and prepared the final demo slide deck.' : null,
        reflection: `Report ${r.rn}: Deepened understanding of full-stack development through shipping production features. Comfortable owning tasks from estimation through deployment.`,
        meetingsAndReadings: `Sprint planning, daily stand-ups, and one client workshop. Read assigned chapters of "Designing Data-Intensive Applications" relevant to this sprint's work.`,
        courseFeedback: `The internship validates the theoretical foundations of the SMU Computer Science curriculum. Practical exposure to CI/CD pipelines, code review culture, and agile ceremonies.`,
        dueDate: daysAgo(r.dueAgo),
        status: 'approved',
        submittedAt: daysAgo(r.submitAgo) + ' 09:15:00',
        supervisorFeedback: r.supervisorFeedback,
      });
    }
    // Full 23-area evaluation — a few areas null (N/A)
    await getOrCreateEvaluation(conn, {
      internshipId: abebeInternshipId,
      supervisorId: dawitSupervisorId,
      periodFrom: daysAgo(300),
      periodTo: daysAgo(10),
      ratings: {
        area_01_appearance: 5,
        area_02_initiative_resourcefulness: 5,
        area_03_emotional_stability: 4,
        area_04_responsibility_dependability: 5,
        area_05_interpersonal_relations: 5,
        area_06_constructive_criticism: 4,
        area_07_attitude: 5,
        area_08_cooperativeness: 5,
        area_09_intellectual_flexibility: 4,
        area_10_creativity_innovation: 5,
        area_11_judgment: 4,
        area_12_ability_to_analyze_problems: 5,
        area_13_planning_organizing: 4,
        area_14_written_communication: 4,
        area_15_public_relations: null,     // N/A — no client-facing role
        area_16_oral_communication: 4,
        area_17_leadership: 3,              // early career; some leadership shown
        area_18_time_management: 5,
        area_19_knowledge_subject_matter: 5,
        area_20_precision_detail: 4,
        area_21_rules_regulations: 5,
        area_22_integrity_ethics: 5,
        area_23_overall_performance: 5,
      },
      areasOfStrength: 'Exceptional problem-solving ability and technical depth. Consistently delivered well-tested, production-ready code ahead of schedule. Outstanding attitude and professionalism.',
      areasToImprove: 'Could further develop leadership skills by proactively mentoring junior peers. Oral communication in formal settings will strengthen with experience.',
    });

    // ── 5c. Student: RCD/1805/2014 — regular / active self-found / overdue Report 2 ─
    console.log('\n[5c] Student RCD/1805/2014 (regular, self-found, overdue Report 2)');
    const kalkilaUserId = await getOrCreateUser(conn, {
      role: 'student',
      fullName: 'Kalkidan Tesfaye',
      email: 'kalkidan.tesfaye@student.smu.et',
    });
    const kalkilaStudentId = await getOrCreateStudent(conn, kalkilaUserId, {
      universityId: 'RCD/1805/2014',
      department: 'Informatics',
      section: 'regular',     // section lives ONLY here
      yearOfStudy: 3,
    });
    const kalkilaInternshipId = await getOrCreateInternship(conn, {
      studentId: kalkilaStudentId,
      companyId: null,                    // self-found: no company account
      companyName: 'Addis FinTech Hub',   // freetext only
      supervisorId: dawitSupervisorId,
      applicationId: null,                // UC-12 path
      startDate: daysAgo(130),
      endDate: daysFromNow(50),
      status: 'active',
    });
    // Report 1 — approved 80 h
    // 22+14+20+8+6+6+4 = 80 = h1+h2 ✓
    await getOrCreateReport(conn, {
      internshipId: kalkilaInternshipId, reportNumber: 1,
      h1: 40, h2: 40,
      observing: 22, planning: 14, assisting: 20, heading: 8, admin: 6, meeting: 6, misc: 4,
      dailyHoursJson: [8, 8, 8, 8, 8, 8, 8, 8, 8, 8],
      reflection: 'Joined the fintech startup mid-sprint. Spent the first week onboarding and understanding the mobile money integration layer, then contributed to the KYC document upload feature.',
      meetingsAndReadings: 'Attended all-hands meeting, two sprint ceremonies, and one investor briefing observation. Read CBE API documentation and Ethiopian financial regulation summaries provided by the legal team.',
      courseFeedback: 'The Network Security module is immediately relevant — the team takes TLS pinning and certificate management seriously in a fintech context.',
      dueDate: daysAgo(95),
      status: 'approved',
      submittedAt: daysAgo(100) + ' 11:00:00',
    });
    // Report 2 — not_submitted with due_date 10 days ago (> 5 day grace → computed overdue)
    // Status is 'not_submitted', NOT 'overdue' — overdue is computed by CURDATE() > due_date+5 ✓
    await getOrCreateReport(conn, {
      internshipId: kalkilaInternshipId, reportNumber: 2,
      h1: 0, h2: 0,
      observing: 0, planning: 0, assisting: 0, heading: 0, admin: 0, meeting: 0, misc: 0,
      dailyHoursJson: null,
      reflection: '',
      meetingsAndReadings: '',
      courseFeedback: '',
      dueDate: daysAgo(10),    // 10 days ago; CURDATE() > due_date + 5 → is_overdue = true
      status: 'not_submitted', // ← NEVER 'overdue'; overdue is computed at read time
      submittedAt: null,
    });

    // ── 5d. Student: RMK/0912/2014 — regular / Marketing / no internship ────
    console.log('\n[5d] Student RMK/0912/2014 (regular, Marketing Management, no internship)');
    const meronUserId = await getOrCreateUser(conn, {
      role: 'student',
      fullName: 'Meron Alemu',
      email: 'meron.alemu@student.smu.et',
    });
    await getOrCreateStudent(conn, meronUserId, {
      universityId: 'RMK/0912/2014',
      department: 'Marketing Management',
      section: 'regular',
      yearOfStudy: 2,
    });
    // No internship — demonstrates the "Find an internship" dashboard state.

    await conn.commit();
    console.log('\n✅  Demo data seeded successfully.');
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// ─── entry point ─────────────────────────────────────────────────────────────

const invokedDirectly =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  seedDemo()
    .then(() => pool.end())
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('seedDemo failed:', err.code || err.message);
      pool.end().finally(() => process.exit(1));
    });
}

export default seedDemo;

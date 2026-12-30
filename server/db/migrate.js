import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pool from './pool.js';
import { APPRAISAL_AREAS } from '../config/appraisalAreas.js';

const DEPARTMENT_ENUM = `ENUM('Accounting','Marketing Management','Management','Informatics','THM','Economics')`;
const SECTION_ENUM = `ENUM('regular','extension')`;

// Idempotent schema bootstrap for all 10 tables.
// NOTE: there is deliberately NO final_grade column anywhere, and the
// internship section (regular/extension) lives ONLY on students.section —
// internships never duplicates it; readers JOIN students.
const STATEMENTS = [
  // 1. users
  `CREATE TABLE IF NOT EXISTS users (
    user_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    role ENUM('student','company','supervisor','coordinator') NOT NULL,
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(190) NOT NULL,
    password_hash VARCHAR(100) NOT NULL,
    phone VARCHAR(30) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id),
    UNIQUE KEY uq_users_email (email)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  // 2. students — owns the internship section (regular | extension)
  `CREATE TABLE IF NOT EXISTS students (
    student_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id INT UNSIGNED NOT NULL,
    university_id VARCHAR(30) NOT NULL,
    department ${DEPARTMENT_ENUM} NOT NULL,
    section ${SECTION_ENUM} NOT NULL DEFAULT 'regular',
    year_of_study TINYINT UNSIGNED NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (student_id),
    UNIQUE KEY uq_students_user (user_id),
    UNIQUE KEY uq_students_university_id (university_id),
    CONSTRAINT fk_students_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  // 3. companies (coordinator approval workflow)
  `CREATE TABLE IF NOT EXISTS companies (
    company_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id INT UNSIGNED NOT NULL,
    company_name VARCHAR(190) NOT NULL,
    description TEXT NULL,
    contact_person VARCHAR(150) NULL,
    contact_phone VARCHAR(30) NULL,
    address VARCHAR(255) NULL,
    status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (company_id),
    UNIQUE KEY uq_companies_user (user_id),
    CONSTRAINT fk_companies_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  // 4. supervisors — may belong to a company (company_id) and carry a position
  `CREATE TABLE IF NOT EXISTS supervisors (
    supervisor_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id INT UNSIGNED NOT NULL,
    department ${DEPARTMENT_ENUM} NULL,
    company_id INT UNSIGNED NULL,
    workplace VARCHAR(190) NULL,
    position VARCHAR(150) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (supervisor_id),
    UNIQUE KEY uq_supervisors_user (user_id),
    CONSTRAINT fk_supervisors_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    CONSTRAINT fk_supervisors_company FOREIGN KEY (company_id) REFERENCES companies(company_id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  // 5. internship_postings
  `CREATE TABLE IF NOT EXISTS internship_postings (
    posting_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    company_id INT UNSIGNED NOT NULL,
    title VARCHAR(190) NOT NULL,
    description TEXT NULL,
    location VARCHAR(190) NULL,
    department ${DEPARTMENT_ENUM} NULL,
    positions INT UNSIGNED NOT NULL DEFAULT 1,
    deadline DATE NULL,
    is_open BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (posting_id),
    CONSTRAINT chk_postings_positions CHECK (positions >= 1),
    CONSTRAINT fk_postings_company FOREIGN KEY (company_id) REFERENCES companies(company_id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  // 6. applications — one application per student per posting (BR-13)
  `CREATE TABLE IF NOT EXISTS applications (
    application_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    posting_id INT UNSIGNED NOT NULL,
    student_id INT UNSIGNED NOT NULL,
    status ENUM('pending','accepted','rejected') NOT NULL DEFAULT 'pending',
    message TEXT NULL,
    applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (application_id),
    UNIQUE KEY uq_applications_posting_student (posting_id, student_id),
    CONSTRAINT fk_applications_posting FOREIGN KEY (posting_id) REFERENCES internship_postings(posting_id) ON DELETE CASCADE,
    CONSTRAINT fk_applications_student FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  // 7. internships — application_id/company_id nullable (self-found path);
  //    status maintained by workflows, but completion is COMPUTED from
  //    approved reports + submitted evaluation. NO final_grade column.
  `CREATE TABLE IF NOT EXISTS internships (
    internship_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    application_id INT UNSIGNED NULL,
    student_id INT UNSIGNED NOT NULL,
    company_id INT UNSIGNED NULL,
    company_name VARCHAR(190) NULL,
    supervisor_id INT UNSIGNED NULL,
    start_date DATE NOT NULL,
    end_date DATE NULL,
    status ENUM('not_started','active','evaluation_pending','complete','incomplete') NOT NULL DEFAULT 'active',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (internship_id),
    CONSTRAINT fk_internships_application FOREIGN KEY (application_id) REFERENCES applications(application_id) ON DELETE SET NULL,
    CONSTRAINT fk_internships_student FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE CASCADE,
    CONSTRAINT fk_internships_company FOREIGN KEY (company_id) REFERENCES companies(company_id) ON DELETE SET NULL,
    CONSTRAINT fk_internships_supervisor FOREIGN KEY (supervisor_id) REFERENCES supervisors(supervisor_id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  // 8. biweekly_reports — 7 named OF/CIU/004 hour-category columns that must
  //    sum to h1 + h2; overdue is NEVER a status value, it is computed
  //    (due_date + 5 days).
  `CREATE TABLE IF NOT EXISTS biweekly_reports (
    report_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    internship_id INT UNSIGNED NOT NULL,
    report_number TINYINT UNSIGNED NOT NULL,
    week1_activities TEXT NULL,
    week2_activities TEXT NULL,
    daily_hours_json JSON NULL COMMENT 'submitted hours_per_day[10] snapshot',
    h1 SMALLINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'hours logged in week 1',
    h2 SMALLINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'hours logged in week 2',
    observing_hrs SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    planning_hrs SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    assisting_hrs SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    heading_hrs SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    admin_hrs SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    meeting_hrs SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    misc_hrs SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    misc_description TEXT NULL,
    reflection TEXT NULL,
    meetings_and_readings TEXT NULL,
    course_feedback TEXT NULL,
    supervisor_feedback TEXT NULL,
    due_date DATE NOT NULL,
    status ENUM('not_submitted','pending','approved','rejected') NOT NULL DEFAULT 'not_submitted',
    submitted_at TIMESTAMP NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (report_id),
    UNIQUE KEY uq_reports_internship_number (internship_id, report_number),
    CONSTRAINT chk_reports_number CHECK (report_number BETWEEN 1 AND 4),
    CONSTRAINT chk_reports_hours_sum CHECK (
      observing_hrs + planning_hrs + assisting_hrs + heading_hrs
      + admin_hrs + meeting_hrs + misc_hrs = h1 + h2
    ),
    CONSTRAINT fk_reports_internship FOREIGN KEY (internship_id) REFERENCES internships(internship_id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  // 9. evaluations — 23 appraisal areas, each 1..5 or NULL
  `CREATE TABLE IF NOT EXISTS evaluations (
    evaluation_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    internship_id INT UNSIGNED NOT NULL,
    supervisor_id INT UNSIGNED NULL,
    period_from DATE NOT NULL,
    period_to DATE NOT NULL,
    area_01_appearance TINYINT NULL,
    area_02_initiative_resourcefulness TINYINT NULL,
    area_03_emotional_stability TINYINT NULL,
    area_04_responsibility_dependability TINYINT NULL,
    area_05_interpersonal_relations TINYINT NULL,
    area_06_constructive_criticism TINYINT NULL,
    area_07_attitude TINYINT NULL,
    area_08_cooperativeness TINYINT NULL,
    area_09_intellectual_flexibility TINYINT NULL,
    area_10_creativity_innovation TINYINT NULL,
    area_11_judgment TINYINT NULL,
    area_12_ability_to_analyze_problems TINYINT NULL,
    area_13_planning_organizing TINYINT NULL,
    area_14_written_communication TINYINT NULL,
    area_15_public_relations TINYINT NULL,
    area_16_oral_communication TINYINT NULL,
    area_17_leadership TINYINT NULL,
    area_18_time_management TINYINT NULL,
    area_19_knowledge_subject_matter TINYINT NULL,
    area_20_precision_detail TINYINT NULL,
    area_21_rules_regulations TINYINT NULL,
    area_22_integrity_ethics TINYINT NULL,
    area_23_overall_performance TINYINT NULL,
    areas_of_strength TEXT NULL,
    areas_to_improve TEXT NULL,
    submitted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (evaluation_id),
    UNIQUE KEY uq_evaluations_internship (internship_id),
    CONSTRAINT fk_evaluations_internship FOREIGN KEY (internship_id) REFERENCES internships(internship_id) ON DELETE CASCADE,
    CONSTRAINT fk_evaluations_supervisor FOREIGN KEY (supervisor_id) REFERENCES supervisors(supervisor_id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  // 10. notifications
  `CREATE TABLE IF NOT EXISTS notifications (
    notification_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id INT UNSIGNED NOT NULL,
    type ENUM('overdue_reminder','report_approved','report_rejected','eval_reminder') NOT NULL,
    title VARCHAR(190) NOT NULL,
    message TEXT NOT NULL,
    status ENUM('sent','queued','failed') NOT NULL DEFAULT 'sent',
    sent_at DATETIME NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (notification_id),
    CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
];

// Additive/idempotent alignment ALTERs for databases created by earlier
// slices. Each statement is tolerated when the column/constraint it touches
// already exists (or the legacy column is already gone).
const ALIGNMENT_ALTERS = [
  // biweekly_reports: hours_1..7 -> named category columns
  'ALTER TABLE biweekly_reports RENAME COLUMN hours_1 TO observing_hrs',
  'ALTER TABLE biweekly_reports RENAME COLUMN hours_2 TO planning_hrs',
  'ALTER TABLE biweekly_reports RENAME COLUMN hours_3 TO assisting_hrs',
  'ALTER TABLE biweekly_reports RENAME COLUMN hours_4 TO heading_hrs',
  'ALTER TABLE biweekly_reports RENAME COLUMN hours_5 TO admin_hrs',
  'ALTER TABLE biweekly_reports RENAME COLUMN hours_6 TO meeting_hrs',
  'ALTER TABLE biweekly_reports RENAME COLUMN hours_7 TO misc_hrs',
  'ALTER TABLE biweekly_reports DROP CONSTRAINT chk_reports_hours_sum',
  `ALTER TABLE biweekly_reports ADD CONSTRAINT chk_reports_hours_sum CHECK (
     observing_hrs + planning_hrs + assisting_hrs + heading_hrs
     + admin_hrs + meeting_hrs + misc_hrs = h1 + h2
   )`,
  // internships: drop duplicated section/track column; nullable company;
  // self-found company_name + workflow status
  'ALTER TABLE internships DROP COLUMN track',
  'ALTER TABLE internships MODIFY company_id INT UNSIGNED NULL',
  'ALTER TABLE internships ADD COLUMN company_name VARCHAR(190) NULL AFTER company_id',
  `ALTER TABLE internships ADD COLUMN status ENUM('active','completed') NOT NULL DEFAULT 'active' AFTER end_date`,
  // students: section (regular/extension) + year
  `ALTER TABLE students ADD COLUMN section ENUM('regular','extension') NOT NULL DEFAULT 'regular' AFTER department`,
  'ALTER TABLE students ADD COLUMN year_of_study TINYINT UNSIGNED NULL AFTER section',
  // supervisors: company link + position; department becomes optional
  'ALTER TABLE supervisors MODIFY department ' + DEPARTMENT_ENUM + ' NULL',
  'ALTER TABLE supervisors ADD COLUMN company_id INT UNSIGNED NULL AFTER department',
  'ALTER TABLE supervisors ADD COLUMN position VARCHAR(150) NULL AFTER workplace',
  // NOTE: fk_supervisors_company is already declared in the CREATE TABLE above.
  // This ALTER is kept for databases created before that change, and tolerated
  // by ER_FK_DUP_NAME / ER_DUP_KEYNAME when already present.
  'ALTER TABLE supervisors ADD CONSTRAINT fk_supervisors_company FOREIGN KEY (company_id) REFERENCES companies(company_id) ON DELETE SET NULL',
  // companies: profile description
  'ALTER TABLE companies ADD COLUMN description TEXT NULL AFTER company_name',
  // postings: positions count
  'ALTER TABLE internship_postings ADD COLUMN positions INT UNSIGNED NOT NULL DEFAULT 1 AFTER department',
  'ALTER TABLE internship_postings ADD CONSTRAINT chk_postings_positions CHECK (positions >= 1)',
  // applications: student free-text message on apply
  'ALTER TABLE applications ADD COLUMN message TEXT NULL AFTER status',

  // internships: SDD Table 3.8 status lifecycle ('complete', not 'completed')
  `ALTER TABLE internships MODIFY status ENUM('not_started','active','evaluation_pending','complete','incomplete') NOT NULL DEFAULT 'active'`,

  // biweekly_reports: week activity narratives + supervisor review feedback
  'ALTER TABLE biweekly_reports ADD COLUMN week1_activities TEXT NULL AFTER report_number',
  'ALTER TABLE biweekly_reports ADD COLUMN week2_activities TEXT NULL AFTER week1_activities',
  'ALTER TABLE biweekly_reports ADD COLUMN daily_hours_json JSON NULL AFTER week2_activities',
  'ALTER TABLE biweekly_reports ADD COLUMN supervisor_feedback TEXT NULL AFTER course_feedback',

  // evaluations: rename legacy area columns to the SDD Table 3.10 names
  'ALTER TABLE evaluations RENAME COLUMN area_02_punctuality TO area_02_initiative_resourcefulness',
  'ALTER TABLE evaluations RENAME COLUMN area_03_attendance TO area_03_emotional_stability',
  'ALTER TABLE evaluations RENAME COLUMN area_04_initiative TO area_04_responsibility_dependability',
  'ALTER TABLE evaluations RENAME COLUMN area_05_attitude TO area_05_interpersonal_relations',
  'ALTER TABLE evaluations RENAME COLUMN area_06_dependability TO area_06_constructive_criticism',
  'ALTER TABLE evaluations RENAME COLUMN area_07_cooperation TO area_07_attitude',
  'ALTER TABLE evaluations RENAME COLUMN area_08_verbal_communication TO area_08_cooperativeness',
  'ALTER TABLE evaluations RENAME COLUMN area_09_written_communication TO area_09_intellectual_flexibility',
  'ALTER TABLE evaluations RENAME COLUMN area_10_interpersonal_skills TO area_10_creativity_innovation',
  'ALTER TABLE evaluations RENAME COLUMN area_11_professional_conduct TO area_11_judgment',
  'ALTER TABLE evaluations RENAME COLUMN area_12_ethics TO area_12_ability_to_analyze_problems',
  'ALTER TABLE evaluations RENAME COLUMN area_13_confidentiality TO area_13_planning_organizing',
  'ALTER TABLE evaluations RENAME COLUMN area_14_adaptability TO area_14_written_communication',
  'ALTER TABLE evaluations RENAME COLUMN area_15_problem_solving TO area_15_public_relations',
  'ALTER TABLE evaluations RENAME COLUMN area_16_decision_making TO area_16_oral_communication',
  'ALTER TABLE evaluations RENAME COLUMN area_17_planning_organizing TO area_17_leadership',
  'ALTER TABLE evaluations RENAME COLUMN area_19_quality_of_work TO area_19_knowledge_subject_matter',
  'ALTER TABLE evaluations RENAME COLUMN area_20_quantity_of_work TO area_20_precision_detail',
  'ALTER TABLE evaluations RENAME COLUMN area_21_technical_skills TO area_21_rules_regulations',
  'ALTER TABLE evaluations RENAME COLUMN area_22_knowledge_application TO area_22_integrity_ethics',

  // notifications: delivery status for best-effort rows + send timestamp
  `ALTER TABLE notifications ADD COLUMN status ENUM('sent','queued','failed') NOT NULL DEFAULT 'sent' AFTER message`,
  'ALTER TABLE notifications ADD COLUMN sent_at DATETIME NULL AFTER status',
];

// Column-level CHECK (1..5) constraints for the 23 appraisal areas (SDD
// Table 3.10 names), added idempotently after the evaluations table exists.
const AREA_CHECKS = APPRAISAL_AREAS.map(
  (col) =>
    `ALTER TABLE evaluations ADD CONSTRAINT chk_eval_${col} CHECK (${col} IS NULL OR ${col} BETWEEN 1 AND 5)`
);

const TOLERATED_CODES = new Set([
  'ER_DUP_FIELDNAME',              // 1060 column already exists
  'ER_DUP_KEYNAME',                // 1061 index / constraint name already exists
  'ER_CANT_DROP_FIELD_OR_KEY',     // 1091 legacy column/constraint already gone
  'ER_FK_DUP_NAME',                // 1826 FK constraint name already exists
  'ER_CHECK_CONSTRAINT_DUP_NAME',  // 3822 CHECK constraint name already exists
  'ER_BAD_FIELD_ERROR',            // rename source column already migrated
]);

async function runMigrations() {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (const sql of STATEMENTS) {
      await conn.query(sql);
    }
    for (const sql of [...ALIGNMENT_ALTERS, ...AREA_CHECKS]) {
      try {
        await conn.query(sql);
      } catch (err) {
        if (!TOLERATED_CODES.has(err.code)) throw err;
      }
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// Allow `npm run migrate` (node db/migrate.js) as well as programmatic use.
const invokedDirectly =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  runMigrations()
    .then(() => {
      console.log('Migrations applied: 10 tables verified.');
      return pool.end();
    })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Migration failed:', err.code || err.message);
      process.exit(1);
    });
}

export default runMigrations;

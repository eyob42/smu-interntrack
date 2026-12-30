import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pool from './pool.js';

const DEPARTMENT_ENUM = `ENUM('Accounting','Marketing Management','Management','Informatics','THM','Economics')`;

// Idempotent schema bootstrap for all 10 tables.
// NOTE: there is deliberately NO final_grade column anywhere.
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

  // 2. students
  `CREATE TABLE IF NOT EXISTS students (
    student_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id INT UNSIGNED NOT NULL,
    university_id VARCHAR(30) NOT NULL,
    department ${DEPARTMENT_ENUM} NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (student_id),
    UNIQUE KEY uq_students_user (user_id),
    UNIQUE KEY uq_students_university_id (university_id),
    CONSTRAINT fk_students_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  // 3. supervisors
  `CREATE TABLE IF NOT EXISTS supervisors (
    supervisor_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id INT UNSIGNED NOT NULL,
    department ${DEPARTMENT_ENUM} NOT NULL,
    workplace VARCHAR(190) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (supervisor_id),
    UNIQUE KEY uq_supervisors_user (user_id),
    CONSTRAINT fk_supervisors_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  // 4. companies (coordinator approval workflow)
  `CREATE TABLE IF NOT EXISTS companies (
    company_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id INT UNSIGNED NOT NULL,
    company_name VARCHAR(190) NOT NULL,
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

  // 5. internship_postings
  `CREATE TABLE IF NOT EXISTS internship_postings (
    posting_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    company_id INT UNSIGNED NOT NULL,
    title VARCHAR(190) NOT NULL,
    description TEXT NULL,
    location VARCHAR(190) NULL,
    department ${DEPARTMENT_ENUM} NULL,
    deadline DATE NULL,
    is_open BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (posting_id),
    CONSTRAINT fk_postings_company FOREIGN KEY (company_id) REFERENCES companies(company_id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  // 6. applications
  `CREATE TABLE IF NOT EXISTS applications (
    application_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    posting_id INT UNSIGNED NOT NULL,
    student_id INT UNSIGNED NOT NULL,
    status ENUM('pending','accepted','rejected') NOT NULL DEFAULT 'pending',
    applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (application_id),
    UNIQUE KEY uq_applications_posting_student (posting_id, student_id),
    CONSTRAINT fk_applications_posting FOREIGN KEY (posting_id) REFERENCES internship_postings(posting_id) ON DELETE CASCADE,
    CONSTRAINT fk_applications_student FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  // 7. internships (application_id nullable; NO final_grade column)
  `CREATE TABLE IF NOT EXISTS internships (
    internship_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    application_id INT UNSIGNED NULL,
    student_id INT UNSIGNED NOT NULL,
    company_id INT UNSIGNED NOT NULL,
    supervisor_id INT UNSIGNED NULL,
    track ENUM('regular','extension') NOT NULL DEFAULT 'regular',
    start_date DATE NOT NULL,
    end_date DATE NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (internship_id),
    CONSTRAINT fk_internships_application FOREIGN KEY (application_id) REFERENCES applications(application_id) ON DELETE SET NULL,
    CONSTRAINT fk_internships_student FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE CASCADE,
    CONSTRAINT fk_internships_company FOREIGN KEY (company_id) REFERENCES companies(company_id) ON DELETE CASCADE,
    CONSTRAINT fk_internships_supervisor FOREIGN KEY (supervisor_id) REFERENCES supervisors(supervisor_id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  // 8. biweekly_reports — 7 OF/CIU/004 hour columns summing to h1 + h2;
  //    overdue is NEVER a status value, it is computed (due_date + 5 days).
  `CREATE TABLE IF NOT EXISTS biweekly_reports (
    report_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    internship_id INT UNSIGNED NOT NULL,
    report_number TINYINT UNSIGNED NOT NULL,
    h1 SMALLINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'hours logged in week 1',
    h2 SMALLINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'hours logged in week 2',
    hours_1 SMALLINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'OF/CIU/004 hour category 1',
    hours_2 SMALLINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'OF/CIU/004 hour category 2',
    hours_3 SMALLINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'OF/CIU/004 hour category 3',
    hours_4 SMALLINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'OF/CIU/004 hour category 4',
    hours_5 SMALLINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'OF/CIU/004 hour category 5',
    hours_6 SMALLINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'OF/CIU/004 hour category 6',
    hours_7 SMALLINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'OF/CIU/004 hour category 7',
    misc_description TEXT NULL,
    reflection TEXT NULL COMMENT 'narrative field',
    meetings_and_readings TEXT NULL COMMENT 'narrative field',
    course_feedback TEXT NULL COMMENT 'narrative field',
    due_date DATE NOT NULL,
    status ENUM('not_submitted','pending','approved','rejected') NOT NULL DEFAULT 'not_submitted',
    submitted_at TIMESTAMP NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (report_id),
    UNIQUE KEY uq_reports_internship_number (internship_id, report_number),
    CONSTRAINT chk_reports_number CHECK (report_number BETWEEN 1 AND 4),
    CONSTRAINT chk_reports_hours_sum CHECK (hours_1 + hours_2 + hours_3 + hours_4 + hours_5 + hours_6 + hours_7 = h1 + h2),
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
    area_02_punctuality TINYINT NULL,
    area_03_attendance TINYINT NULL,
    area_04_initiative TINYINT NULL,
    area_05_attitude TINYINT NULL,
    area_06_dependability TINYINT NULL,
    area_07_cooperation TINYINT NULL,
    area_08_verbal_communication TINYINT NULL,
    area_09_written_communication TINYINT NULL,
    area_10_interpersonal_skills TINYINT NULL,
    area_11_professional_conduct TINYINT NULL,
    area_12_ethics TINYINT NULL,
    area_13_confidentiality TINYINT NULL,
    area_14_adaptability TINYINT NULL,
    area_15_problem_solving TINYINT NULL,
    area_16_decision_making TINYINT NULL,
    area_17_planning_organizing TINYINT NULL,
    area_18_time_management TINYINT NULL,
    area_19_quality_of_work TINYINT NULL,
    area_20_quantity_of_work TINYINT NULL,
    area_21_technical_skills TINYINT NULL,
    area_22_knowledge_application TINYINT NULL,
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
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (notification_id),
    CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
];

// Column-level CHECK (1..5) constraints for the 23 appraisal areas, added
// idempotently after the evaluations table exists.
const AREA_CHECKS = [
  'area_01_appearance',
  'area_02_punctuality',
  'area_03_attendance',
  'area_04_initiative',
  'area_05_attitude',
  'area_06_dependability',
  'area_07_cooperation',
  'area_08_verbal_communication',
  'area_09_written_communication',
  'area_10_interpersonal_skills',
  'area_11_professional_conduct',
  'area_12_ethics',
  'area_13_confidentiality',
  'area_14_adaptability',
  'area_15_problem_solving',
  'area_16_decision_making',
  'area_17_planning_organizing',
  'area_18_time_management',
  'area_19_quality_of_work',
  'area_20_quantity_of_work',
  'area_21_technical_skills',
  'area_22_knowledge_application',
  'area_23_overall_performance',
].map(
  (col) =>
    `ALTER TABLE evaluations ADD CONSTRAINT chk_eval_${col} CHECK (${col} IS NULL OR ${col} BETWEEN 1 AND 5)`
);

async function runMigrations() {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (const sql of STATEMENTS) {
      await conn.query(sql);
    }
    // Add area CHECK constraints if missing (idempotent best-effort).
    for (const sql of AREA_CHECKS) {
      try {
        await conn.query(sql);
      } catch (err) {
        if (err.code !== 'ER_DUP_KEYNAME' && err.code !== 'ER_DUP_FIELDNAME') throw err;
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

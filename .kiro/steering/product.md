# Product Context — SMU InternTrack

SMU InternTrack manages the full internship lifecycle for four roles: **student**, **company**, **supervisor**, and **coordinator**.

## Internship sections

The internship section (`regular` | `extension`) is stored **only on `students.section`** and is always read from the database via `JOIN students`. The `internships` table never duplicates it. Compute hour targets from that section:

- **regular**: 8 hours/day. Hour targets per report are 40/40/80 per biweekly period (80/160/240/320 cumulative across reports 1–4).
- **extension**: 4 hours/day. Hour targets per report are 20/20/40 per biweekly period (40/80/120/160 cumulative across reports 1–4).

## Departments

Students and supervisors belong to one of exactly these departments, stored as a MySQL ENUM:

`('Accounting', 'Marketing Management', 'Management', 'Informatics', 'THM', 'Economics')`

## Biweekly reports

Each report stores 7 named hour-category columns — `observing_hrs`, `planning_hrs`, `assisting_hrs`, `heading_hrs`, `admin_hrs`, `meeting_hrs`, `misc_hrs` (the OF/CIU/004 activity categories). The sum of these 7 columns must equal `h1 + h2` (the two weekly hour totals, enforced by a CHECK constraint). Reports also carry 3 narrative fields:

- `reflection`
- `meetings_and_readings`
- `course_feedback`

plus `misc_description`, `due_date`, and a report number. `(internship_id, report_number)` is UNIQUE — each internship has exactly reports 1–4.

Report status ENUM: `('not_submitted', 'pending', 'approved', 'rejected')`.

**Overdue is never stored in the status ENUM.** It is always computed at read time as `CURDATE() > DATE_ADD(due_date, INTERVAL 5 DAY)`. A node-cron job runs daily at 08:00 server time (`0 8 * * *`) to email overdue students an `overdue_reminder`, logging one notification row per report per day (`status='sent'` or `'failed'`, `sent_at=NOW()`).

## Company approval

Companies register with `status = 'pending'` (ENUM `'pending' | 'approved' | 'rejected'`) and must be approved by a coordinator before acting as companies.

## Supervisor evaluations

Evaluations cover exactly 23 appraisal areas (`TINYINT NULL` constrained to values 1–5, `null` meaning NA), plus narrative fields `areas_of_strength` and `areas_to_improve`, and a `period_from` / `period_to` range. The authoritative area column names (SDD Table 3.10) live in `server/config/appraisalAreas.js` — from `area_01_appearance` through `area_23_overall_performance` — and the DB columns match them exactly.

## Completion

An internship is complete when its 4 biweekly reports are all approved **and** the supervisor evaluation has been submitted. The `internships.status` column follows the lifecycle `not_started | active | evaluation_pending | complete | incomplete` (note: `complete`, never `completed`), and progress is computed from approved report hours against the section's track rule — never from a stored grade.

## Never implemented

There is **no `final_grade` column anywhere** in the schema or API. Do not add one.

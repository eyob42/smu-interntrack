# Implementation Structure

Backend-first delivery, one feature branch per slice, in this order:

1. `feat/be-1-auth` — DB pool, migrations for all 10 tables, JWT cookie auth middleware, register/login/logout/me (`server/` only)
2. `feat/be-2-postings` — company internship postings + student applications
3. `feat/be-3-reports` — internships, biweekly reports (4 per internship), approval flow, notifications
4. `feat/be-4-evaluations` — supervisor evaluations (23 appraisal areas), completion status
5. `feat/be-5-dashboard-cron` — dashboards/aggregates, nodemailer emails, node-cron overdue/reminder jobs

Only after all backend slices are done, implement the `client/` portals (student, company, supervisor, coordinator) on React + Vite + Tailwind v4 + shadcn/ui.

Rules:

- During backend slices, never modify anything inside `client/`.
- Keep migrations idempotent (`CREATE TABLE IF NOT EXISTS`, additive `ALTER`s only).
- Never add a `final_grade` column.

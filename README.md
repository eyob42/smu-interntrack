# SMU InternTrack

Full-stack internship management system for **St. Mary's University** (SMU).  
Four roles: **student**, **company**, **supervisor**, **coordinator**.

| Layer  | Stack |
|--------|-------|
| Client | React 19 + Vite 8 + Tailwind CSS v4 + shadcn/ui (base-nova) |
| Server | Node.js + Express 5 (ES modules) + mysql2/promise + bcrypt + JWT |
| DB     | MySQL 8.0 (10 tables, no `final_grade` column anywhere) |
| Deploy | Netlify (client) → Railway (server + MySQL) |

---

## Local development

### Prerequisites

- Node.js 20 or later
- MySQL 8.0 running locally (or a Railway dev database)

### 1 — Server setup

```bash
cd server
cp ../.env.example .env          # or server/.env if running from root
# Fill in DB_*, JWT_SECRET, EMAIL_*, SEED_COORDINATOR_* in .env
npm install
npm run migrate                  # idempotent: creates / aligns the 10 tables
npm run seed                     # creates the first coordinator account (safe to re-run)
npm run dev                      # starts on PORT (default 4000, set PORT=5000 to match Vite proxy)
```

> `npm run dev` uses `node --watch server.js`. Set `PORT=5000` so the Vite proxy (`/api` → `http://localhost:5000`) works without extra config.

### 2 — Client setup

```bash
cd client
# NODE_ENV must be development so devDependencies (@vitejs/plugin-react) are installed.
NODE_ENV=development npm install
NODE_ENV=development npm run dev  # Vite dev server on http://localhost:5173
```

The Vite proxy in `vite.config.js` forwards `GET/POST /api/*` to `http://localhost:5000`, keeping the `smu_token` HttpOnly cookie same-origin during local development.

---

## Environment variables (server/.env)

Copy `server/.env.example` and fill in every value before starting.

| Variable | Required | Description |
|---|---|---|
| `DB_HOST` | ✅ | MySQL host (e.g. `localhost` or Railway host) |
| `DB_PORT` | — | MySQL port (default `3306`) |
| `DB_USER` | ✅ | MySQL username |
| `DB_PASS` | ✅ | MySQL password |
| `DB_NAME` | ✅ | Database name |
| `JWT_SECRET` | ✅ | Random secret (≥ 32 chars) for signing JWTs |
| `EMAIL_USER` | ✅ | Gmail address for outbound emails |
| `EMAIL_PASS` | ✅ | Gmail app password |
| `SEED_COORDINATOR_NAME` | (seed only) | Full name for the initial coordinator account |
| `SEED_COORDINATOR_EMAIL` | (seed only) | Login email for the initial coordinator |
| `SEED_COORDINATOR_PASSWORD` | (seed only) | Temporary password (hashed, never stored plain) |
| `PORT` | — | HTTP port (default `4000`) |
| `NODE_ENV` | — | `production` enables `Secure` on the JWT cookie |
| `DISABLE_CRON` | — | Set to `1` to skip the 08:00 overdue-reminder job |

---

## Production deployment

### Railway — server + MySQL

1. Create a Railway project with a **MySQL 8.0** database plugin.
2. Add the server directory as a service, set the start command to `npm start`.
3. Copy all required env vars from the table above into the Railway service's variable panel.  
   Set `NODE_ENV=production` so the JWT cookie gets the `Secure` flag.
4. After the first deploy, run the one-off seed command from the Railway CLI or the service shell:
   ```
   npm run migrate && npm run seed
   ```
5. Note the Railway public URL (e.g. `https://smu-interntrack-api.railway.app`).

### Netlify — client

1. Set the **base directory** to `client/`, **build command** to `npm run build`, and **publish directory** to `client/dist`.
2. Open `client/netlify.toml` and replace `REPLACE_WITH_RAILWAY_URL` with your actual Railway URL:
   ```toml
   [[redirects]]
     from = "/api/*"
     to   = "https://smu-interntrack-api.railway.app/api/:splat"
     status = 200
     force  = true
   ```
   The `/api/*` → Railway rewrite keeps the `smu_token` HttpOnly cookie same-origin in production (a cross-origin `Set-Cookie` from Railway would be blocked as a third-party cookie).
3. The second redirect rule (`/* → /index.html`) handles React Router's client-side navigation.
4. Deploy; Netlify picks up `client/netlify.toml` automatically.

---

## npm scripts

### server/

| Script | What it does |
|---|---|
| `npm start` | `node server.js` (production) |
| `npm run dev` | `node --watch server.js` (development, restarts on change) |
| `npm run migrate` | Idempotent schema bootstrap for all 10 tables |
| `npm run seed` | Creates the first coordinator account (env-var driven, safe to re-run) |
| `npm test` | `node --test tests/*.test.js` (41 unit tests) |

### client/

| Script | What it does |
|---|---|
| `npm run dev` | Vite dev server with `/api` proxy to `localhost:5000` |
| `npm run build` | Production bundle to `client/dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run lint` | oxlint |

---

## Schema quick-reference

10 tables, all created by `npm run migrate` (idempotent `CREATE TABLE IF NOT EXISTS`):

`users` → `students` / `supervisors` / `companies` → `internship_postings` → `applications` → `internships` → `biweekly_reports` / `evaluations` → `notifications`

Key invariants (enforced at the DB and application layers):

- **No `final_grade` column anywhere.** Completion is derived from approved reports + submitted evaluation.
- **`students.section`** (`regular` | `extension`) is the sole owner of the internship track. All readers JOIN students to fetch it.
- **Overdue** is never stored. It is computed as `CURDATE() > DATE_ADD(due_date, INTERVAL 5 DAY)`.
- **`biweekly_reports.status`** ENUM: `not_submitted | pending | approved | rejected` only.
- **`internships.status`** lifecycle: `not_started → active → evaluation_pending → complete / incomplete`.

---

## Branches

| Branch | Contents |
|---|---|
| `feat/be-1-auth` | DB pool, all 10-table migration, JWT cookie auth, register/login/logout/me |
| `feat/be-2-placement` | Coordinator dashboard, company + posting CRUD, applications, self-found internships |
| `feat/be-3-reports` | Track rules, hour calculator, biweekly report submit/resubmit with 7-category sum CHECK |
| `feat/be-4-review-eval` | Supervisor report review (UC-07), 23-area appraisal (UC-08) |
| `feat/be-5-dashboard-cron` | Coordinator KPI dashboard, 08:00 overdue-reminder cron |
| `feat/fe-1-shell-auth` | App shell, navy/gold theme, AuthContext, login & register pages |
| `feat/fe-2-student-company` | Student reports/internships portal, company portal |
| `feat/fe-3-supervisor-coordinator` | Supervisor dashboard + appraisal form, coordinator dashboard, Netlify config, full audit |
| `feat/release-prep` | Seed script, README, production-readiness polish → merged to `main` |

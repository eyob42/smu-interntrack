# Tech Stack

## Client (built in later slices — do not touch during backend slices)

- React + Vite
- Tailwind CSS v4
- shadcn/ui (base-nova style)

## Server

- Node.js + Express, ES modules (`"type": "module"`)
- `mysql2/promise` connection pool for all queries
- `bcrypt` with 10 salt rounds for password hashing
- `jsonwebtoken` (24h expiry); token delivered as an `HttpOnly`, `SameSite=Lax` cookie named `smu_token` (`Secure` when `NODE_ENV === 'production'`)
- `express-validator` for request validation
- `nodemailer` for email
- `node-cron` for scheduled jobs

## Database

- MySQL 8.0
- Exactly 10 tables: `users`, `students`, `supervisors`, `companies`, `internship_postings`, `applications`, `internships`, `biweekly_reports`, `evaluations`, `notifications`

## Deployment

- Client on Netlify with a `/api/*` rewrite proxying to the Railway-hosted server.

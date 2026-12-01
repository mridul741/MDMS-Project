# MDMS — Meter Data Management System

A multi-role Meter Data Management System built with **React 19**, **TypeScript**, **Vite**, **React Router**, **Recharts**, and **JSON Server**.

## Roles & Areas

- **End-User (`/user/*`):** View electricity consumption charts (Day / Week / Month / Year), browse server-paginated bills, download/print bill PDFs, manage profile/password/notification preferences, and view/mark notifications.
- **Zone Admin (`/zone/*`):** Manage meters, customers, alerts, reports, and settings strictly scoped to the logged-in administrator's assigned zone.
- **Enterprise Admin (`/enterprise/*`):** Oversee all zones, meters, users & roles, audit logs, reports, and system-wide settings.

---

## Prerequisites

- **Node.js** v20+ (tested on Node v24)
- **npm** v10+

---

## Setup & Running Locally

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env` (never commit `.env` to Git):
   ```bash
   cp .env.example .env
   ```
   Set `VITE_GOOGLE_MAPS_API_KEY` in `.env` for the Enterprise Dashboard Google Map.

3. **Seed the Phase 2 database (`db.json`):**
   ```bash
   npm run seed:phase2
   ```
   This generates zones with coordinates, `bcryptjs`-hashed passwords, multi-month `hourlyReadings`, `zoneSettings`, `notifications`, `passwordResetTokens`, and `mails`.

4. **Start the JSON Server API (port `3000`):**
   ```bash
   npm run server
   ```

5. **Start the Vite Dev Server (port `5173`, proxies `/api` -> `http://localhost:3000`):**
   ```bash
   npm run dev
   ```

---

## Email Implementation (Option C: In-App Dev Mailbox)

Browser clients must never hold SMTP credentials. This project implements **Option C (Mail Preview)** via `src/shared/services/emailService.ts`:
- Outgoing emails (credentials on user/admin creation, and password reset links) are persisted to the `/mails` collection in `db.json`.
- View all sent emails at **`/dev/mailbox`** (`src/features/auth/pages/DevMailbox.tsx`).
- Clicking a reset link inside `/dev/mailbox` opens `/reset-password/:token` directly inside the application.
- Password reset tokens are stored in `/passwordResetTokens` with a **30-minute expiry** and **single-use** enforcement (`used: true` after reset).

---

## Demo Login Credentials

All seeded Phase 2 accounts use the password: **`Password@123`**

| Role | Status | Email | Scope |
| :--- | :--- | :--- | :--- |
| **End-User** | Active | `aarav@gmail.com` | Zone `Z001` (Mangalore) |
| **End-User** | Inactive | `vikram.rao9@example.com` | Blocked at login |
| **Zone Admin** | Active | `admin1@mdms.com` | Zone `Z001` (Mangalore) |
| **Zone Admin** | Active | `admin2@mdms.com` | Zone `Z002` (Udupi) |
| **Zone Admin** | Inactive | `admin3@mdms.com` | Blocked at login |
| **Enterprise Admin** | Active | `admin@mdms.com` | All zones |

---

## Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Vite development server |
| `npm run server` | Start JSON Server on port `3000` |
| `npm run seed:phase2` | Generate/reset Phase 2 `db.json` data |
| `npm run build` | Type-check (`tsc -b`) and build production bundle |
| `npm run lint` | Run ESLint across the repository |
| `npm run test:auth` | Run unit tests for directory authentication & session logic |
| `npm run test:charts` | Run unit tests for pure Day/Week/Month/Year chart aggregators |

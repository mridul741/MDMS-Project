# MDMS — Meter Data Management System

A multi-role Meter Data Management System built with **React 19**, **TypeScript**, **Vite**, **React Router**, **Recharts**, and an **ASP.NET Core (.NET 10) + Entity Framework Core + PostgreSQL** backend (`Backend/`).

## Roles & Areas

- **End-User (`/user/*`):** View electricity consumption charts (Day / Week / Month / Year), browse server-paginated bills, download/print bill PDFs, manage profile/password/notification preferences, and view/mark notifications.
- **Zone Admin (`/zone/*`):** Manage meters, customers, alerts, reports, and settings strictly scoped to the logged-in administrator's assigned zone.
- **Enterprise Admin (`/enterprise/*`):** Oversee all zones, meters, users & roles, audit logs, reports, and system-wide settings.

---

## Prerequisites

- **Node.js** v20+ and **npm** v10+
- **.NET 10 SDK**
- **PostgreSQL** (running locally on port `5432`)

---

## Setup & Running Locally

### 1. Configure PostgreSQL & Start the .NET Backend (`http://localhost:5010`)
1. Copy the example development settings file (never commit `appsettings.Development.json` to Git):
   ```powershell
   Copy-Item Backend\MDMS.API\appsettings.Development.example.json Backend\MDMS.API\appsettings.Development.json
   ```
2. Edit `Backend\MDMS.API\appsettings.Development.json` and set `ConnectionStrings:DefaultConnection` to your PostgreSQL instance:
   ```json
   "ConnectionStrings": {
     "DefaultConnection": "Host=localhost;Port=5432;Database=mdms_dev;Username=postgres;Password=YOUR_PASSWORD"
   }
   ```
3. Run the .NET Web API (automatically runs EF Core migrations and seeds PostgreSQL in Development):
   ```powershell
   dotnet run --project Backend\MDMS.API
   ```
   Swagger UI is available at **`http://localhost:5010/swagger/index.html`**.

### 2. Configure & Start the React Frontend (`http://localhost:5173`)
1. Copy `.env.example` to `.env` (never commit `.env` to Git):
   ```powershell
   Copy-Item .env.example .env
   ```
   Set `VITE_GOOGLE_MAPS_API_KEY` in `.env` for the Enterprise Dashboard Google Map.
2. Install dependencies and start Vite (proxies `/api` -> `http://localhost:5010`):
   ```powershell
   npm install
   npm run dev
   ```

---

## Email Implementation (PostgreSQL Dev Mailbox)

Browser clients never hold SMTP credentials. Outgoing credentials and password reset emails are persisted in PostgreSQL (`MailMessages` table) via `Backend/MDMS.API/Controllers/MailsController.cs` and `AuthController.cs`:
- View all sent emails at **`/dev/mailbox`** (`src/features/auth/pages/DevMailbox.tsx`).
- Clicking a reset link inside `/dev/mailbox` opens `/reset-password/:token` directly inside the application.
- Password reset tokens are stored in PostgreSQL (`PasswordResetTokens`) with a **30-minute expiry** and **single-use** enforcement (`Used = true` after reset).

---

## Demo Login Credentials

All seeded PostgreSQL accounts use the password: **`Password@123`**

| Role | Email | Scope |
| :--- | :--- | :--- |
| **Enterprise Admin** | `enterprise.admin@mdms.local` | All zones |
| **Zone Admin** | `zone.north@mdms.local` | Assigned Zone 1 |
| **Zone Admin** | `zone.south@mdms.local` | Assigned Zone 2 |
| **Zone Admin** | `zone.east@mdms.local` | Assigned Zone 3 |
| **Zone Admin** | `zone.west@mdms.local` | Assigned Zone 4 |
| **End-User** | `customer01@mdms.local` | Customer 1 (`customer01`–`customer48`) |

---

## Available Scripts

| Command | Description |
| :--- | :--- |
| `dotnet run --project Backend\MDMS.API` | Start .NET 10 + PostgreSQL API on port `5010` |
| `dotnet build Backend\MDMS.Backend.slnx` | Build the .NET backend solution |
| `npm run dev` | Start Vite development server on port `5173` |
| `npm run build` | Type-check (`tsc -b`) and build production bundle |
| `npm run lint` | Run ESLint across the frontend |
| `npm run test:auth` | Run unit tests for directory authentication & session logic |
| `npm run test:charts` | Run unit tests for pure Day/Week/Month/Year chart aggregators |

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
2. Edit `Backend\MDMS.API\appsettings.Development.json` and configure:
   - `ConnectionStrings:DefaultConnection` → your PostgreSQL connection (`Host=localhost;Port=5432;Database=mdms_dev;Username=postgres;Password=YOUR_PASSWORD`)
   - `JwtSettings:SigningKey` → a secret string of **at least 32 characters**
   - `Cors:AllowedOrigins` → include `"http://localhost:5173"`
3. Run the .NET Web API (automatically runs EF Core migrations, seeds PostgreSQL data, and creates ASP.NET Identity logins in Development):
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

## Email Implementation (SMTP + Dev Mailbox)

Browser clients never hold SMTP credentials. The .NET Backend handles password-reset and credentials emails server-side via `SmtpSettings` (in `appsettings.Development.json` / User Secrets) and `FrontendCompatController` (`/api/mails`):
- View previewed outgoing emails at **`/dev/mailbox`** (`src/features/auth/pages/DevMailbox.tsx`).
- Password reset tokens are generated and validated server-side via ASP.NET Core Identity (`POST /api/auth/forgot-password`, `POST /api/auth/reset-password`).

## Billing & Payments

- Bills use the shared slab tariff: Rs 3.50 for the first 100 units, Rs 4.80 for units 101–200, Rs 6.00 above 200, Rs 50 fixed charge, and 5% electricity tax. Totals are rounded to two decimals.
- Bills are due on the 12th of the following month. The backend marks unpaid bills overdue and adds a flat Rs 25 fee; payment-due reminders are issued within three days of the due date.
- Bill payments use Razorpay Checkout in Test mode. The server calculates the amount, creates the Razorpay order, verifies the checkout signature, and confirms the captured payment with Razorpay before marking a bill paid. UPI, cards, and net banking are available; failed attempts are recorded and can be retried.
- In Development, the seeder adds clearly labeled `Demo (seeded)` payment-history entries to cover each month in the 12-month enterprise revenue chart. If a month has no existing paid demo bill, one bill for that month is marked paid for sample data. These records are simulated and do not represent real charges.
- Configure Razorpay Test Mode credentials locally with .NET User Secrets (never commit or share the Key Secret):
  ```powershell
  dotnet user-secrets set "Razorpay:KeyId" "rzp_test_YOUR_KEY_ID" --project Backend\MDMS.API
  dotnet user-secrets set "Razorpay:KeySecret" "YOUR_TEST_KEY_SECRET" --project Backend\MDMS.API
  ```
  Use the matching test Key ID in Checkout; the Key Secret remains backend-only. API request examples are in `Backend\MDMS.API\payments.http`.
- Email bill/payment reminders follow the customer's saved email preference. SMS is simulated and logged only for customers who opted in. In-app notifications remain available regardless of channel preferences.
- Customer bill details and downloadable bill PDFs show the charge breakdown and daily reading/consumption/cost reconciliation. Successful payments offer an immediate PDF receipt, which is also available in payment history.

---

## Demo Login Credentials

All seeded PostgreSQL Identity accounts use the password: **`Mdms@1234`**

| Role | Status | Email | Scope |
| :--- | :--- | :--- | :--- |
| **Enterprise Admin** | Active | `enterprise.admin@mdms.local` | All zones |
| **Zone Admin** | Active | `zone.north@mdms.local` | Assigned Zone 1 |
| **Zone Admin** | Active | `zone.south@mdms.local` | Assigned Zone 2 |
| **Zone Admin** | Active | `zone.east@mdms.local` | Assigned Zone 3 |
| **Zone Admin** | Active | `zone.west@mdms.local` | Assigned Zone 4 |
| **End-User** | Active | `customer01@mdms.local` | Customer 1 (`customer01`–`customer48`) |
| **End-User** | Deactivated | `customer24@mdms.local` | Blocked at login (testing) |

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
| `npm run test:billing` | Test tariff boundaries, bill generation, due dates, late fees, and duplicate generation |
| `npm run test:payment` | Test Razorpay order/checkout/verification, failure recording, retry, and duplicate prevention |
| `npm run test:phase3` | Run all Person 1 billing and payment tests |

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

### Self-hosted UI translation

Run the local LibreTranslate service for Kannada and Hindi translations:

```bash
docker compose -f docker-compose.translation.yml up -d
```

The app uses `http://localhost:5000` by default. To host the service elsewhere, set `VITE_TRANSLATION_API_URL` in `.env` to its base URL and restart Vite. The service must permit browser requests from the app's origin.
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

## Reading Simulator

`scripts/reading-simulator.mjs` streams live meter readings into the backend so dashboards, charts and alert rules have fresh data. It needs the .NET API running (step 1 above). It has no extra dependencies.

```powershell
npm run simulate                 # each active meter reports every 10–30 s
npm run simulate:fast            # demo preset: every 2–5 s, short outages
npm run simulate -- --help       # list every option
```

Press **Ctrl+C** to stop. Pending readings are uploaded and a summary is printed (readings accepted/rejected, per-zone counts, spikes, gaps, outages, kWh recorded). Press Ctrl+C a second time to force exit.

**How readings are generated**
- Readings are **cumulative register values** (kWh), like the seeded `SmartMeter-AMI` readings. Each new reading adds the energy used since the meter's previous reading, so the register keeps counting through gaps.
- Daily pattern in the configured time zone: low overnight, morning peak around 7–9am, evening peak around 6–10pm. Every reading gets ±8% random variation.
- Base load is stable per meter (about 8–16 kWh/day for residential). Commercial tariffs use ×3 and EV tariffs ×1.6.
- **Spikes:** 2% of readings use 3–5× the normal consumption (notes: `Simulated spike (4.2x)`).
- **Gaps:** 3% of cycles are skipped. In 0.5% of cycles the meter goes silent for 3–10 minutes.
- Inactive/deactivated meters are skipped. The meter list is refreshed every 60 s, so activating or deactivating a meter takes effect while the simulator runs.
- Rows are stored with `Source = "Simulator"` and 4-decimal precision (0.1 Wh), so short intervals are not rounded away.

**Configuration** (precedence: defaults < `--fast` < `SIM_*` environment variables < CLI flags)

| CLI flag | Environment variable | Default | Meaning |
| :--- | :--- | :--- | :--- |
| `--api-url` | `SIM_API_URL` | `http://localhost:5010/api` | Backend API base URL |
| `--ingest-key` | `SIM_INGEST_KEY` | `mdms-dev-ingest-key` | Sent as the `X-Ingest-Key` header |
| `--interval-min` / `--interval-max` | `SIM_INTERVAL_MIN_SEC` / `SIM_INTERVAL_MAX_SEC` | `10` / `30` | Seconds between readings, random per meter |
| `--flush` | `SIM_FLUSH_SEC` | `5` | Seconds between batch uploads (one log line each) |
| `--meter-refresh` | `SIM_METER_REFRESH_SEC` | `60` | Seconds between meter list refreshes |
| `--noise` | `SIM_NOISE` | `0.08` | Random variation (0.08 = ±8%) |
| `--spike-probability` | `SIM_SPIKE_PROBABILITY` | `0.02` | Chance a reading is a spike |
| `--spike-min` / `--spike-max` | `SIM_SPIKE_MIN_MULTIPLIER` / `SIM_SPIKE_MAX_MULTIPLIER` | `3` / `5` | Spike size |
| `--gap-probability` | `SIM_GAP_PROBABILITY` | `0.03` | Chance a meter skips one cycle |
| `--outage-probability` | `SIM_OUTAGE_PROBABILITY` | `0.005` | Chance a meter goes silent |
| `--outage-min` / `--outage-max` | `SIM_OUTAGE_MIN_MINUTES` / `SIM_OUTAGE_MAX_MINUTES` | `3` / `10` | Silent period in minutes |
| `--zones` | `SIM_ZONES` | all | Zone ids, e.g. `1,3` |
| `--meters` | `SIM_METERS` | all | Meter ids or numbers, e.g. `1,MTR-1002` |
| `--timezone` | `SIM_TIMEZONE` | `Asia/Kolkata` | Time zone for the daily pattern |
| `--verbose` | `SIM_VERBOSE` | off | Log every reading and skipped cycle |

`--fast` sets 2–5 s intervals, 2 s uploads, 20 s meter refresh and 1–3 minute outages.

**Example:** simulate only zones 1 and 2, with more spikes to exercise alert rules:

```powershell
npm run simulate:fast -- --zones=1,2 --spike-probability=0.05
# or with environment variables
$env:SIM_ZONES="1,2"; $env:SIM_SPIKE_PROBABILITY="0.05"; npm run simulate
```

Example output:

```text
MDMS reading simulator → http://localhost:5010/api
  every 2–5s per meter · upload every 2s · spikes 5.0% · gaps 3.0% · outages 2.0% (1–3 min) · pattern Asia/Kolkata
  33 active meters selected (zones 1,2); 3 inactive skipped; 66 meters total
[20:27:52]   MTR-1003 SPIKE 4.9x +0.0121 kWh → 1659.5221
[20:27:52]   MTR-1010 went silent for 2.8 min
[20:27:54] #3 sent 21 · ok 21 | spikes 1 · gaps 1 · new outages 1 · silent 2 | meters 33
```

**Live dashboards**
- The customer, Zone and Enterprise dashboards refresh live readings about every 10 s. They show a **Last synced** time in the Enterprise time zone/locale (Enterprise Settings). Zone totals and alerts refresh every 30 s.
- Polling uses `usePolling` (`src/shared/hooks/usePolling.ts`). It never overlaps requests, pauses while the browser tab is hidden, aborts the in-flight request when you leave the page, and keeps the last good data (the indicator turns amber) if a poll fails.
- `GET /api/hourlyReadings` returns **kWh per hour** (not raw register values) for a bounded window. Query params: `from`/`to` (ISO; default start of yesterday UTC → now; max 7 days), `zoneId`, `customerId`, `meterId`, `groupBy=zone`. Dashboards load the 2-day window once, then fetch only the current hour. Charts therefore stay at ≤ 24/7/5/12 points.
- `GET /api/readings/status` returns the latest reading time and how many active meters reported in the last 15 minutes, scoped to the caller's role.
- Today's chart bar comes from live readings. Earlier days come from the daily records, and daily records dated in the future are ignored.

**Ingestion API** (used by the simulator; works for real meter feeds too)
- `GET /api/readings/ingest/meters` returns every meter with its status, latest register value and last reading time.
- `POST /api/readings/ingest` with body `{ "readings": [{ "meterId": 1, "readingValue": 4130.1234, "timestamp": "2026-12-10T10:00:00Z", "source": "Simulator", "notes": "..." }] }` (max 500 per batch). Each reading is checked separately: it is rejected if the meter is missing or inactive, if its timestamp is not newer than the meter's latest reading or is in the future, or if its value is lower than the latest register value. The response lists `accepted`, `rejected` and per-item `rejections` with a `code`.
- Both endpoints need the `X-Ingest-Key` header, matched against `ReadingIngestion:ApiKey`. In Development, `mdms-dev-ingest-key` is accepted when no key is configured. Outside Development the endpoints return 503 until a key is set:
  ```powershell
  dotnet user-secrets set "ReadingIngestion:ApiKey" "YOUR_LONG_RANDOM_KEY" --project Backend\MDMS.API
  $env:SIM_INGEST_KEY="YOUR_LONG_RANDOM_KEY"; npm run simulate
  ```

---

## Automatic Alerts

The alert engine runs **inside the .NET API** (`AlertEngineWorker`), not in the browser and not in the simulator. Alerts are therefore raised for any reading source, and meters that stop reporting are still detected when the simulator is off. Every 60 s it evaluates every **active** meter against its zone's thresholds:

- The rule logic is a pure module, `Backend/MDMS.Domain/Services/AlertRuleEngine.cs`, with no database access and no clock. It is unit-tested in `Backend/MDMS.Domain.Tests`.
- `AlertEngineService` gathers each meter's window statistics in PostgreSQL, applies the rules, and saves the results.

### Rules

| Rule | Fires when | `value` / `threshold` |
| :--- | :--- | :--- |
| `INACTIVE_METER` | No reading for `InactiveMeterMinutes`. When this fires, the other rules are skipped for that meter. | minutes silent / limit |
| `HIGH_CONSUMPTION` | Any single reading interval in the window averaged more than `HighConsumptionKw` (kWh in the interval ÷ hours). This catches spikes. | peak kW / limit kW |
| `LOW_CONSUMPTION` | Average demand across the window is below `LowConsumptionKw` while the meter keeps reporting (e.g. a stuck register) | average kW / minimum kW |
| `ABNORMAL_FREQUENCY` | More than `MaxReadingsPerWindow` or fewer than `MinReadingsPerWindow` readings arrived in the window | reading count / max or min |

`LOW_CONSUMPTION` and "too few readings" are only judged when the meter was already reporting before the window started. A meter that has just come online is therefore not flagged.

### Zone thresholds (added to `ZoneSettings`)

The existing zone settings (`HighConsumptionThreshold` 616–800 kWh, `AbnormalReadingFrequencyHours`, `InactiveMeterDurationDays`) are monthly- and daily-scale values and are left unchanged. Live alerting uses these new columns. The `AddAlertEngine` migration fills them with defaults for existing zones:

| Column | Default | Meaning |
| :--- | :--- | :--- |
| `AlertWindowMinutes` | `15` | Rolling window for the consumption and frequency rules |
| `HighConsumptionKw` | `5.000` | Peak single-interval demand limit (kW) |
| `LowConsumptionKw` | `0.050` | Minimum average demand while reporting (kW) |
| `MinReadingsPerWindow` | `15` | Fewer readings per window → `ABNORMAL_FREQUENCY` (≈ 1 per minute) |
| `MaxReadingsPerWindow` | `600` | More readings per window → `ABNORMAL_FREQUENCY` (≈ 1 every 1.5 s) |
| `InactiveMeterMinutes` | `5` | Silence before `INACTIVE_METER` |

Missing or non-positive values fall back to these defaults.

### Severity mapping

| Rule | Low | Medium | High | Critical |
| :--- | :--- | :--- | :--- | :--- |
| `HIGH_CONSUMPTION` (value ÷ limit) | > 1× | ≥ 1.2× | ≥ 1.5× | ≥ 2× |
| `LOW_CONSUMPTION` | below minimum | ≤ ½ minimum | zero consumption | — |
| `ABNORMAL_FREQUENCY`, too few (count ÷ min) | > 50% | ≤ 50% | ≤ 25% | — |
| `ABNORMAL_FREQUENCY`, too many (count ÷ max) | > 1× | ≥ 1.5× | ≥ 2× | — |
| `INACTIVE_METER` (silence ÷ limit) | ≥ 1× | ≥ 3× | ≥ 6× | ≥ 12× (1 h at the 5-min default) |

### Lifecycle, deduplication and audit
- **No duplicates:** a new alert is **not** created while an alert for the same meter and rule is still `Open` or `Acknowledged`. A partial unique index (`IX_Alerts_MeterId_Rule_Unresolved`) enforces this in the database as well.
- **Escalation:** if the condition worsens while an alert is unresolved (e.g. a meter has been silent longer), the existing alert's severity, value and message are raised. A `system` note is also added. No new alert is created.
- **Audit:** every created alert writes an audit log entry with user `system`, action `CREATE_ALERT` and resource `Alert/{id} {RULE} {meter} ({severity})`. Escalations write `ESCALATE_ALERT`.
- **Resolving:** alerts are not resolved automatically. Once one is resolved, the rule can raise a new alert for that meter.
- **Fields:** alerts carry `id, meterId, zoneId, customerId, rule, severity, status, message (description), value, threshold, createdAt (timestamp), acknowledgedAt/By, resolvedAt/By, notes[]`. Severity is `Critical | High | Medium | Low` and status is `Open | Acknowledged | Resolved`, matching the existing UI.
- **Legacy severities:** existing `Warning`/`Info` alerts were migrated to `Medium`/`Low`. The filter names `Warning` (= High + Medium) and `Info` (= Low) still work.

### Alert lifecycle and UI

```
OPEN ──► ACKNOWLEDGED ──► RESOLVED
  └──────────────────────────▲
```

- **Allowed changes:** Open → Acknowledged, Open → Resolved and Acknowledged → Resolved. Everything else is refused, including leaving Resolved and "changing" a status to itself.
- **Where the rules live:** `AlertLifecycle` in `Backend/MDMS.Domain/Services` enforces them on the server. `src/shared/utils/alertLifecycle.ts` mirrors them so the UI only offers valid actions. Both are unit-tested.
- **Who can act:** only a **Zone Admin**, and only on alerts in **their own zone**. Acknowledging takes an optional note; resolving **requires** one. The alert stores who and when (`acknowledgedAt/By`, `resolvedAt/By`), and notes are kept in `notes[]`.
- **Endpoints:** `POST /api/alerts/{id}/acknowledge`, `/resolve` and `/notes`, each with body `{ "note": "..." }`. Responses:
  - **200**: the updated alert.
  - **400**: the note is missing or too long.
  - **403**: another zone or another role.
  - **404**: unknown alert.
  - **409**: invalid transition (e.g. it was already resolved by someone else).
- **Audit:** every attempt that reaches the alert service (allowed, rejected, not found or outside the admin's zone) writes an audit log entry. It records the user, the action (`ACKNOWLEDGE_ALERT`, `RESOLVE_ALERT` or `ADD_ALERT_NOTE`), the resource (`Alert/{id} {rule} {meter} Open→Acknowledged`), the time, and the result (`Success`/`Failed`). Requests from other roles are refused by role authorization before they reach the service, so they are not audited.
- **Zone Alerts page** (`/zone/alerts`):
  - Filters: status (incl. *Unresolved*), severity, rule and meter number.
  - Sorting: "most urgent first" by default (unresolved, then Critical → Low, then newest). Unresolved critical rows are highlighted, and a banner links to them.
  - Acknowledge and Resolve buttons open a note dialog. The detail view shows the timeline and notes.
  - The list and counts refresh every 10 s.
- **Roll-up counts:**
  - `GET /api/alerts/summary` returns open, acknowledged, resolved and unresolved counts, plus unresolved critical counts, overall and per zone. It is scoped by role.
  - The **Zone dashboard** shows open, critical and acknowledged counts.
  - The **Enterprise dashboard** shows the same counts in its "Open alerts" KPI.
  - On the **Enterprise zone map**, each zone gets a colored badge and marker: red for unresolved critical alerts, amber for open alerts, green for none. The map refreshes every 30 s.
- **Customers:** the Notifications page (`/user/notifications`) has a read-only **Meter alerts** panel listing alerts on their own meters, from `GET /api/my/alerts`. Operator notes and staff names are not shown to customers.

### Alert notifications

When the engine creates an alert, it sends notifications in the same transaction:

| Recipient | When |
| :--- | :--- |
| The **customer** who owns the meter | Every new alert on their meter |
| Every active **Zone Admin** of the alert's zone | New **Critical** alerts, and alerts escalated to Critical |

**Channels and preferences:** each user's saved preferences (`UserNotificationPreferences`) control three channels: **in-app**, **email** and **SMS**. There is also an **alert notifications** master switch.
- Customers edit these under **Profile → Notifications**. The "Meter & Consumption Alerts" toggle is the master switch.
- Zone Admins edit these under **Zone Settings → My alert notifications**.
- Both pages use `GET/PUT /api/settings/notifications`, and every change is audited.
- Defaults for users who have never saved preferences: in-app on, email on, SMS off, alerts on.

**Delivery records:** every recipient gets **one record per channel** in `NotificationDeliveries`. Each record holds the channel, recipient, subject, message, `alertId`, status (`Sent` or `Skipped`), reason and `createdAt`.
- A channel the user turned off, a missing phone number or email, or a deactivated account is recorded as **Skipped** with the reason. It is never silently dropped.
- **Email and SMS are simulated.** No message is actually sent: a `Sent` row is written, and after commit the API logs a line such as `[SIMULATED EMAIL] to … subject "…"` or `[SIMULATED SMS] to …`.
- In-app deliveries create a `Notifications` row (category `MeterAlert`, linked to the alert). It appears in the header **bell**, which polls every 30 s and shows the unread count and a "View alert" link, and on the Notifications page.
- On the Zone Alerts page, **View → Notifications** lists who was notified about an alert and on which channels. The data comes from `GET /api/alerts/{id}/deliveries` (Zone Admin of that zone, or Enterprise Admin).

The recipient and channel rules are a pure, unit-tested module, `Backend/MDMS.Domain/Services/AlertNotificationPlanner.cs`.

### Configuration and tests

```json
"AlertEngine": { "Enabled": true, "IntervalSeconds": 60, "InitialDelaySeconds": 20 }
```

Set `AlertEngine:Enabled` to `false` to turn the engine off. Environment variables work too, e.g. `$env:AlertEngine__IntervalSeconds="20"`. Run the rule tests with:

```powershell
dotnet test Backend\MDMS.Domain.Tests
```

---

## Audit Log

Every audit event has the same shape: **who**, **what**, **which resource**, **when**, and **result**. It is stored in the `AuditLogs` table and shown on **Enterprise → Audit logs**.

| Field | Meaning |
| :--- | :--- |
| `id` | Unique log code (`AUD-…`) |
| `timestamp` | UTC; displayed in the Enterprise time zone and date format |
| `actorId`, `actorName`, `actorRole` | Who did it (`EnterpriseAdmin`, `ZoneAdmin`, `Customer`, or `System` for the alert engine/simulator) |
| `action` | A shared code (below) |
| `resourceType`, `resourceId` | What it was done to, e.g. `Bill` / `INV-2026-11` |
| `description` | One readable sentence |
| `result` | `SUCCESS` or `FAILURE` |
| `metadata` | Optional small JSON object with extra details |

**Actions:** `LOGIN`, `LOGOUT`, `CREATE`, `UPDATE`, `DELETE`, `ACTIVATE`, `DEACTIVATE`, `IMPORT`, `EXPORT`, `ALERT_CREATED`, `ALERT_ESCALATED`, `ALERT_ACKNOWLEDGE`, `ALERT_RESOLVE`, `ALERT_NOTE`, `BILL_GENERATED`, `PAYMENT_RECORDED`, `SIMULATOR_START`, `SIMULATOR_STOP`.
- New codes are allowed if they are `UPPER_SNAKE_CASE` (max 40 characters). Prefer an existing code plus a specific `resourceType`.
- Backend constants live in `AuditActions` (`Backend/MDMS.Domain/Services/Audit.cs`); frontend constants in `AUDIT_ACTIONS` (`src/shared/audit/auditCore.ts`).

### How to log audit events

**Backend (C#)** — inject `IAuditLogger` and call `LogAsync`.
- It **never throws**: on failure it logs a warning and returns `false`, so auditing cannot break your action.
- It saves on its own. If the event must commit atomically with your change, add `entry.ToEntity(DateTime.UtcNow)` to your own `DbContext` instead.

```csharp
// e.g. BillsController / billing service (Person 1)
await _audit.LogAsync(new AuditEntry(
    AuditActions.BillGenerated, "Bill", bill.Id.ToString(),
    $"Generated {bill.BillingMonth:MMM yyyy} bill for meter {meter.MeterNumber}",
    ActorId: actor.DomainUserId,                 // omit for system jobs → actor "system"
    Metadata: new Dictionary<string, object?> { ["amount"] = bill.TotalAmount, ["customerId"] = bill.CustomerId }), ct);

// payment succeeded / failed
await _audit.LogAsync(new AuditEntry(
    AuditActions.PaymentRecorded, "Payment", payment.Id.ToString(),
    $"Payment of ₹{payment.Amount:N2} for bill {bill.Id}",
    Success: payment.Status == PaymentStatus.Success,
    ActorId: actor.DomainUserId,
    Metadata: new Dictionary<string, object?> { ["billId"] = bill.Id, ["method"] = "UPI" }), ct);
```

**Frontend (TypeScript)** — `logAudit` from `src/shared/audit/logAudit.ts`.
- It posts to `POST /api/audit-logs`. The server sets the actor from the signed-in user, so it cannot be spoofed.
- It **never throws** and resolves to `true`/`false`, so call it with `void` and don't wait for it.

```ts
import { logAudit } from "../../../shared/audit/logAudit";

void logAudit({
  action: "EXPORT",
  resourceType: "Bills",
  description: `Exported ${rows.length} bills to CSV`,
  metadata: { rows: rows.length, format: "csv" },
});
```

**Simulator / Node scripts** — import the same core (`createAuditLogger` from `src/shared/audit/auditCore.ts`) with your own transport. The reading simulator sends `X-Ingest-Key` and logs `SIMULATOR_START` / `SIMULATOR_STOP` as actor `simulator`.

**Conventions**
- One event per user-visible action. Write the description as a sentence a reviewer would understand.
- Record failed attempts too (`Success: false` / `result: "FAILURE"`), e.g. a payment failure or a refused alert action.
- Never put passwords, tokens or card numbers in `description` or `metadata`. Keep metadata small (≤ 4 KB).

**Older code** that still writes `AuditLog` rows directly (`Action = "CREATE_METER"`, `Resource = "Meter/MTR-1001"`) keeps working. On save, those rows are mapped onto the shared structure (`CREATE`, `Meter`, `MTR-1001`) by `AuditNormalizer`.

### Reading the audit log

`GET /api/audit-logs` (Enterprise Admins) returns `{ data, page, limit, total, pages, summary: { success, failure } }`, newest first. Query parameters:

| Parameter | Meaning |
| :--- | :--- |
| `_page`, `_limit` | Page number and page size (max 100) |
| `from`, `to` | `yyyy-MM-dd`, whole days in the Enterprise time zone |
| `action` | One or more codes, comma-separated |
| `user` | Actor name (contains) or actor id |
| `result` | `SUCCESS` or `FAILURE` |
| `resourceType` | Exact resource type |
| `q` | Free-text search |

`GET /api/audit-logs/actions` lists the action codes for filters.

**Date format:** the Audit page and the dashboards show dates in the **Enterprise time zone and date format**. Choose the format under Enterprise Settings → Localisation: `DD MMM YYYY`, `DD/MM/YYYY`, `MM/DD/YYYY` or `YYYY-MM-DD`.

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
| `dotnet test Backend\MDMS.Domain.Tests` | Unit-test the alert rules, severity mapping, alert lifecycle, notification planning and audit structure |
| `npm run dev` | Start Vite development server on port `5173` |
| `npm run build` | Type-check (`tsc -b`) and build production bundle |
| `npm run lint` | Run ESLint across the frontend |
| `npm run test:auth` | Run unit tests for directory authentication & session logic |
| `npm run test:charts` | Run unit tests for pure Day/Week/Month/Year chart aggregators |
| `npm run test:billing` | Test tariff boundaries, bill generation, due dates, late fees, and duplicate generation |
| `npm run test:payment` | Test Razorpay order/checkout/verification, failure recording, retry, and duplicate prevention |
| `npm run test:phase3` | Run all Person 1 billing and payment tests |
| `npm run simulate` | Stream live meter readings into the API (see [Reading Simulator](#reading-simulator)) |
| `npm run simulate:fast` | Same, with 2–5 s intervals for demos |
| `npm run test:simulator` | Test the simulator's load pattern, event rolls, meter filtering and config parsing |
| `npm run test:alerts` | Test the alert lifecycle rules used by the UI (mirrors the backend rules) |
| `npm run test:audit` | Test the shared audit structure and that `logAudit` never throws |
| `npm run test:live` | Test polling (no overlap, pause when hidden, abort on leave), incremental merging, live chart rules and date formatting |

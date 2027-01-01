# TEMU ERP

A single-admin operations dashboard for products, supplier purchase orders, Temu sales, and scheduled catalog/sales automation.

## Setup

1. Install Node.js 20 or newer and PostgreSQL, or create a PostgreSQL database with a hosted provider. On Windows, pgAdmin can create a local database without using `psql`: right-click **Databases** → **Create** → **Database**, then name it `temu_erp`.
2. Copy `.env.example` to `.env`.
3. Set `DATABASE_URL`, a long unique `ERP_ADMIN_PASSWORD`, and an `ERP_SESSION_SECRET` with at least 32 random characters. For example:

   ```sh
   openssl rand -base64 48
   ```

4. Add the integration credentials you use (`TEMU_*`, `ALIBABA_API_KEY`, `GEMINI_API_KEY`, and `RAPIDAPI_KEY`) to `.env`. Never enter or commit credentials in source files.
5. Install dependencies and initialize the database from the project directory:

   ```sh
   npm ci
   npm run db:init
   ```

   Set `DATABASE_URL` in `.env` to the connection string for that database, for example `postgresql://postgres:YOUR_PASSWORD@localhost:5432/temu_erp`. The command reads it from `.env`, creates the base tables, and applies the migrations using the project's PostgreSQL driver. It works on Windows PowerShell and does not require `psql` installed or added to `PATH`. `DB_PASSWORD` on its own is not used; the password belongs in `DATABASE_URL` (URL-encode special characters). It is safe to run again; back up the database before applying migrations to an existing deployment.
6. Start the app:

   ```sh
   npm run dev
   ```

   Open `http://localhost:3000/login`. Use `npm run build && npm start` for a production server.

## Security and operations

- The dashboard and API require the admin password; sessions use an HTTP-only, same-site cookie.
- Keep `.env` and the local `data/` directory private and backed up. Settings saved in the dashboard are applied to automations on the running Node.js server.
- Scheduled automation runs inside the persistent Next.js Node.js process. Do not rely on a serverless deployment to keep cron jobs alive.
- Scheduled Autopilot starts paused by default. JIT draft-PO generation is independently enabled by default and runs with the scheduled sales harvest when Temu credentials are configured. It creates ERP purchase orders and protects products with open POs; it does not place or pay for orders on 1688. Enable full Autopilot from Settings only after verifying credentials, prices, store assignments, and inventory. The weekly destructive cleanup remains a separate opt-in; while disabled, its scheduled run is dry-run only.
- Use the Settings page to control exchange rate, store multipliers, sales synchronization, harvest lookback, Autopilot, and dead-stock thresholds.
- Script-triggering endpoints accept only the defined store/action choices. Keep the application behind HTTPS when accessed outside localhost.

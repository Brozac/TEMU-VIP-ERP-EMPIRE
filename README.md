# TEMU ERP

A single-admin operations dashboard for products, supplier purchase orders, Temu sales, and scheduled catalog/sales automation.

## Setup

1. Install Node.js 20 or newer and PostgreSQL.
2. Copy `.env.example` to `.env`.
3. Set `DATABASE_URL`, a long unique `ERP_ADMIN_PASSWORD`, and an `ERP_SESSION_SECRET` with at least 32 random characters. For example:

   ```sh
   openssl rand -base64 48
   ```

4. Add the integration credentials you use (`TEMU_*`, `ALIBABA_API_KEY`, `GEMINI_API_KEY`, and `RAPIDAPI_KEY`) to `.env`. Never enter or commit credentials in source files.
5. Install dependencies and initialize the database:

   ```sh
   npm ci
   psql "$DATABASE_URL" -f schema.sql
   node migrations/run_migration.js
   ```

   The SQL schema is safe to re-run and keeps existing records. Back up the database before applying migrations to an existing deployment.
6. Start the app:

   ```sh
   npm run dev
   ```

   Open `http://localhost:3000/login`. Use `npm run build && npm start` for a production server.

## Security and operations

- The dashboard and API require the admin password; sessions use an HTTP-only, same-site cookie.
- Keep `.env` and the local `data/` directory private and backed up. Settings saved in the dashboard are applied to automations on the running Node.js server.
- Scheduled automation runs inside the persistent Next.js Node.js process. Do not rely on a serverless deployment to keep cron jobs alive.
- Use the Settings page to control exchange rate, store multipliers, sales synchronization, harvest lookback, and dead-stock thresholds.
- Script-triggering endpoints accept only the defined store/action choices. Keep the application behind HTTPS when accessed outside localhost.

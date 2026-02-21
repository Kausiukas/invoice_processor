# evoiq Invoice — AI-Powered PDF Invoice Extraction

Extract structured data from PDF invoices using AI, generate Excel files, and deliver via n8n automation.

## Tech Stack

- **Frontend:** React + Vite + Tailwind CSS
- **Backend:** Supabase (Auth, PostgreSQL, Storage)
- **Extract API:** Node.js (ESM) — `api/extract.js`; optional, runs on port 3001 by default
- **AI:** OpenAI or Google (Gemini) for invoice extraction
- **Excel:** SheetJS (xlsx)
- **Automation:** n8n (optional; webhook → Google Drive → email). The app proxies `/n8n-api` to your n8n instance; see [n8n/README.md](n8n/README.md).

## Features

- **Auth** — Supabase Auth (email/password)
- **PDF upload** — Upload invoice PDFs; AI extracts vendor, invoice number, date, line items, total
- **Invoice list** — View and manage extracted invoices
- **Excel export** — Generate and download Excel from selected invoice
- **Send to email** — POST export payload to n8n webhook; workflow uploads to Google Drive and emails the user (see n8n/README.md)

## Build and environment

- **Build:** `npm run build` → output in `dist/`.
- **Build-time env (Vite):** Required: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`. Optional: `VITE_API_URL` (default `/api`), `VITE_N8N_WEBHOOK_URL`.
- **Extract API:** Node server; needs `.env` with Supabase vars and one of `OPENAI_API_KEY` or `GOOGLE_API_KEY`/`GEMINI_API_KEY`. Validates Supabase JWT on `POST /extract`. Port: `PORT` (default 3001). See [.env.example](.env.example).

## n8n (current state)

- **Active workflow:** evoiq Drive Export; webhook path **evoiq-export-list** (POST + GET). Workflow ID (example): `OnWbxk0JABPvby6I`.
- **Import file:** [n8n/evoiq-export-to-drive-import.json](n8n/evoiq-export-to-drive-import.json) — use for manual import in n8n.
- **Known fixes:** Merge node “combine by position” (not “combine by fields”); Drive “Create User Folder” node must have **Parent folder** (folder ID) set.

## Supabase

- **user_settings table** — Required for per-user n8n webhook URL and extract API URL. If missing, Settings page shows a banner and save fails. Run [supabase/apply_user_settings.sql](supabase/apply_user_settings.sql) in Supabase Dashboard → SQL Editor.
- **Auth (email confirmation)** — Registration requires email confirmation before sign-in. In Dashboard set **Authentication** → **URL Configuration**: **Site URL** (e.g. your production URL) and **Redirect URLs** for production and dev. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for details.

## Security

- **Never commit `.env`** or any file containing API keys, secrets, or private keys. Use [.env.example](.env.example) as a template; copy to `.env` and fill in values locally only.
- If you ever committed secrets, remove them from git history (e.g. `git filter-repo` or BFG) and **rotate all affected credentials** (Supabase keys, Google/n8n API keys, OAuth client secrets).

## Setup

1. **Install**
   ```bash
   npm install
   ```

2. **Configure `.env`** with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`

3. **Test connection**
   ```bash
   npm run db:test
   ```

4. **Run migrations** (one of):
   - **SQL Editor:** Copy `supabase/full-migration.sql` into Supabase Dashboard > SQL Editor, run it
   - **CLI:** Add `SUPABASE_DB_PASSWORD` to `.env`, then `npm run db:push`
   - **pg:** Add `DATABASE_URL` to `.env`, then `npm run db:push:pg`

5. **Add OpenAI API key** to `.env` (for extraction):
   ```
   OPENAI_API_KEY=sk-...
   ```

6. **Start dev** (run both API and frontend)
   ```bash
   npm run dev:all
   ```
   Or in two terminals: `npm run api` and `npm run dev`

## Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Dev server |
| `npm run build` | Production build |
| `npm run db:test` | Test Supabase connection |
| `npm run db:push` | Migrations via Supabase CLI |
| `npm run db:push:pg` | Migrations via direct Postgres |

## Project Structure

```
src/
├── components/     # UI components
├── context/        # AuthContext
├── lib/            # supabase client, services
└── main.jsx
supabase/migrations/
api/               # extract server (node api/extract.js)
n8n/               # optional: n8n workflow JSON (see n8n/README.md)
```

## Troubleshooting

- **"Could not find the table 'public.user_settings'"** — The Settings page needs this table. In Supabase Dashboard → SQL Editor, run the SQL in `supabase/apply_user_settings.sql`. Then reload the app; saving settings will work.

- **n8n webhook 404 when using "Send to email"** — In dev the app calls `http://localhost:5173/n8n-api/webhook/evoiq-export-list` (or the path set in Settings). A 404 means the workflow is not active or the path is wrong. In n8n, open the **evoiq Drive Export** workflow, ensure the webhook path is `evoiq-export-list`, then **Activate** the workflow.

## How I used AI coding tools

This project was built with the help of AI-assisted coding (Cursor and similar tools). AI was used to scaffold the React + Vite app, implement the Supabase auth and RLS patterns, write the Node.js Extract API with PDF parsing and OpenAI/Gemini integration, and design the n8n workflow (webhook, Drive, Gmail, error handling). It was also used for deployment scripts, Nginx and systemd configs, and debugging (e.g. DOMMatrix polyfill for pdf-parse in Node, CORS and proxy timeouts). Manual steps were still required for Supabase Dashboard (URL config, email confirmation), n8n credentials and workflow activation, and server setup (Certbot, SSH). AI sometimes produced incorrect node names or config details, so testing and iteration were necessary.

## What I would improve with more time

- **CSV export** — Add an option to download confirmed invoice data as CSV in addition to Excel.
- **n8n retries** — Add retry-on-fail with backoff for the Download and Gmail nodes to handle transient failures.
- **Extract API** — Rate limiting and optional request timeout so one heavy PDF does not block others.
- **E2E tests** — Playwright or Cypress for the full flow: register → confirm → upload PDF → extract → confirm → Excel → Send to email.
- **Accessibility** — Audit forms and tables (ARIA, keyboard nav, screen reader) and fix issues.
- **User display name** — Store and show a display name in Settings and in the header.

## Deployment

Production deployment to your VPS is documented in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): Nginx, SSL, Extract API service, and deploy script.

- **Deploy script:** Set `EVOIQ_VPS_IP`, `EVOIQ_SSH_KEY_PATH`, and `EVOIQ_REMOTE_DIR` (see docs/DEPLOYMENT.md), then from the repo root run `python deploy_vps.py` to build and upload the frontend. Use `python deploy_vps.py --api` to also upload the API and restart the `evoiq-extract` systemd service.

## License

MIT

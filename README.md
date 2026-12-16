# TroopHub – Complete Scouting Troop Management Platform

TroopHub is a production-ready, full-stack Scouting troop management application built with **Next.js (App Router, TypeScript)**, **Tailwind CSS**, **Supabase (PostgreSQL, pgvector, Auth, Storage, RLS)**, **OpenAI**, **Google Drive API**, **WhatsApp Business Cloud API**, and **Vercel**.

---

## 1. Architecture & Modules

- **Authentication & RBAC**: Google Sign-In via Supabase Auth, automatic first-user Super Admin provisioning, invite & admin approval flow, 7 roles (`super_admin`, `troop_admin`, `scoutmaster`, `quartermaster`, `committee_member`, `parent`, `scout`), server-side permission checks, and PostgreSQL Row-Level Security (RLS).
- **Dashboard**: Role-aware overview of inventory, upcoming outings, borrowed/overdue equipment, wishlist, recent purchases & donations, notifications, Google Drive sync status, WhatsApp summary status, and audit activity.
- **Troop Inventory Management**: 5 core Scouting categories + 35 subcategories + custom categories, quantity-based & individual serialized unit tracking (e.g., Tent #1–#7), condition tracking, storage locations, maintenance/inspection history.
- **Outing & Camp Management**: Outing creation, equipment checklists (required vs. available), transactional assignment/checkout/return RPCs preventing double-booking, damage/loss auto-reporting, and printable checklists.
- **Equipment Borrowing & Lending**: Borrowing requests, approval/rejection, date-overlap availability checks, overdue tracking, and troop-borrowed-from-parents support.
- **Wishlist, Purchases & Donations**: Troop wishlist with duplicate-prevention commitments, parent receipt uploads (`Supabase Storage`), admin review & one-click conversion into inventory, and monetary/equipment donations.
- **Google Drive Integration**: OAuth 2.0 with read-only scope (`drive.readonly`), folder/Doc/Sheet browser, selective source authorization, role-based access per source, delta sync with hash deduplication, and sync job history.
- **TroopHub Assistant (RAG)**: OpenAI `text-embedding-3-small` + `pgvector` cosine similarity search, permission-filtered retrieval, inline source citations, chat history, and admin-customizable system instructions.
- **WhatsApp Business Cloud API**: Official Meta Cloud API webhook verification, HMAC-SHA256 signature validation, idempotent message ingestion, and on-demand/scheduled AI daily & weekly summaries.
- **Reports, Notifications, Audit Logs & Cron**: CSV & print/PDF exports, in-app notifications, audit trail, and Vercel Cron jobs.

---

## 2. Local Development Setup

### Prerequisites
- Node.js 20+ and npm 10+
- A [Supabase](https://supabase.com) project
- Google Cloud Console project (OAuth 2.0)
- OpenAI API key
- Meta for Developers app (optional, for WhatsApp Business Cloud API)

### Step 1: Install Dependencies
```bash
npm install
```

### Step 2: Configure Environment Variables
Copy `.env.example` to `.env.local` and fill in your credentials:
```bash
cp .env.example .env.local
```
Generate `ENCRYPTION_KEY` and `CRON_SECRET`:
```bash
openssl rand -hex 32
```

### Step 3: Supabase Database Setup & Migrations
Run the SQL files in order in the **Supabase SQL Editor** (or via Supabase CLI `supabase db push`):
1. `supabase/migrations/20260101000001_initial_schema.sql`
2. `supabase/migrations/20260101000002_rls_and_functions.sql`
3. `supabase/migrations/20260101000003_storage_buckets.sql`
4. `supabase/seed.sql` (categories, roles, permissions, sample inventory & wishlist items)

### Step 4: Configure Google Sign-In (Supabase Auth)
1. In **Google Cloud Console** → **APIs & Services** → **Credentials**, create an **OAuth 2.0 Client ID** (Web application).
2. Add Authorized Redirect URI: `https://<your-project-ref>.supabase.co/auth/v1/callback`.
3. In **Supabase Dashboard** → **Authentication** → **Providers** → **Google**, enable Google and paste the Client ID & Client Secret.
4. Add `http://localhost:3000/api/auth/callback` and your Vercel URL `https://<your-app>.vercel.app/api/auth/callback` to Supabase **Redirect URLs**.
5. Sign in once with your Google account — the first user is automatically activated as **Super Admin**.

### Step 5: Configure Google Drive API
1. In **Google Cloud Console**, enable **Google Drive API**.
2. Add Authorized Redirect URI to your OAuth client:
   - Local: `http://localhost:3000/api/google-drive/callback`
   - Production: `https://<your-app>.vercel.app/api/google-drive/callback`
3. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_DRIVE_REDIRECT_URI` in `.env.local`.
4. TroopHub requests `https://www.googleapis.com/auth/drive.readonly` (no write/delete access) and encrypts refresh tokens at rest using AES-256-GCM (`ENCRYPTION_KEY`).

### Step 6: Configure OpenAI API
1. Create an API key at [platform.openai.com](https://platform.openai.com).
2. Set `OPENAI_API_KEY`, `OPENAI_CHAT_MODEL=gpt-4o-mini`, and `OPENAI_EMBEDDING_MODEL=text-embedding-3-small`.

### Step 7: Configure WhatsApp Business Cloud API
1. In [Meta for Developers](https://developers.facebook.com), create a Business App and add **WhatsApp**.
2. Set `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_ACCOUNT_ID`, `WHATSAPP_ACCESS_TOKEN` (permanent system user token), `WHATSAPP_APP_SECRET`, and `WHATSAPP_WEBHOOK_VERIFY_TOKEN`.
3. Configure the Meta Webhook Callback URL to `https://<your-app>.vercel.app/api/whatsapp/webhook`, enter your verify token, and subscribe to `messages`.

**Known WhatsApp API Limitation**: Meta's official WhatsApp Business Cloud API only delivers messages sent directly to your registered WhatsApp Business number (or officially supported WABA channels). It **does not** support reading arbitrary personal WhatsApp groups.

### Step 8: Run Locally & Run Tests
```bash
npm run dev
npm test
npm run typecheck
npm run lint
```

---

## 3. Vercel Deployment

1. Push the repository to GitHub/GitLab/Bitbucket.
2. Import the project into [Vercel](https://vercel.com).
3. Add all environment variables from `.env.example` in Vercel **Project Settings → Environment Variables** (updating `NEXT_PUBLIC_APP_URL` and `GOOGLE_DRIVE_REDIRECT_URI` to your Vercel URL).
4. Deploy. `vercel.json` automatically registers the 3 scheduled Cron jobs:
   - `/api/cron/overdue-reminders` (Daily at 14:00 UTC)
   - `/api/cron/google-drive-sync` (Every 6 hours)
   - `/api/cron/whatsapp-summary` (Hourly check)

---

## 4. Production Readiness Checklist

- [ ] `ENCRYPTION_KEY` is a unique 64-char hex secret (`openssl rand -hex 32`)
- [ ] `CRON_SECRET` is set in Vercel to protect `/api/cron/*` routes
- [ ] `SUPABASE_SERVICE_ROLE_KEY` is never prefixed with `NEXT_PUBLIC_`
- [ ] All 3 SQL migrations + `seed.sql` applied in Supabase
- [ ] Google OAuth redirect URIs updated for production Vercel domain
- [ ] WhatsApp Webhook verified with `WHATSAPP_APP_SECRET` signature check active
- [ ] Initial Troop Knowledge sync triggered from `/assistant`
- [ ] Automated tests (`npm test`), `npm run typecheck`, and `npm run build` pass


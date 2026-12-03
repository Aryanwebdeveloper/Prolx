# Deployment Guide

1. **Backup First:** Take a full PostgreSQL snapshot of the target Supabase project before applying `20261203*` migrations.
2. **Apply Migrations:** Run `supabase db push` (or execute `supabase/migrations/202612030001` through `202612030013` in order).
3. **Environment Variables:**
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (server-only, never exposed to client)
   - `CRON_SECRET` (required for `/api/cron/*` endpoints)
   - `RESEND_API_KEY` (required for transactional email delivery)
4. **Cron Schedules:** Configure Vercel Cron or Supabase Cron to hit:
   - `GET /api/cron/attendance-sweep?secret=<CRON_SECRET>` (every 5 minutes)
   - `GET /api/cron/publish-blog?secret=<CRON_SECRET>` (every 5 minutes)
   - `GET /api/cron/absence-check?secret=<CRON_SECRET>` (daily after shift reconciliation)
5. **Build & Start:** `npm run build && npm run start`.


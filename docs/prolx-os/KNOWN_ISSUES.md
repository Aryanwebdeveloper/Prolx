# Known Issues & External Dependencies

1. **Live Supabase Migration Pending:** Migrations `202612030001` through `202612030014` have been authored in `supabase/migrations/` and must be applied to the target Supabase project before production use.
2. **Dependency Audit Findings:** `npm audit --omit=dev` reported 20 vulnerabilities (8 moderate, 11 high, 1 critical — including `next`, `postcss`, `sharp`, `zod`, `lodash`, `dompurify`, `ws`, `vite`). Schedule controlled dependency upgrades before production launch.
2. **Email & Cron Environment Variables:** `RESEND_API_KEY` and `CRON_SECRET` must be configured in the hosting environment; email delivery and hosted cron triggers cannot be verified without live credentials.
3. **Browser Background GPS Limitation:** Web/PWA browsers suspend geolocation when minimized or locked; background geofencing requires the Capacitor Android/iOS native wrapper.
4. **Database & Playwright Harness Dependencies:** `docs/prolx-os/verify-database.mjs` and `verify-workspaces.mjs` require `@electric-sql/pglite` and `playwright-core` (via `PROLX_PGLITE_MODULE` / `PROLX_PLAYWRIGHT_MODULE` or `node_modules`).


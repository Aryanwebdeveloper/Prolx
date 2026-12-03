# Prolx OS — Master System Specification V2.0 (Authoritative Scope)

- **Organization:** Prolx Limited
- **Business Timezone:** `Asia/Karachi`
- **Target Platform:** Prolx OS (modular monolith on Next.js App Router, TypeScript, Tailwind CSS, shadcn/ui, Supabase PostgreSQL/Auth/RLS/Storage, Recharts, Resend, IndexedDB).

## Workspaces in Scope (8)
1. `executive` — CEO / Super Admin Command Center
2. `hr` — Human Resources Dashboard
3. `management` — Corporate Management Dashboard
4. `team` — Department Head / Team Lead Dashboard (department-scoped)
5. `staff` — Employee / Staff Self-Service Dashboard
6. `client` — Client Portal (client-isolated)
7. `sales` — Sales & CRM Dashboard
8. `finance` — Finance & Accounts Dashboard

## Explicit Exclusion
- **Prolx Academy** (`/academy`, LMS, courses, batches, student/instructor dashboards, academy payments) is **deferred and excluded** from Prolx OS operational dashboards. Existing public Academy routes are preserved intact.


# Prolx OS implementation and migration

Baseline reviewed on 3 December 2026 against the V2.0 specification, the 2 December backend handoff, and the current worktree. Historical migrations describe repository intent. Deployment verification requires the target database catalog and migration ledger.

## Feature migration matrix

| Area | Classification | Current repository and implementation sequence |
| --- | --- | --- |
| Supabase authentication and profiles | REFACTOR | Keep Auth identities and existing approval state. Harden profile writes and model explicitly scoped workspace assignments. |
| Three dashboard branches and fixed executive statistics | REPLACE | Route through authorized workspace views and query actual scoped records. Keep existing tools reachable during migration. |
| Contacts and consultations | REPAIR | Migration 007 disables RLS and grants blanket access. Restore the policies, narrow public inserts, expose only occupied slots, and enforce slot uniqueness in PostgreSQL. |
| Staff attendance and locations | REFACTOR | Retain existing historical records. Move new manual recording to serialized, idempotent database operations. Treat historical GPS and unverified sessions as legacy evidence. |
| Work calendar, leave and employee directory | EXTEND | Reuse profile identities. Separate employment and authorization attributes. Add persisted and scoped workflows incrementally. |
| Projects and tasks | EXTEND | Introduce confidential operational records separately from the existing public `portfolio_projects` and `case_studies`. |
| Sales and client collaboration | EXTEND | Build restricted sales records and client visibility on internal projects. Keep inquiry and consultation records in the CMS. |
| Invoices and letters | EXTEND | Reuse `invoices`, `invoice_items`, and `company_letters` along with existing document generation. Audit storage and access before expanding mutations. |
| Public certificate verification | RETAIN | Preserve the existing URL and verification path. Review public field exposure independently. |
| Staff announcements | REPAIR | Reuse existing announcements and read receipts. Enforce scheduling and audience restrictions in policies. |
| CMS and public portfolio | RETAIN | Keep current URLs and admin content tools. Repair publication rules and split website tools from operational navigation. |
| Scheduler and reports | REPAIR | Replace optional-secret behavior. Use independent privileged jobs and recorded execution outcomes. |
| Resend and public media | RETAIN | Preserve provider setup. Delivery and deployed configuration require environment verification. |
| Academy workflows | DEFER | Academy dashboards, LMS, enrolment and payments are deferred. Existing public routes are out of scope. |

## Rollout order

1. Rehearse the migration chain and hardening against disposable data. Inventory target policies, constraints, migration IDs, storage metadata and memberships through approved read-only access before deployment. Back up and rehearse restore.
2. Install the scoped access and organization foundation. Validate signup, existing profile ownership, legacy role mapping, role expiry, cross-scope isolation and revocation.
3. Enable the wired workspace workflows and verify each against seeded representative roles. Reconcile preserved attendance, invoices, certificates and letters against baseline counts and totals.
4. Expand attendance evidence and calendar rules, HR, collaboration, CRM, finance, reporting and jobs as individual verified releases. Enable scheduling only after checking hosting support and runtime credentials.

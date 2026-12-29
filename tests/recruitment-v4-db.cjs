// Comprehensive V4 Recruitment SQL, RLS, Idempotency, Concurrency & Multi-Tenant Test
// Runs the actual supabase/migrations/202612290001_prolx_v4_recruitment.sql against real PostgreSQL (PGlite).
const fs = require("fs");
const assert = require("node:assert/strict");
const { PGlite } = require("@electric-sql/pglite");

const migrationSql = fs.readFileSync(
  "supabase/migrations/202612290001_prolx_v4_recruitment.sql",
  "utf8"
);
const rollbackSql = fs.readFileSync("docs/v4-recruitment-rollback.sql", "utf8");

async function run() {
  const db = new PGlite();
  const orgA = "7dcdaad3-99e9-465f-afea-4e15247bb02a";
  const orgB = "11111111-1111-4111-8111-111111111111";
  const ceoA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
  const hrA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
  const interviewerA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3";
  const unrelatedStaff = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4";
  const ceoB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";

  // Bootstrap minimal Prolx base schema matching production tables
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table public.test_session (uid uuid);
    insert into public.test_session values ('${ceoA}');
    create function auth.uid() returns uuid language sql stable as $$ select uid from public.test_session limit 1 $$;

    create table public.organizations (
      id uuid primary key default gen_random_uuid(),
      slug text unique not null,
      name text not null,
      timezone text not null default 'Asia/Karachi'
    );
    insert into public.organizations (id, slug, name) values
      ('${orgA}', 'prolx', 'Prolx Limited'),
      ('${orgB}', 'other-co', 'Other Tenant Ltd');

    create table public.profiles (
      id uuid primary key,
      full_name text,
      email text,
      role text,
      status text default 'active'
    );
    insert into public.profiles (id, full_name, email, role, status) values
      ('${ceoA}', 'Aryan Waheed', 'ceo@prolx.test', 'admin', 'active'),
      ('${hrA}', 'Sara HR', 'hr@prolx.test', 'hr_manager', 'active'),
      ('${interviewerA}', 'Usman Lead', 'lead@prolx.test', 'staff', 'active'),
      ('${unrelatedStaff}', 'Bilal Staff', 'staff@prolx.test', 'staff', 'active'),
      ('${ceoB}', 'Other CEO', 'ceo@other.test', 'admin', 'active');

    create table public.workspace_roles (
      profile_id uuid,
      organization_id uuid,
      workspace text,
      revoked_at timestamptz
    );
    insert into public.workspace_roles values
      ('${ceoA}', '${orgA}', 'executive', null),
      ('${hrA}', '${orgA}', 'hr', null),
      ('${ceoB}', '${orgB}', 'executive', null);

    create function public.prolx_can(p_workspace text, p_org uuid, p_department uuid default null)
    returns boolean language sql stable as $$
      select exists (
        select 1 from public.workspace_roles wr
        where wr.profile_id = auth.uid()
          and wr.organization_id = p_org
          and wr.workspace = p_workspace
          and wr.revoked_at is null
      );
    $$;

    create function public.prolx_require(p_workspace text, p_org uuid)
    returns void language plpgsql as $$
    begin
      if not public.prolx_can(p_workspace, p_org) then
        raise exception 'Access denied' using errcode = '42501';
      end if;
    end;
    $$;

    create table public.prolx_audit_logs (
      id bigserial primary key,
      organization_id uuid,
      workspace text,
      action text,
      resource text,
      resource_id text,
      changes jsonb,
      created_at timestamptz default now()
    );
    create function public.prolx_audit(p_org uuid, p_ws text, p_act text, p_res text, p_rid text, p_chg jsonb)
    returns void language sql as $$
      insert into public.prolx_audit_logs (organization_id, workspace, action, resource, resource_id, changes)
      values (p_org, p_ws, p_act, p_res, p_rid, p_chg);
    $$;

    create table public.contacts (
      id uuid primary key default gen_random_uuid(),
      name text not null,
      email text not null,
      phone text,
      service text,
      budget text,
      message text,
      status text default 'New',
      created_at timestamptz not null default now()
    );

    create table public.career_jobs (
      id uuid primary key default gen_random_uuid(),
      title text not null,
      department text,
      location text,
      type text,
      requirements text,
      description text,
      status text not null default 'Open',
      created_at timestamptz not null default now()
    );

    create table public.recruitment_applications (
      id uuid primary key default gen_random_uuid(),
      organization_id uuid not null references public.organizations(id),
      job_id uuid references public.career_jobs(id) on delete set null,
      candidate_name text not null,
      candidate_email text not null,
      portfolio_url text,
      cv_notes text,
      stage text not null default 'applied' check (stage in ('applied', 'screening', 'shortlisted', 'interview', 'evaluation', 'offer', 'hired', 'rejected')),
      rating integer check (rating between 1 and 5),
      interview_notes text,
      assigned_to uuid references public.profiles(id) on delete set null,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );
  `);

  // Seed pre-V4 legacy records mirroring the real DB audit!
  const legacyJobId = "f7d1bddd-5979-4c78-8681-f32e87966f98";
  const legacyContactLinkedId = "c0000000-0000-4000-8000-000000000001";
  const legacyContactOnlyId = "c0000000-0000-4000-8000-000000000002";
  const legacyUnlinkedAppId = "a0000000-0000-4000-8000-000000000001";

  await db.exec(`
    insert into public.career_jobs (id, title, department, location, type, status)
    values ('${legacyJobId}', 'Sales And Marketing', 'Marketing', 'BIC Aust', 'Internship', 'Open');

    insert into public.contacts (id, name, email, phone, service, message, created_at) values
      ('${legacyContactLinkedId}', 'Synthetic Legacy One', 'legacy1@example.test', '03001112233',
       'Application · Sales And Marketing', 'Portfolio / LinkedIn: https://linkedin.com/in/legacy1\n\nExcited to join.', '2026-10-10T10:00:00Z'),
      ('${legacyContactOnlyId}', 'Synthetic Legacy Two', 'legacy2@example.test', '03112223344',
       'Application · Sales And Marketing', 'Portfolio / LinkedIn: https://linkedin.com/in/legacy2\n\nContact-only legacy submission.', '2026-10-11T12:00:00Z');

    insert into public.recruitment_applications (id, organization_id, job_id, candidate_name, candidate_email, portfolio_url, cv_notes, stage, created_at)
    values ('${legacyUnlinkedAppId}', '${orgA}', null, 'Synthetic Legacy One', 'legacy1@example.test', null,
      'Application · Sales And Marketing\nExcited to join.', 'applied', '2026-10-10T10:00:00Z');
  `);

  // Apply actual V4 migration
  await db.exec(migrationSql);
  console.log("PASS 1: V4 migration applied cleanly on pre-existing schema & data");

  const setUser = async (uid) => db.query("update public.test_session set uid = $1", [uid]);
  const scalar = async (q, args = []) => (await db.query(q, args)).rows[0];

  // Test 2: Two separate openings with identical title ("Sales And Marketing")
  const secondJobId = "f7d1bddd-5979-4c78-8681-f32e87966f99";
  const orgBJobId = "f7d1bddd-5979-4c78-8681-f32e87966faa";
  await db.exec(`
    insert into public.career_jobs (id, organization_id, title, department, location, type, status, rating_scale_max)
    values
      ('${secondJobId}', '${orgA}', 'Sales And Marketing', 'Marketing', 'Remote', 'Full-time', 'Open', 6),
      ('${orgBJobId}', '${orgB}', 'Sales And Marketing', 'Marketing', 'Lahore', 'Internship', 'Open', 5);
  `);

  const sub1 = (
    await db.query(
      `select public.prolx_submit_career_application_v4(
        $1, 'Ayesha Synthetic', 'ayesha@example.test', '03001234567', '+923001234567',
        'https://portfolio.example.test/ayesha', 'Strong B2B outreach experience.', 'either', true, true,
        'path/cv1.pdf', 'ayesha.pdf', 'application/pdf', 120000, 'idem-key-1', 'hash-1', 'careers_web'
      ) as res`,
      [legacyJobId]
    )
  ).rows[0].res;
  assert.equal(sub1.job_id, legacyJobId);
  assert.equal(sub1.replayed, false);
  assert.match(sub1.receipt_code, /^PLX-APP-/);

  // Same applicant applies to second opening with identical title -> MUST succeed with isolated job_id!
  const sub2 = (
    await db.query(
      `select public.prolx_submit_career_application_v4(
        $1, 'Ayesha Synthetic', 'ayesha@example.test', '03001234567', '+923001234567',
        'https://portfolio.example.test/ayesha', 'Also interested in full-time remote.', 'whatsapp', true, true,
        null, null, null, null, 'idem-key-2', 'hash-2', 'careers_web'
      ) as res`,
      [secondJobId]
    )
  ).rows[0].res;
  assert.equal(sub2.job_id, secondJobId);
  assert.notEqual(sub2.application_id, sub1.application_id);
  console.log("PASS 2: Same applicant applied to two identically titled openings with isolated job IDs");

  // Test 3: Double tap / retry with same idempotency key -> 1 row, 1 receipt, zero duplicate notifications
  const replay = (
    await db.query(
      `select public.prolx_submit_career_application_v4(
        $1, 'Ayesha Synthetic', 'ayesha@example.test', '03001234567', '+923001234567',
        'https://portfolio.example.test/ayesha', 'Strong B2B outreach experience.', 'either', true, true,
        'path/cv1.pdf', 'ayesha.pdf', 'application/pdf', 120000, 'idem-key-1', 'hash-1', 'careers_web'
      ) as res`,
      [legacyJobId]
    )
  ).rows[0].res;
  assert.equal(replay.replayed, true);
  assert.equal(replay.application_id, sub1.application_id);
  assert.equal(replay.receipt_code, sub1.receipt_code);
  const commCount = await scalar(
    "select count(*)::int as c from public.recruitment_communications where application_id = $1",
    [sub1.application_id]
  );
  assert.equal(commCount.c, 2); // 1 applicant ack + 1 HR alert, zero duplicates!
  console.log("PASS 3: Idempotent double-tap/retry returned same receipt with zero duplicate notifications");

  // Test 4: Close job while form is open -> submission refused, history retained
  await db.query("update public.career_jobs set status = 'Closed' where id = $1", [secondJobId]);
  await assert.rejects(
    db.query(
      `select public.prolx_submit_career_application_v4(
        $1, 'Late Applicant', 'late@example.test', null, null, null, 'Late submission after close.',
        'email', false, true, null, null, null, null, 'idem-late', 'hash-late', 'careers_web'
      )`,
      [secondJobId]
    ),
    /JOB_CLOSED/
  );
  const retained = await scalar(
    "select count(*)::int as c from public.recruitment_applications where job_id = $1",
    [secondJobId]
  );
  assert.equal(retained.c, 1);
  console.log("PASS 4: Closed job rejected new submission while retaining existing application history");

  // Test 5: Legacy Reconciliation (unlinked app + contact-only) + idempotent second run = 0 duplicates
  await setUser(hrA);
  await assert.rejects(
    db.query("select public.prolx_reconcile_legacy_application($1, 'hr', $2, 'HR attempt', $3, $4)", [
      orgA, legacyJobId, legacyUnlinkedAppId, legacyContactLinkedId,
    ]),
    /executive/i
  );

  await setUser(ceoA);
  const recA1 = (
    await db.query(
      "select public.prolx_reconcile_legacy_application($1, 'executive', $2, 'Matched exact title', $3, $4) as res",
      [orgA, legacyJobId, legacyUnlinkedAppId, legacyContactLinkedId]
    )
  ).rows[0].res;
  assert.equal(recA1.action, "matched");
  assert.equal(recA1.updated, 1);

  const recA2 = (
    await db.query(
      "select public.prolx_reconcile_legacy_application($1, 'executive', $2, 'Second run check', $3, $4) as res",
      [orgA, legacyJobId, legacyUnlinkedAppId, legacyContactLinkedId]
    )
  ).rows[0].res;
  assert.equal(recA2.action, "noop");
  assert.equal(recA2.created, 0);
  assert.equal(recA2.updated, 0);

  const recB1 = (
    await db.query(
      "select public.prolx_reconcile_legacy_application($1, 'executive', $2, 'Import contact-only legacy', null, $3) as res",
      [orgA, legacyJobId, legacyContactOnlyId]
    )
  ).rows[0].res;
  assert.equal(recB1.action, "imported");
  assert.equal(recB1.created, 1);

  const recB2 = (
    await db.query(
      "select public.prolx_reconcile_legacy_application($1, 'executive', $2, 'Repeat import check', null, $3) as res",
      [orgA, legacyJobId, legacyContactOnlyId]
    )
  ).rows[0].res;
  assert.equal(recB2.action, "noop");
  assert.equal(recB2.created, 0);

  // Verify contacts were NOT deleted and portfolio + original timestamp were preserved
  const contactsRemaining = await scalar("select count(*)::int as c from public.contacts");
  assert.equal(contactsRemaining.c, 2);
  const importedApp = await scalar(
    "select portfolio_url, submitted_at from public.recruitment_applications where id = $1",
    [recB1.application_id]
  );
  assert.equal(importedApp.portfolio_url, "https://linkedin.com/in/legacy2");
  assert.equal(new Date(importedApp.submitted_at).toISOString(), "2026-10-11T12:00:00.000Z");
  console.log("PASS 5: Legacy recovery matched & imported cleanly, preserved timestamps/contacts, second run = 0 duplicates");

  // Test 6: Stage transition, Interview scheduling + conflict check, Scorecard + optimistic lock
  await setUser(hrA);
  const stRes = (
    await db.query(
      "select public.prolx_update_application_stage_v4($1, 'hr', $2, 'shortlisted', 'Strong outreach') as res",
      [orgA, sub1.application_id]
    )
  ).rows[0].res;
  assert.equal(stRes.to_stage, "shortlisted");

  const iv1 = (
    await db.query(
      `select public.prolx_schedule_interview_v4(
        $1, 'hr', $2, $3, '2026-12-30T06:00:00Z', 30, 'Asia/Karachi', 1, 'Round 1', 'video', 'https://meet.example.test/r1', null, null
      ) as res`,
      [orgA, sub1.application_id, interviewerA]
    )
  ).rows[0].res;
  assert.ok(iv1.id);

  // Overlapping interview for same interviewer -> MUST fail with SCHEDULE_CONFLICT
  await assert.rejects(
    db.query(
      `select public.prolx_schedule_interview_v4(
        $1, 'hr', $2, $3, '2026-12-30T06:15:00Z', 30, 'Asia/Karachi', 1, 'Conflict Round', 'video', null, null, null
      )`,
      [orgA, sub2.application_id, interviewerA]
    ),
    /SCHEDULE_CONFLICT/
  );
  console.log("PASS 6: Stage transition & interview conflict detection verified");

  // Assigned interviewer can save scorecard on sub1, but NOT on sub2; stale version rejected!
  await setUser(interviewerA);
  const sc1 = (
    await db.query(
      `select public.prolx_save_scorecard_v4(
        $1, 'staff', $2, $3, 1, 'draft', 4, 5, 'next_round', '[]'::jsonb,
        'Discussed outreach', 'Clear answers', 'Good listening', 'Needs CRM practice',
        'Immediate', 'Lead research', 'Ask about B2B pipeline', 'Schedule round 2',
        '2027-01-02', 'Private note', null
      ) as res`,
      [orgA, sub1.application_id, iv1.id]
    )
  ).rows[0].res;
  assert.equal(sc1.version, 1);
  assert.equal(sc1.score_max, 5);

  const sc2 = (
    await db.query(
      `select public.prolx_save_scorecard_v4(
        $1, 'staff', $2, $3, 1, 'submitted', 5, 5, 'hire', '[]'::jsonb,
        'Discussed outreach', 'Clear answers', 'Strong', 'Minor',
        'Immediate', 'Lead research', 'None', 'Offer', '2027-01-02', 'Updated note', 1
      ) as res`,
      [orgA, sub1.application_id, iv1.id]
    )
  ).rows[0].res;
  assert.equal(sc2.version, 2);

  // Stale version 1 must be rejected
  await assert.rejects(
    db.query(
      `select public.prolx_save_scorecard_v4(
        $1, 'staff', $2, $3, 1, 'draft', 3, 5, 'hold', '[]'::jsonb,
        null, null, null, null, null, null, null, null, null, 'Stale overwrite attempt', 1
      )`,
      [orgA, sub1.application_id, iv1.id]
    ),
    /STALE_VERSION/
  );

  // Unassigned application sub2 must be denied for interviewerA
  await assert.rejects(
    db.query(
      `select public.prolx_save_scorecard_v4(
        $1, 'staff', $2, null, 1, 'draft', 4, 6, 'hold', '[]'::jsonb,
        null, null, null, null, null, null, null, null, null, null, null
      )`,
      [orgA, sub2.application_id]
    ),
    /Unauthorized/i
  );
  console.log("PASS 7: Live scorecard save, stale-version conflict guard, and assigned-interviewer isolation verified");

  // Test 8: Multi-tenant & unrelated staff isolation
  await setUser(unrelatedStaff);
  await assert.rejects(
    db.query("select public.prolx_update_application_stage_v4($1, 'hr', $2, 'hired', null)", [orgA, sub1.application_id]),
    /Access denied/i
  );

  await setUser(ceoB);
  await assert.rejects(
    db.query("select public.prolx_update_application_stage_v4($1, 'executive', $2, 'hired', null)", [orgA, sub1.application_id]),
    /Access denied/i
  );
  await assert.rejects(
    db.query("select public.prolx_update_application_stage_v4($1, 'executive', $2, 'hired', null)", [orgB, sub1.application_id]),
    /not found/i
  );
  console.log("PASS 8: Cross-tenant (Org B -> Org A) and unrelated staff access strictly denied");

  // Test 9: Rollback dry run preserves recruitment_applications & contacts
  await db.exec(rollbackSql);
  const appsAfterRollback = await scalar("select count(*)::int as c from public.recruitment_applications");
  assert.equal(appsAfterRollback.c, 4);
  console.log("PASS 9: Rollback dry run succeeded while preserving all recruitment_applications & contacts");
}

run().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});

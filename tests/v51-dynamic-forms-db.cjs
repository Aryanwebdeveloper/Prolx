// Prolx V5.1 Dynamic Application Forms — Real PostgreSQL (PGlite) + Shared Validator Integration Test
const fs = require("fs");
const assert = require("node:assert/strict");
const ts = require("typescript");
const { PGlite } = require("@electric-sql/pglite");

// Load shared TS module src/lib/prolx-os/application-form.ts
function loadTs(relPath, mocks = {}) {
  const src = fs.readFileSync(relPath, "utf8");
  const out = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  const fn = new Function("require", "module", "exports", out);
  fn((id) => (mocks[id] ? mocks[id] : require(id)), mod, mod.exports);
  return mod.exports;
}

const recMod = loadTs("src/lib/prolx-os/recruitment.ts", {
  "./workspaces": { workspacePath: (g, s) => `/dashboard/workspaces/${g.workspace}?org=${g.organization_id}&section=${s}` },
});
const formMod = loadTs("src/lib/prolx-os/application-form.ts", { "./recruitment": recMod });

const v4Sql = fs.readFileSync("supabase/migrations/202612290001_prolx_v4_recruitment.sql", "utf8");
const v51Sql = fs.readFileSync("supabase/migrations/202612290002_prolx_v51_dynamic_application_forms.sql", "utf8");
const v51Rollback = fs.readFileSync("docs/v51-dynamic-forms-rollback.sql", "utf8");

async function run() {
  // ===== Part 1: Shared Validator & Presets Unit Checks =====
  const preset = formMod.buildSalesMarketingPreset();
  const presetCheck = formMod.validateFormConfig(preset);
  assert.equal(presetCheck.valid, true, "Sales & Marketing preset must be valid");

  // Hide email, require WhatsApp, add custom number & checkbox to test 0 and false
  const customCfg = JSON.parse(JSON.stringify(preset));
  customCfg.fields = customCfg.fields.map((f) =>
    f.key === "email" ? { ...f, state: "hidden" } : f
  );
  customCfg.fields.push(
    { id: "q_years", key: "years", label: "Years of experience", type: "number", state: "optional", isStandard: false, min: 0, max: 30 },
    { id: "q_relocate", key: "relocate", label: "Need hostel?", type: "checkbox", state: "optional", isStandard: false }
  );

  // Submitting hidden email MUST be rejected!
  const hiddenSubmit = formMod.validateApplicationAnswers(customCfg, {
    std_full_name: "Test Candidate",
    std_phone: "03001234567",
    std_email: "sneaky@example.test",
    q_onsite_havelian: "yes",
  });
  assert.equal(hiddenSubmit.ok, false);
  assert.match(hiddenSubmit.formError, /hidden field/i);

  // Submitting unknown field MUST be rejected!
  const unknownSubmit = formMod.validateApplicationAnswers(customCfg, {
    std_full_name: "Test Candidate",
    std_phone: "03001234567",
    q_onsite_havelian: "yes",
    fabricated_field: "hack",
  });
  assert.equal(unknownSubmit.ok, false);
  assert.match(unknownSubmit.formError, /unrecognized field/i);

  // Valid submission WITHOUT email, WITH legitimate 0 and false
  const validNoEmail = formMod.validateApplicationAnswers(customCfg, {
    std_full_name: "Ayesha Dynamic",
    std_phone: "03001234567",
    q_onsite_havelian: "lets_discuss",
    q_years: 0,
    q_relocate: false,
  });
  assert.equal(validNoEmail.ok, true, JSON.stringify(validNoEmail.fieldErrors));
  assert.equal(validNoEmail.canonical.email, null);
  assert.equal(validNoEmail.canonical.phoneE164, "+923001234567");
  assert.equal(validNoEmail.answersJson.q_years, 0);
  assert.equal(validNoEmail.answersJson.q_relocate, false);
  const yearsSnap = validNoEmail.answersSnapshot.find((s) => s.id === "q_years");
  assert.equal(yearsSnap.answered, true);
  assert.equal(yearsSnap.displayValue, "0");
  const relocateSnap = validNoEmail.answersSnapshot.find((s) => s.id === "q_relocate");
  assert.equal(relocateSnap.answered, true);
  assert.equal(relocateSnap.displayValue, "No");
  console.log("PASS A: Shared form validator (hidden/unknown rejection, 0/false handling, nullable email)");

  // Reject script tags & duplicate choices
  const badCfg = {
    schemaVersion: 1,
    fields: [
      {
        id: "q_bad",
        key: "bad",
        label: "<script>alert(1)</script>",
        type: "dropdown",
        state: "required",
        isStandard: false,
        choices: [
          { id: "c1", label: "Yes", value: "yes" },
          { id: "c2", label: "yes", value: "yes2" },
        ],
      },
    ],
  };
  const badCheck = formMod.validateFormConfig(badCfg);
  assert.equal(badCheck.valid, false);
  assert.ok(badCheck.errors.length >= 2);
  console.log("PASS B: Malicious HTML/script labels and duplicate choices rejected");

  // ===== Part 2: Real PostgreSQL (PGlite) Migration + RPC Verification =====
  const db = new PGlite();
  const orgA = "7dcdaad3-99e9-465f-afea-4e15247bb02a";
  const orgB = "11111111-1111-4111-8111-111111111111";
  const ceoA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
  const hrA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
  const staffA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4";
  const ceoB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
  const job1 = "f7d1bddd-5979-4c78-8681-f32e87966f98";
  const job2 = "f7d1bddd-5979-4c78-8681-f32e87966f99";
  const closedJob = "ed6c3ea5-bd51-484b-a44e-cef1ebf3860f";

  await db.exec(`
    create role anon; create role authenticated; create schema auth;
    create table public.test_session (uid uuid);
    insert into public.test_session values ('${ceoA}');
    create function auth.uid() returns uuid language sql stable as $$ select uid from public.test_session limit 1 $$;
    create table public.organizations (id uuid primary key, slug text unique not null, name text not null, timezone text default 'Asia/Karachi');
    insert into public.organizations values ('${orgA}','prolx','Prolx Limited'),('${orgB}','other','Other Org');
    create table public.profiles (id uuid primary key, full_name text, email text, role text, status text default 'active');
    insert into public.profiles values ('${ceoA}','Aryan','ceo@prolx.test','admin','active'),('${hrA}','Sara','hr@prolx.test','hr_manager','active'),('${staffA}','Bilal','staff@prolx.test','staff','active'),('${ceoB}','Other','ceo@other.test','admin','active');
    create table public.workspace_roles (profile_id uuid, organization_id uuid, workspace text, revoked_at timestamptz);
    insert into public.workspace_roles values ('${ceoA}','${orgA}','executive',null),('${hrA}','${orgA}','hr',null),('${ceoB}','${orgB}','executive',null);
    create function public.prolx_can(p_workspace text, p_org uuid, p_department uuid default null) returns boolean language sql stable as $$
      select exists (select 1 from public.workspace_roles where profile_id=auth.uid() and organization_id=p_org and workspace=p_workspace and revoked_at is null);
    $$;
    create function public.prolx_require(p_workspace text, p_org uuid) returns void language plpgsql as $$
    begin if not public.prolx_can(p_workspace, p_org) then raise exception 'denied' using errcode='42501'; end if; end; $$;
    create table public.prolx_audit_logs (id bigserial primary key, organization_id uuid, workspace text, action text, resource text, resource_id text, changes jsonb, created_at timestamptz default now());
    create function public.prolx_audit(p_org uuid, p_ws text, p_act text, p_res text, p_rid text, p_chg jsonb) returns void language sql as $$
      insert into public.prolx_audit_logs (organization_id, workspace, action, resource, resource_id, changes) values (p_org,p_ws,p_act,p_res,p_rid,p_chg);
    $$;
    create table public.contacts (id uuid primary key default gen_random_uuid(), name text, email text, phone text, service text, budget text, message text, status text default 'New', created_at timestamptz default now());
    create table public.career_jobs (id uuid primary key default gen_random_uuid(), title text not null, department text, location text, type text, requirements text, description text, status text default 'Open', created_at timestamptz default now());
    create table public.recruitment_applications (id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), job_id uuid references public.career_jobs(id) on delete set null, candidate_name text not null, candidate_email text not null, portfolio_url text, cv_notes text, stage text default 'applied', rating integer, interview_notes text, assigned_to uuid, created_at timestamptz default now(), updated_at timestamptz default now());
    insert into public.career_jobs (id, title, department, location, type, status) values
      ('${job1}','Sales And Marketing','Marketing','BIC Aust','Internship','Open'),
      ('${job2}','Sales And Marketing','Marketing','Remote','Full-time','Open'),
      ('${closedJob}','Full Stack Developer','Engineering','BIC Aust','Full-time','Closed');
  `);

  await db.exec(v4Sql);
  await db.exec(v51Sql);
  console.log("PASS 1: V4 + V5.1 migrations applied cleanly");

  const setUser = (uid) => db.query("update public.test_session set uid = $1", [uid]);
  const scalar = async (q, args = []) => (await db.query(q, args)).rows[0];

  // Test 2: Save custom form on existing internship (same ID), verify version bump & closed job stays Closed
  const savedForm = (
    await db.query("select public.prolx_save_job_form_v51($1, 'executive', $2, $3::jsonb, 1) as res", [
      orgA, job1, JSON.stringify(customCfg),
    ])
  ).rows[0].res;
  assert.equal(savedForm.version, 2);
  assert.equal(savedForm.status, "Open");

  // Editing closed job's form MUST NOT reopen it!
  const closedEdit = (
    await db.query("select public.prolx_save_job_form_v51($1, 'executive', $2, $3::jsonb, 1) as res", [
      orgA, closedJob, JSON.stringify(customCfg),
    ])
  ).rows[0].res;
  assert.equal(closedEdit.status, "Closed");

  // Concurrent edit by HR with stale version 1 MUST fail!
  await setUser(hrA);
  await assert.rejects(
    db.query("select public.prolx_save_job_form_v51($1, 'hr', $2, $3::jsonb, 1)", [
      orgA, job1, JSON.stringify(customCfg),
    ]),
    /STALE_FORM_VERSION/
  );
  console.log("PASS 2: Form save preserves job ID/status, bumps version, and blocks stale concurrent edits");

  // Test 3: Stale public form version (1 vs 2) MUST be rejected with FORM_VERSION_CHANGED
  await assert.rejects(
    db.query(
      `select public.prolx_submit_career_application_v51(
        $1, 'Ayesha Dynamic', null, '03001234567', '+923001234567', null, null,
        'whatsapp', true, false, null, null, null, null, 'idem-stale', 'h1', 'careers_web',
        1, $2::jsonb, $3::jsonb
      )`,
      [job1, JSON.stringify(validNoEmail.answersJson), JSON.stringify(validNoEmail.answersSnapshot)]
    ),
    /FORM_VERSION_CHANGED/
  );

  // Test 4: Valid submission WITHOUT email (email hidden!) -> 1 row, 0 applicant ack emails, 1 HR alert
  const subNoEmail = (
    await db.query(
      `select public.prolx_submit_career_application_v51(
        $1, 'Ayesha Dynamic', null, '03001234567', '+923001234567', null, null,
        'whatsapp', true, false, null, null, null, null, 'idem-no-email', 'h2', 'careers_web',
        2, $2::jsonb, $3::jsonb
      ) as res`,
      [job1, JSON.stringify(validNoEmail.answersJson), JSON.stringify(validNoEmail.answersSnapshot)]
    )
  ).rows[0].res;
  assert.equal(subNoEmail.has_email, false);
  assert.match(subNoEmail.receipt_code, /^PLX-APP-/);
  const ackCount = await scalar(
    "select count(*)::int as c from public.recruitment_communications where application_id=$1 and template_key='applicant_acknowledgement'",
    [subNoEmail.application_id]
  );
  assert.equal(ackCount.c, 0, "Must NOT queue applicant email when email is hidden/null");
  console.log("PASS 3 & 4: Stale form rejected; valid submission without email succeeded with 0 applicant ack emails");

  // Test 5: Both contact fields off + unnamed anonymous applications (2 separate applicants -> no empty-contact collision!)
  const anon1 = (
    await db.query(
      `select public.prolx_submit_career_application_v51(
        $1, null, null, null, null, null, null, 'email', false, false,
        null, null, null, null, 'idem-anon-1', 'ha1', 'careers_web', 2, '{"q_onsite_havelian":"yes"}'::jsonb, '[]'::jsonb
      ) as res`,
      [job1]
    )
  ).rows[0].res;
  const anon2 = (
    await db.query(
      `select public.prolx_submit_career_application_v51(
        $1, null, null, null, null, null, null, 'email', false, false,
        null, null, null, null, 'idem-anon-2', 'ha2', 'careers_web', 2, '{"q_onsite_havelian":"no"}'::jsonb, '[]'::jsonb
      ) as res`,
      [job1]
    )
  ).rows[0].res;
  assert.notEqual(anon1.application_id, anon2.application_id);
  console.log("PASS 5: Anonymous submissions with both contact fields hidden succeeded without collision");

  // Test 6: Second identically titled opening (job2) with email required, phone hidden -> isolated counts
  const subJob2 = (
    await db.query(
      `select public.prolx_submit_career_application_v51(
        $1, 'Usman EmailOnly', 'usman@example.test', null, null, null, 'Ready to start.', 'email', false, true,
        null, null, null, null, 'idem-job2', 'hj2', 'careers_web', 1, '{}'::jsonb, '[]'::jsonb
      ) as res`,
      [job2]
    )
  ).rows[0].res;
  assert.equal(subJob2.job_id, job2);
  const c1 = await scalar("select count(*)::int as c from public.recruitment_applications where job_id=$1", [job1]);
  const c2 = await scalar("select count(*)::int as c from public.recruitment_applications where job_id=$1", [job2]);
  assert.equal(c1.c, 3);
  assert.equal(c2.c, 1);
  console.log("PASS 6: Identically titled openings maintain strictly isolated counts and form rules");

  // Test 7: Unauthorized staff & Org B denied form edit
  await setUser(staffA);
  await assert.rejects(
    db.query("select public.prolx_save_job_form_v51($1, 'hr', $2, $3::jsonb, 2)", [orgA, job1, JSON.stringify(customCfg)]),
    /denied/i
  );
  await setUser(ceoB);
  await assert.rejects(
    db.query("select public.prolx_save_job_form_v51($1, 'executive', $2, $3::jsonb, 2)", [orgA, job1, JSON.stringify(customCfg)]),
    /denied/i
  );
  console.log("PASS 7: Cross-tenant & unauthorized staff strictly denied form modification");

  // Test 8: V5.1 Rollback preserves all submitted answers
  await db.exec(v51Rollback);
  const snapSurvived = await scalar("select answers_snapshot from public.recruitment_applications where id=$1", [subNoEmail.application_id]);
  assert.ok(Array.isArray(snapSurvived.answers_snapshot) && snapSurvived.answers_snapshot.length > 0);
  console.log("PASS 8: V5.1 rollback dry run succeeded while preserving all answers_snapshot records");
}

run().catch((err) => {
  console.error("V5.1 DB TEST FAILED:", err);
  process.exit(1);
});

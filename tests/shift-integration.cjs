// Run with @electric-sql/pglite on NODE_PATH. No external database.
const { PGlite } = require("@electric-sql/pglite"),
  fs = require("fs"),
  assert = require("node:assert/strict");
const org = crypto.randomUUID(),
  actor = crypto.randomUUID(),
  pin = crypto.randomUUID();
const sql = fs.readFileSync(
  "supabase/migrations/202612180001_shift_recovery.sql",
  "utf8",
);
const hav = fs
  .readFileSync(
    "supabase/migrations/202612040001_prolx_attendance_3_0.sql",
    "utf8",
  )
  .match(
    /create or replace function public.prolx_haversine_meters[\s\S]*?\$\$;/,
  )[0];
const prior = fs.readFileSync(
  "supabase/migrations/202612040003_prolx_attendance_location_fix.sql",
  "utf8",
);
const engine = prior.slice(
  prior.indexOf(
    "create or replace function public.prolx_recalculate_attendance_totals",
  ),
  prior.indexOf("-- 6. Fix prolx_attendance_heartbeat"),
);
async function run() {
  const db = new PGlite();
  const scalar = async (q, args = []) => (await db.query(q, args)).rows[0].v;
  await db.exec(`
create role anon;create role authenticated;create schema auth;
create function auth.uid() returns uuid language sql as $$select '${actor}'::uuid$$;
create function prolx_require(text,uuid) returns void language plpgsql as $$begin if $2 is distinct from '${org}'::uuid then raise exception 'denied';end if;end$$;
create table organizations(id uuid,slug text,timezone text);
insert into organizations values('${org}','prolx','Asia/Karachi');
create table employees(organization_id uuid,profile_id uuid,office_id uuid);
insert into employees values('${org}','${actor}','${pin}');
create table attendance_policies(organization_id uuid,gps_verification_required boolean,gps_accuracy_m int,entry_radius_m int,exit_radius_m int);
insert into attendance_policies values('${org}',true,50,100,200);
create table offices(id uuid,organization_id uuid,active boolean,name text,latitude float8,longitude float8,entry_radius_m int,exit_radius_m int,gps_accuracy_m int);
insert into offices values('${pin}','${org}',true,'Test',0,0,100,200,50),(gen_random_uuid(),'${org}',true,'Other',0,1,100,200,50);
create table work_location_requests(like offices,location_type text,profile_id uuid,status text,starts_on date,ends_on date,created_at timestamptz);
create table attendance(id uuid default gen_random_uuid(),user_id uuid,date date,archived_at timestamptz,engine_version int default 2,check_in timestamptz,check_out timestamptz);
create unique index attendance_single_open_v2 on attendance(user_id) where archived_at is null and engine_version=2 and check_in is not null and check_out is null;
create table attendance_events(id uuid primary key,attendance_id uuid,profile_id uuid,organization_id uuid,event_type text,occurred_at timestamptz,quarantined boolean);
create table break_sessions(id uuid,break_type text,started_at timestamptz,ended_at timestamptz,attendance_id uuid);
${hav}
create table attendance_device_sessions(organization_id uuid,profile_id uuid,device_session_id text,location_state text,work_location_name text,nearest_office_name text,last_confirmed_location text,last_distance_m int,last_accuracy_m int,last_verified_at timestamptz,last_seen_at timestamptz,is_active boolean,primary key(organization_id,profile_id,device_session_id));
create table attendance_corrections(id uuid,organization_id uuid,profile_id uuid,status text,reviewed_by uuid,reviewed_at timestamptz,review_note text,reason text,business_date date,proposed_check_in timestamptz,proposed_check_out timestamptz);
alter table attendance add notes text,add unique(user_id,date);
create table audit_fixture(evidence jsonb);
create function prolx_audit(uuid,text,text,text,text,jsonb) returns void language sql as $$insert into public.audit_fixture values($6)$$;
create table work_schedules(organization_id uuid,is_default boolean,start_time time,end_time time,created_at timestamptz);
alter table attendance_policies add late_grace_minutes int,add reset_generation int,add policy_version int;
alter table break_sessions alter column id set default gen_random_uuid(),add is_paid boolean;
alter table attendance add status text,add created_by uuid,add sessions jsonb,add tracking_status text,add work_mode text,add reset_generation int,add total_minutes int,add office_id uuid,add work_location_name text,add nearest_office_id uuid,add nearest_office_name text,add last_confirmed_location text,add location_confidence text,add location_state text,add last_verified_at timestamptz,add last_heartbeat_at timestamptz,add last_distance_m int,add last_accuracy_m int,add device_session_id text,add scheduled_minutes int,add policy_version int,add checkout_reason text;
alter table attendance_events add reset_generation int,add latitude float8,add longitude float8,add accuracy_m float8,add distance_m int,add location_state text,add work_location_id uuid,add work_location_name text,add nearest_office_name text,add source text,add device_session_id text,add evidence_confidence text,add effective_at timestamptz,add confirmed_at timestamptz,add metadata jsonb;
create table attendance_intervals(id uuid default gen_random_uuid(),organization_id uuid,attendance_id uuid,profile_id uuid,interval_category text,started_at timestamptz,ended_at timestamptz,duration_seconds int,verification_state text,work_location_id uuid,work_location_name text,nearest_office_name text,source text,last_reliable_inside_at timestamptz,evidence_confidence text,policy_version int);
alter table attendance add span_minutes int,add active_session_minutes int,add inactive_gap_minutes int,add office_presence_minutes int,add verified_work_minutes int,add outside_office_minutes int,add break_minutes int,add unverified_minutes int,add approved_external_minutes int,add potential_overtime_minutes int;
${engine}`);
  await db.exec(sql);
  const rows = () =>
    scalar("select count(*)::int v from attendance where check_out is null");
  const state = () => scalar("select prolx_shift_status($1) v", [org]);
  const call = (
    key = crypto.randomUUID(),
    d = 35,
    a = 8,
    type = "check_in",
    session = null,
    time = new Date().toISOString(),
    company = org,
  ) =>
    scalar(
      "select prolx_record_attendance_v3($1,$2,$3,null,0,$4,$5,null,$6,'manual',$7) v",
      [company, key, type, (d * 180) / Math.PI / 6371000, a, time, { session }],
    );
  for (const [d, a, result] of [
    [35, 8, "strong_inside"],
    [145, 8, "strong_outside"],
    [95, 15, "boundary_uncertain"],
    [105, 15, "boundary_uncertain"],
    [90, 10, "strong_inside"],
    [110, 10, "boundary_uncertain"],
    [1, 99, "low_accuracy"],
    [111195, 5, "strong_outside"],
  ]) {
    const r = await scalar(
      "select prolx_verify_location_server($1,$2,current_date,0,$3,$4) v",
      [org, actor, (d * 180) / Math.PI / 6371000, a],
    );
    console.log(d, a, r.classification, r.distance_m);
    assert.equal(r.classification, result);
    if (result !== "strong_inside")
      assert.equal((await call(undefined, d, a)).blocked, true);
  }
  await assert.rejects(
    call(undefined, 35, 8, "check_in", null, "2020-01-01T00:00:00Z"),
    /expired/,
  );
  await assert.rejects(
    call(undefined, 35, 8, "check_in", null, undefined, crypto.randomUUID()),
    /denied/,
  );
  await db.exec("update offices set latitude=null where name='Test'");
  assert.equal((await call()).classification, "no_locations");
  assert.equal(await rows(), 0);
  await db.exec("update offices set latitude=0 where name='Test'");
  // Run actual Next route with an in-memory Supabase adapter and synthetic identity.
  const ts = require("typescript");
  const route = ts.transpileModule(
    fs.readFileSync("src/app/api/attendance/event/route.ts", "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText;
  const api = {};
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: actor } } }) },
    rpc: async (name, p) => {
      try {
        if (name === "prolx_shift_status")
          return {
            data: await scalar("select prolx_shift_status($1) v", [p.p_org]),
          };
        assert.equal(name, "prolx_record_attendance_v3");
        return {
          data: await scalar(
            "select prolx_record_attendance_v3($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) v",
            [
              p.p_org,
              p.p_event,
              p.p_type,
              p.p_break,
              p.p_lat,
              p.p_lng,
              p.p_accuracy,
              p.p_device_session,
              p.p_occurred_at,
              p.p_source,
              p.p_metadata,
            ],
          ),
        };
      } catch (error) {
        return { error };
      }
    },
  };
  require("node:vm").runInNewContext(route, {
    exports: api,
    require: (m) =>
      m.endsWith("supabase/server")
        ? { createClient: async () => client }
        : require(m),
    URL,
    Response,
  });
  const post = async (i, d = 35) =>
    api.POST(
      new Request("http://localhost/api/attendance/event", {
        method: "POST",
        body: JSON.stringify({
          orgId: org,
          eventId: crypto.randomUUID(),
          eventType: "check_in",
          lat: 0,
          lng: (d * 180) / Math.PI / 6371000,
          accuracy: 8,
          source: "manual",
          deviceSessionId: "device-" + (i % 2),
          occurredAt: new Date().toISOString(),
          employeeId: crypto.randomUUID(),
          inside: true,
          radius: 99999,
        }),
      }),
    );
  const blocked = await post(1, 145);
  assert.equal((await blocked.json()).blocked, true);
  assert.equal(await rows(), 0);
  const status = async (id) =>
    api.GET(new Request("http://localhost/api/attendance/event?org=" + id));
  assert.equal((await status(crypto.randomUUID())).status, 403);
  const responses = await Promise.all(
    Array.from({ length: 10 }, (_, i) => post(i)),
  );
  const outcomes = await Promise.all(responses.map((r) => r.json()));
  console.log(
    "HTTP",
    responses.map((r) => r.status).join(","),
    "open",
    await rows(),
    "conflicts",
    outcomes.filter((x) => x.already_open).length,
  );
  assert.equal(
    (await (await status(org)).json()).session,
    (await state()).session,
  );

  assert.equal(await rows(), 1);
  assert.equal(outcomes.filter((x) => x.already_open).length, 9);
  const first = await state();
  await db.exec("update attendance set date=current_date-1");
  assert.equal((await state()).session, first.session);
  await db.exec(
    "update attendance set date=(now() at time zone 'Asia/Karachi')::date",
  );
  await db.query(
    "select prolx_record_attendance_v3($1,$2,'start_break','lunch',p_metadata:=$3)",
    [org, crypto.randomUUID(), { session: first.session }],
  );
  assert.equal((await state()).pause.break_type, "lunch");
  await db.query(
    "select prolx_record_attendance_v3($1,$2,'end_break',p_metadata:=$3)",
    [org, crypto.randomUUID(), { session: first.session }],
  );
  assert.equal((await state()).pause, null);
  console.log("PASS actual v3 SQL with totals, lunch break and resume");
  const args = [
    crypto.randomUUID(),
    35,
    8,
    "check_out",
    first.session,
    new Date().toISOString(),
  ];
  const closed = await call(...args);
  assert.deepEqual(await call(...args), closed);
  assert.equal(await rows(), 0);
  await call();
  await assert.rejects(
    call(crypto.randomUUID(), ...args.slice(1)),
    /Shift changed/,
  );
  await assert.rejects(call(args[0], 36, ...args.slice(2)), /key already/);
  assert.equal(await rows(), 1);
  assert.notEqual((await state()).session, first.session);
  assert.equal((await state()).attendance_id, first.attendance_id);
  assert.equal(
    await scalar("select jsonb_array_length(sessions) v from attendance"),
    2,
  );
  assert.equal(
    await scalar(
      "select count(*)::int v from attendance_events where event_type='check_out'",
    ),
    1,
  );
  assert.equal(
    await scalar(
      "select count(*)::int v from attendance_intervals where ended_at is null",
    ),
    1,
  );
  console.log(
    "PASS 10 queued calls, one open shift, overnight recovery, one close, same-day reopen and delayed checkout rejected",
  );
  const staff=crypto.randomUUID(),request=crypto.randomUUID()
 await db.query("insert into employees values($1,$2,$3)",[org,staff,pin])
 await db.query("insert into attendance_corrections(id,organization_id,profile_id,status,reason,business_date,proposed_check_in,proposed_check_out) values($1,$2,$3,'pending','GPS unavailable for test',current_date-1,now()-interval '24 hours',now()-interval '23 hours')",[request,org,staff])
 const review=workspace=>db.query("select prolx_review_attendance_correction($1,$2,$3,'approved','Reviewed fixture')",[org,workspace,request])
 await assert.rejects(review("staff"),/denied/)
 await review("hr")
 const audit=await scalar("select evidence v from audit_fixture")
 assert.equal(audit.actor,actor)
 assert.equal(audit.before.id,null)
 assert.ok(audit.after.check_out)
 assert.equal(audit.reason,"GPS unavailable for test")
 console.log("PASS correction denial and HR decision with before/after, actor and reason")
  await db.exec(fs.readFileSync("docs/shift-rollback.sql", "utf8"));
  await db.exec(sql);
  console.log("PASS rollback and reapply");
  await db.close();
}
run().catch((e) => {
  console.error(e.message, e.where, e.position);
  process.exitCode = 1;
});

import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const modulePath = process.env.PROLX_PGLITE_MODULE;
const { PGlite } = await import(modulePath ? pathToFileURL(resolve(modulePath)).href : '@electric-sql/pglite');
process.on('uncaughtException', (error) => {
  console.error(error.stack, error.where ?? '', error.internalQuery ?? error.query ?? '');
  process.exitCode = 1;
});
const db = await PGlite.create();
const migrationDir = new URL('../../supabase/migrations/', import.meta.url);
const migrations = (await readdir(migrationDir)).filter((file) => /^\d.*\.sql$/.test(file)).sort();

await db.exec(`
  create role anon;
  create role authenticated;
  create role service_role bypassrls;
  create schema auth;
  create schema storage;
  grant usage on schema public, auth, storage to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb, created_at timestamptz default now(), updated_at timestamptz default now());
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create table storage.buckets (id text primary key, name text, public boolean);
  create table storage.objects (id uuid primary key, bucket_id text, name text, owner uuid);
  alter table storage.objects enable row level security;
  create function storage.foldername(text) returns text[] language sql immutable as $$ select string_to_array($1, '/') $$;
  create publication supabase_realtime;
`);

async function apply(file) {
  const sql = await readFile(new URL(file, migrationDir), 'utf8');
  try { await db.exec(sql); }
  catch (error) { throw new Error(`${file}: ${error.message} (position ${error.position ?? 'unknown'})`); }
}

const admin = '00000000-0000-4000-8000-000000000001';
const employee = '00000000-0000-4000-8000-000000000002';
const lead = '00000000-0000-4000-8000-000000000003';
const client = '00000000-0000-4000-8000-000000000004';
const secondEmployee = '00000000-0000-4000-8000-000000000005';
const ids = [admin, employee, lead, client, secondEmployee];

for (const file of migrations.filter((file) => !file.startsWith('20261203'))) await apply(file);
for (const [index, id] of ids.entries()) {
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`,
    [id, `test-${index}@example.test`, JSON.stringify({ full_name: `Test ${index}`, role: ['admin','staff','staff','client','staff'][index] })]);
}
await db.exec(`update public.profiles set status='active'`);
for (const file of migrations.filter((file) => file.startsWith('20261203'))) await apply(file);

const sql = async (query, args = []) => (await db.query(query, args)).rows;
async function first(query, args = []) { return Object.values((await sql(query, args))[0])[0]; }
async function as(user, role = 'authenticated') {
  await db.exec('reset role');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user || '']);
  await db.exec(`set role ${role}`);
}

await as(employee);
const org = await first('select organization_id from public.prolx_workspaces()');
await assert.rejects(sql(`update public.profiles set role='admin' where id=$1`, [employee]), { code: '42501' });
assert.equal(await first('select public.is_admin()'), false);
await as(admin);
const deptA = await first(`select public.prolx_save_department($1,'Engineering')`, [org]);
const deptB = await first(`select public.prolx_save_department($1,'Design')`, [org]);
await sql(`select public.prolx_save_employee($1,'executive',$2,$3,'Developer')`, [org, employee, deptA]);
await sql(`select public.prolx_save_employee($1,'executive',$2,$3,'Designer')`, [org, secondEmployee, deptB]);
const assignment = await first(`select public.prolx_assign_role($1,$2,'team',$3,null)`, [org, lead, deptA]);
await sql(`select public.prolx_assign_role($1,$2,'sales',null,null)`, [org, lead]);
await sql(`select public.prolx_assign_role($1,$2,'hr',null,null)`, [org, employee]);
await sql(`select public.prolx_assign_role($1,$2,'finance',null,null)`, [org, lead]);
const leaveType = await first(`select public.prolx_create_leave_type($1,'executive','Annual leave',true)`, [org]);
await sql(`select public.prolx_credit_leave($1,'executive',$2,$3,16)`, [org, employee, leaveType]);
const projectA = await first(`select public.prolx_create_project($1,'executive',$2,$3,'Client rollout',null)`, [org, deptA, client]);
const projectB = await first(`select public.prolx_create_project($1,'executive',$2,null,'Internal design',null)`, [org, deptB]);
const taskA = await first(`select public.prolx_create_task($1,'executive',null,$2,$3,'Write tests',null)`, [org, projectA, employee]);

await as(lead);
assert.deepEqual((await sql(`select name from public.prolx_projects($1,'team',$2,'',0)`, [org, deptA])).map((r) => r.name), ['Client rollout']);
await assert.rejects(sql(`select * from public.prolx_projects($1,'team',$2,'',0)`, [org, deptB]), { code: '42501' });
await assert.rejects(sql(`select public.prolx_update_project($1,'team',$2,$3,'planned','active')`, [org, deptA, projectB]), { code: '42501' });
await assert.rejects(sql('select * from public.projects'), { code: '42501' });
await sql(`select public.prolx_save_lead($1,'sales',null,'Prospect','prospect@example.test','Referral',null,null)`, [org]);
assert.equal((await sql(`select * from public.prolx_leads($1,'sales','',0)`, [org])).length, 1);

await as(employee);
await sql(`select public.prolx_update_task($1,'staff',null,$2,'todo','in_progress')`, [org, taskA]);
await sql(`select public.prolx_update_task($1,'staff',null,$2,'in_progress','review')`, [org, taskA]);
await assert.rejects(sql(`select public.prolx_update_task($1,'staff',null,$2,'review','done')`, [org, taskA]), { code: '42501' });
const event = '00000000-0000-4000-8000-000000000010';
const attendance = await first(`select public.prolx_record_attendance($1,$2,'check_in')`, [org, event]);
assert.equal(await first(`select public.prolx_record_attendance($1,$2,'check_in')`, [org, event]), attendance);
await assert.rejects(sql(`select public.prolx_record_attendance($1,gen_random_uuid(),'check_in')`, [org]), { code: '22023' });
await sql(`select public.prolx_record_attendance($1,gen_random_uuid(),'start_break','lunch')`, [org]);
assert.equal(await first(`select on_break from public.prolx_attendance($1,'staff',0)`, [org]), true);
await sql(`select public.prolx_record_attendance($1,gen_random_uuid(),'end_break')`, [org]);
await sql(`select public.prolx_record_attendance($1,gen_random_uuid(),'check_out')`, [org]);
assert.ok(await first(`select check_out from public.prolx_attendance($1,'staff',0)`, [org]));

const leaveRequest = await first(`select public.prolx_request_leave($1,$2,current_date+30,current_date+30,8)`, [org, leaveType]);
await assert.rejects(sql(`select public.prolx_request_leave($1,$2,current_date+30,current_date+31,8)`, [org, leaveType]), { code: '22023' });
await assert.rejects(sql(`select public.prolx_review_leave($1,'hr',$2,'approved')`, [org, leaveRequest]), { code: '42501' });
await as(admin);
await sql(`select public.prolx_review_leave($1,'executive',$2,'approved')`, [org, leaveRequest]);
await assert.rejects(sql(`select public.prolx_review_leave($1,'executive',$2,'approved')`, [org, leaveRequest]), { code: '22023' });
assert.equal((await first(`select public.prolx_executive_metrics($1)`, [org])).pendingLeave, 0);
await as(employee);
assert.equal(Number(await first(`select available_hours from public.prolx_leave_types($1,'staff')`, [org])), 8);
await assert.rejects(sql(`select public.prolx_run_job('publish-blog')`), { code: '42501' });

const invoiceDetails = { client_id: client, tax_rate: 10, discount: 1.5, items: [{ description: 'Service', quantity: 3, unit_price: 7.25 }] };
await assert.rejects(sql(`select public.prolx_save_invoice('finance',null,$1::jsonb)`, [invoiceDetails]), { code: '42501' });
await as(lead);
const savedInvoice = await first(`select public.prolx_save_invoice('finance',null,$1::jsonb)`, [invoiceDetails]);
assert.equal(savedInvoice.invoice.total, 22.43);
assert.equal((await sql(`select * from public.prolx_invoices($1,'finance','',0)`, [org])).length, 1);
await as(client);
assert.equal((await sql(`select * from public.prolx_invoices($1,'client','',0)`, [org])).length, 0);
await as(lead);
await assert.rejects(sql(`select public.prolx_save_invoice('finance',$1,$2::jsonb)`, [savedInvoice.invoice.id, { items: [{ description: 'Broken', quantity: -1, unit_price: 7.25 }] }]), { code: '22023' });
await sql(`select public.prolx_save_invoice('finance',$1,'{"before":"draft","status":"sent"}'::jsonb)`, [savedInvoice.invoice.id]);

await as(client);
assert.deepEqual((await sql(`select name from public.prolx_projects($1,'client',null,'',0)`, [org])).map((r) => r.name), ['Client rollout']);
assert.equal((await sql(`select * from public.prolx_invoices($1,'client','',0)`, [org])).length, 1);
assert.equal((await sql(`select description from public.invoice_items where invoice_id=$1`, [savedInvoice.invoice.id]))[0].description, 'Service');
await assert.rejects(sql(`select * from public.prolx_tasks($1,'client',null,'',0)`, [org]), { code: '42501' });
await assert.rejects(sql(`select * from public.prolx_leads($1,'client','',0)`, [org]), { code: '42501' });
await as(admin);
await sql(`select public.prolx_revoke_role($1,$2)`, [org, assignment]);
await as(lead);
await assert.rejects(sql(`select * from public.prolx_projects($1,'team',$2,'',0)`, [org, deptA]), { code: '42501' });

await as(null, 'anon');
await sql(`insert into public.contacts(name,email,message) values ('Visitor','visitor@example.test','Detailed inquiry')`);
await assert.rejects(sql('select * from public.contacts'), { code: '42501' });
await assert.rejects(sql('select * from public.consultations'), { code: '42501' });
const date = await first(`select d::date::text from generate_series((now() at time zone 'Asia/Karachi')::date+1, (now() at time zone 'Asia/Karachi')::date+7, interval '1 day') d where extract(isodow from d) between 1 and 5 limit 1`);
const booking = `insert into public.consultations(type,date,time,name,email,project_desc) values ('discovery',$1,'9:00 AM','Visitor','visitor@example.test','Detailed project')`;
await sql(booking, [date]);
await assert.rejects(sql(booking, [date]), { code: '23505' });
assert.deepEqual(await sql('select * from public.consultation_occupied_slots()'), [{ date, time: '9:00 AM' }]);

await as(admin);
await sql(`insert into public.blog_posts(title,slug,status,scheduled_at) values ('Due','due','Scheduled',now()-interval '1 minute'), ('Future','future','Scheduled',now()+interval '1 hour')`);
await as(null, 'service_role');
assert.equal((await first(`select public.prolx_run_job('publish-blog')`)).status, 'succeeded');
await as(null, 'anon');
assert.deepEqual((await sql('select slug from public.blog_posts')).map((item) => item.slug), ['due']);

await as(null, 'postgres');
const newId = '00000000-0000-4000-8000-000000000020';
await sql(`insert into auth.users(id,email,raw_user_meta_data) values ($1,'signup@example.test','{"role":"admin"}')`, [newId]);
assert.deepEqual(await sql(`select role,status from public.profiles where id=$1`, [newId]), [{ role: 'client', status: 'pending' }]);

await db.close();
console.log(`Verified ${migrations.length} migrations, workspace isolation, attendance, leave, billing, publication and intake in disposable PostgreSQL.`);

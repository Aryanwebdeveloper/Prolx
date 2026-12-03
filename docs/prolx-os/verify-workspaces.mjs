import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout } from 'node:timers/promises';

const runner = process.env.PROLX_PLAYWRIGHT_MODULE;
const { chromium } = await import(runner ? pathToFileURL(resolve(runner)).href : 'playwright-core');
const org = '00000000-0000-4000-8000-000000000001';
const department = '00000000-0000-4000-8000-000000000002';
const members = [
  { id: '00000000-0000-4000-8000-000000000010', role: 'admin', workspaces: ['executive', 'hr', 'management', 'team', 'staff', 'sales', 'finance'] },
  { id: '00000000-0000-4000-8000-000000000011', role: 'client', workspaces: ['client'] },
];
const project = { id: '00000000-0000-4000-8000-000000000003', name: 'Fixture project', department: 'Design', status: 'active', task_count: 1, completed_tasks: 0 };
const leadRows = [];
const accounts = members.map((member) => ({ id: member.id, role: member.role, full_name: `Fixture ${member.role}`, email: `${member.role}@example.test`, status: 'active' }));
const api = createServer(async (request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1');
  const send = (status, body) => {
    response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify(body));
  };
  const raw = request.headers.authorization?.split(' ')[1];
  let subject;
  try { subject = JSON.parse(Buffer.from(raw?.split('.')[1] ?? '', 'base64url').toString()).sub; } catch {}
  const member = members.find((item) => item.id === subject);
  if (url.pathname === '/auth/v1/user') {
    if (!member) return send(401, { message: 'Missing fixture session' });
    return send(200, { id: member.id, aud: 'authenticated', email: `${member.role}@example.test`, role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' });
  }
  if (url.pathname === '/rest/v1/profiles') {
    return send(200, request.headers.accept?.includes('object') ? accounts.find((item) => item.id === member?.id) : accounts.filter((item) => item.id === member?.id));
  }
  if (url.pathname === '/rest/v1/departments') return send(200, [{ id: department, name: 'Design', organization_id: org }]);
  if (!member || !url.pathname.startsWith('/rest/v1/rpc/prolx_')) return send(200, []);

  let body = '';
  for await (const chunk of request) body += chunk;
  const args = body ? JSON.parse(body) : {};
  const rpc = url.pathname.split('/').at(-1);
  if (rpc === 'prolx_workspaces') return send(200, member.workspaces.map((workspace) => ({ organization_id: org, organization_name: 'Prolx Limited', workspace, department_id: workspace === 'team' ? department : null })));
  if (args.p_workspace && !member.workspaces.includes(args.p_workspace)) return send(403, { code: '42501', message: 'Fixture permission denied' });
  const payloads = {
    prolx_executive_metrics: { activeEmployees: 4, openProjects: 1, overdueTasks: 0, openLeads: leadRows.length, pendingLeave: 0, needsAttendanceReview: 0 },
    prolx_projects: [project], prolx_tasks: [], prolx_task_assignees: [], prolx_attendance: [],
    prolx_accounts: accounts, prolx_invoice_clients: [accounts[1]], prolx_invoices: [], prolx_leads: leadRows,
  };
  if (rpc === 'prolx_save_lead') {
    const id = '00000000-0000-4000-8000-000000000004';
    leadRows.push({ id, name: args.p_name, email: args.p_email, source: args.p_source, stage: 'new' });
    return send(200, id);
  }
  return send(200, payloads[rpc] ?? []);
});

await new Promise((ready) => api.listen(0, '127.0.0.1', ready));
const apiUrl = `http://127.0.0.1:${api.address().port}`;
const port = Number(process.env.PROLX_TEST_PORT || 45722);
const base = `http://127.0.0.1:${port}`;
const next = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '--webpack', '-H', '127.0.0.1', '-p', String(port)], {
  env: { ...process.env, PROLX_NEXT_DIST_DIR: `.next/prolx-qa-${port}`, NEXT_PUBLIC_SUPABASE_URL: apiUrl, NEXT_PUBLIC_SUPABASE_ANON_KEY: 'fixture-key', SUPABASE_SERVICE_ROLE_KEY: 'fixture-only', RESEND_API_KEY: '', CRON_SECRET: '' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let log = '';
for (const stream of [next.stdout, next.stderr]) stream.on('data', (chunk) => { log += chunk; });

const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
async function setIdentity(context, member) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const accessToken = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: member.id, exp, role: 'authenticated' })}.Zml4dHVyZQ`;
  const value = encode({ access_token: accessToken, refresh_token: 'fixture-refresh', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: { id: member.id } });
  await context.addCookies([{ name: 'sb-127-auth-token', value: `base64-${value}`, url: base }]);
}

let browser;
try {
  for (let attempt = 0; attempt < 80; attempt++) {
    if (next.exitCode !== null) throw new Error(`Next exited with ${next.exitCode}`);
    try { if ((await fetch(`${base}/api/cron/attendance-sweep`)).status === 401) break; } catch {}
    if (attempt === 79) throw new Error('Next did not start');
    await setTimeout(750);
  }
  browser = await chromium.launch(process.env.PROLX_CHROME_PATH ? { executablePath: process.env.PROLX_CHROME_PATH } : { channel: 'chrome' });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto(`${base}/dashboard`, { timeout: 60_000 });
  assert.equal(new URL(page.url()).pathname, '/sign-in');
  await setIdentity(context, members[0]);
  await page.goto(`${base}/dashboard`);
  await page.getByRole('heading', { name: 'Executive overview' }).waitFor();
  for (const [workspace, title] of [['hr','Employee directory'], ['management','Projects'], ['team','Tasks'], ['staff','Attendance'], ['sales','Sales pipeline'], ['finance','Invoices']]) {
    const path = `/dashboard/workspaces/${workspace}?org=${org}${workspace === 'team' ? `&department=${department}` : ''}`;
    await page.getByRole('combobox', { name: 'Switch workspace' }).selectOption(path);
    await page.waitForURL(`**${path}`);
    await page.getByRole('heading', { level: 1, name: title }).waitFor();
  }
  await page.getByRole('combobox', { name: 'Switch workspace' }).selectOption(`/dashboard/workspaces/sales?org=${org}`);
  await page.getByLabel('Lead name').fill('Workspace smoke lead');
  await page.getByLabel('Email', { exact: true }).fill('lead@example.test');
  await page.getByRole('button', { name: 'Create lead' }).click();
  await page.getByRole('cell', { name: 'Workspace smoke lead' }).waitFor();
  await page.getByRole('button', { name: 'Use dark theme' }).click();
  await page.getByRole('button', { name: 'Use light theme' }).waitFor();
  await page.setViewportSize({ width: 320, height: 780 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await page.getByRole('navigation', { name: 'Workspace sections' }).filter({ visible: true }).waitFor();

  const clientContext = await browser.newContext({ viewport: { width: 375, height: 800 } });
  await setIdentity(clientContext, members[1]);
  const clientPage = await clientContext.newPage();
  await clientPage.goto(`${base}/dashboard`);
  await clientPage.getByRole('heading', { level: 1, name: 'Projects' }).waitFor();
  assert.equal((await clientPage.getByRole('combobox', { name: 'Switch workspace' }).locator('option').count()), 1);
  assert.equal((await clientPage.goto(`${base}/dashboard/workspaces/finance?org=${org}`)).status(), 404);
  assert.equal((await clientPage.goto(`${base}/academy`, { timeout: 60_000 })).ok(), true);
  console.log('Verified eight workspace routes, anonymous redirect, scoped navigation, lead form, theme and 320 px layout against loopback fixtures.');
} catch (error) {
  console.error(log.slice(-6000));
  throw error;
} finally {
  await browser?.close();
  next.kill();
  api.closeAllConnections();
  await new Promise((done) => api.close(done));
}

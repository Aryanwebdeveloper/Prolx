begin;

-- 1. Client Companies
create table if not exists public.client_companies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  name text not null check (length(trim(name)) between 1 and 160),
  industry text check (length(industry) <= 120),
  country text check (length(country) <= 100),
  website text check (length(website) <= 250),
  primary_contact_name text check (length(primary_contact_name) <= 160),
  primary_contact_email text check (length(primary_contact_email) <= 254),
  created_at timestamptz not null default now()
);

-- 2. Deals
create table if not exists public.deals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  lead_id uuid references public.leads on delete set null,
  client_company_id uuid references public.client_companies on delete set null,
  client_profile_id uuid references public.profiles on delete set null,
  title text not null check (length(trim(title)) between 1 and 160),
  value numeric(14,2) not null default 0 check (value >= 0),
  currency text not null default 'PKR' check (currency in ('PKR', 'USD', 'EUR', 'GBP')),
  stage text not null default 'discovery' check (stage in ('discovery', 'proposal', 'negotiation', 'closed_won', 'closed_lost')),
  expected_close date,
  owner_id uuid not null references public.profiles on delete restrict,
  project_id uuid references public.projects on delete set null,
  invoice_id text references public.invoices on delete set null,
  created_at timestamptz not null default now()
);

-- 3. Invoice Payments
create table if not exists public.invoice_payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  invoice_id text not null references public.invoices on delete restrict,
  amount numeric(14,2) not null check (amount > 0),
  currency text not null default 'PKR' check (currency in ('PKR', 'USD', 'EUR', 'GBP')),
  payment_method text not null default 'bank_transfer' check (payment_method in ('bank_transfer', 'card', 'cash', 'cheque', 'other')),
  reference_no text check (length(reference_no) <= 120),
  paid_on date not null default ((now() at time zone 'Asia/Karachi')::date),
  recorded_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);

-- 4. Expenses (Multi-currency)
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  category text not null check (category in ('rent', 'utilities', 'internet', 'salaries', 'subscriptions', 'hosting', 'equipment', 'marketing', 'project', 'reimbursement', 'other')),
  title text not null check (length(trim(title)) between 1 and 200),
  amount numeric(14,2) not null check (amount > 0),
  currency text not null default 'PKR' check (currency in ('PKR', 'USD', 'EUR', 'GBP')),
  exchange_rate numeric(10,4) not null default 1 check (exchange_rate > 0),
  pkr_equivalent numeric(14,2) generated always as (round(amount * exchange_rate, 2)) stored,
  incurred_on date not null default ((now() at time zone 'Asia/Karachi')::date),
  project_id uuid references public.projects on delete set null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'paid')),
  submitted_by uuid references public.profiles on delete set null,
  approved_by uuid references public.profiles on delete set null,
  notes text check (length(notes) <= 1000),
  created_at timestamptz not null default now()
);
create index if not exists expenses_org_date_idx on public.expenses (organization_id, incurred_on desc);

-- 5. Payroll Runs & Payslips
create table if not exists public.payroll_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  period_label text not null check (length(trim(period_label)) between 1 and 60),
  period_start date not null,
  period_end date not null,
  status text not null default 'draft' check (status in ('draft', 'approved', 'paid')),
  total_net_pkr numeric(14,2) not null default 0 check (total_net_pkr >= 0),
  created_by uuid references public.profiles on delete set null,
  approved_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  check (period_end >= period_start)
);

create table if not exists public.payslips (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  payroll_run_id uuid not null references public.payroll_runs on delete cascade,
  profile_id uuid not null references public.employees (profile_id) on delete restrict,
  base_salary numeric(12,2) not null default 0 check (base_salary >= 0),
  allowances numeric(12,2) not null default 0 check (allowances >= 0),
  overtime_pay numeric(12,2) not null default 0 check (overtime_pay >= 0),
  deductions numeric(12,2) not null default 0 check (deductions >= 0),
  net_pay numeric(12,2) generated always as (greatest(0, base_salary + allowances + overtime_pay - deductions)) stored,
  currency text not null default 'PKR' check (currency in ('PKR', 'USD', 'EUR', 'GBP')),
  status text not null default 'draft' check (status in ('draft', 'approved', 'paid')),
  created_at timestamptz not null default now(),
  unique (payroll_run_id, profile_id)
);

alter table public.client_companies enable row level security;
alter table public.deals enable row level security;
alter table public.invoice_payments enable row level security;
alter table public.expenses enable row level security;
alter table public.payroll_runs enable row level security;
alter table public.payslips enable row level security;

revoke all on public.client_companies, public.deals, public.invoice_payments, public.expenses, public.payroll_runs, public.payslips from public, anon, authenticated;

-- Client Companies & Deals RPCs
create function public.prolx_client_companies(p_org uuid, p_workspace text)
returns table (id uuid, name text, industry text, country text, primary_contact_name text, primary_contact_email text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'sales', 'finance', 'management') then raise exception 'Company access denied' using errcode = '42501'; end if;
  return query select c.id, c.name, c.industry, c.country, c.primary_contact_name, c.primary_contact_email
    from public.client_companies c where c.organization_id = p_org order by c.name limit 100;
end;
$$;
revoke all on function public.prolx_client_companies(uuid, text) from public, anon, authenticated;
grant execute on function public.prolx_client_companies(uuid, text) to authenticated;

create function public.prolx_save_client_company(p_org uuid, p_workspace text, p_name text, p_industry text, p_country text, p_contact_name text, p_contact_email text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'sales') then raise exception 'Company creation denied' using errcode = '42501'; end if;
  insert into public.client_companies (organization_id, name, industry, country, primary_contact_name, primary_contact_email)
  values (p_org, trim(p_name), p_industry, p_country, p_contact_name, p_contact_email) returning id into result_id;
  perform public.prolx_audit(p_org, p_workspace, 'create', 'client_company', result_id::text, jsonb_build_object('name', trim(p_name)));
  return result_id;
end;
$$;
revoke all on function public.prolx_save_client_company(uuid, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.prolx_save_client_company(uuid, text, text, text, text, text, text) to authenticated;

create function public.prolx_deals(p_org uuid, p_workspace text)
returns table (id uuid, title text, company_name text, value numeric, currency text, stage text, expected_close date, project_id uuid, invoice_id text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'sales', 'finance') then raise exception 'Deals access denied' using errcode = '42501'; end if;
  return query
    select d.id, d.title, c.name, d.value, d.currency, d.stage, d.expected_close, d.project_id, d.invoice_id
    from public.deals d left join public.client_companies c on c.id = d.client_company_id
    where d.organization_id = p_org order by d.created_at desc limit 50;
end;
$$;
revoke all on function public.prolx_deals(uuid, text) from public, anon, authenticated;
grant execute on function public.prolx_deals(uuid, text) to authenticated;

create function public.prolx_save_deal(p_org uuid, p_workspace text, p_title text, p_company uuid, p_value numeric, p_currency text, p_close date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'sales') then raise exception 'Deal creation denied' using errcode = '42501'; end if;
  insert into public.deals (organization_id, client_company_id, title, value, currency, expected_close, owner_id)
  values (p_org, p_company, trim(p_title), coalesce(p_value, 0), coalesce(p_currency, 'PKR'), p_close, auth.uid()) returning id into result_id;
  perform public.prolx_audit(p_org, p_workspace, 'create', 'deal', result_id::text, jsonb_build_object('value', p_value));
  return result_id;
end;
$$;
revoke all on function public.prolx_save_deal(uuid, text, text, uuid, numeric, text, date) from public, anon, authenticated;
grant execute on function public.prolx_save_deal(uuid, text, text, uuid, numeric, text, date) to authenticated;

create function public.prolx_update_deal_stage(p_org uuid, p_workspace text, p_id uuid, p_stage text, p_department uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare d public.deals; new_project uuid;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'sales') then raise exception 'Deal update denied' using errcode = '42501'; end if;
  select * into d from public.deals where id = p_id and organization_id = p_org for update;
  if not found then raise exception 'Deal not found' using errcode = '22023'; end if;
  if p_stage = 'closed_won' and d.project_id is null and p_department is not null then
    insert into public.projects (organization_id, department_id, client_id, name, status, due_date, created_by)
    values (p_org, p_department, d.client_profile_id, d.title, 'planned', d.expected_close, auth.uid())
    returning id into new_project;
    update public.deals set stage = p_stage, project_id = new_project where id = p_id;
  else
    update public.deals set stage = p_stage where id = p_id;
  end if;
  perform public.prolx_audit(p_org, p_workspace, 'update', 'deal', p_id::text, jsonb_build_object('stage', p_stage, 'project_id', new_project));
end;
$$;
revoke all on function public.prolx_update_deal_stage(uuid, text, uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.prolx_update_deal_stage(uuid, text, uuid, text, uuid) to authenticated;

-- Invoice Payments RPCs
create function public.prolx_payments(p_org uuid, p_workspace text)
returns table (id uuid, invoice_id text, amount numeric, currency text, payment_method text, reference_no text, paid_on date)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org);
  return query
    select ip.id, ip.invoice_id, ip.amount, ip.currency, ip.payment_method, ip.reference_no, ip.paid_on
    from public.invoice_payments ip
    join public.invoices inv on inv.id = ip.invoice_id
    where ip.organization_id = p_org
      and (p_workspace in ('executive', 'finance') or (p_workspace = 'client' and inv.client_id = auth.uid() and inv.status <> 'draft'))
    order by ip.paid_on desc, ip.created_at desc limit 50;
end;
$$;
revoke all on function public.prolx_payments(uuid, text) from public, anon, authenticated;
grant execute on function public.prolx_payments(uuid, text) to authenticated;

create function public.prolx_record_payment(p_org uuid, p_workspace text, p_invoice text, p_amount numeric, p_method text, p_ref text, p_date date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  inv public.invoices;
  total_paid numeric;
  result_id uuid;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'finance') then raise exception 'Payment recording denied' using errcode = '42501'; end if;
  select * into inv from public.invoices where id = p_invoice for update;
  if not found or inv.status in ('draft', 'cancelled') then raise exception 'Invoice is not payable' using errcode = '22023'; end if;
  insert into public.invoice_payments (organization_id, invoice_id, amount, payment_method, reference_no, paid_on, recorded_by)
  values (p_org, p_invoice, p_amount, coalesce(p_method, 'bank_transfer'), p_ref, coalesce(p_date, current_date), auth.uid())
  returning id into result_id;
  select coalesce(sum(amount), 0) into total_paid from public.invoice_payments where invoice_id = p_invoice;
  if total_paid >= inv.total then
    update public.invoices set status = 'paid', updated_at = now() where id = p_invoice;
  end if;
  perform public.prolx_audit(p_org, p_workspace, 'create', 'invoice_payment', result_id::text, jsonb_build_object('invoice_id', p_invoice, 'amount', p_amount));
  return result_id;
end;
$$;
revoke all on function public.prolx_record_payment(uuid, text, text, numeric, text, text, date) from public, anon, authenticated;
grant execute on function public.prolx_record_payment(uuid, text, text, numeric, text, text, date) to authenticated;

-- Expenses RPCs
create function public.prolx_expenses(p_org uuid, p_workspace text)
returns table (id uuid, category text, title text, amount numeric, currency text, pkr_equivalent numeric, incurred_on date, status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'finance', 'management') then raise exception 'Expense access denied' using errcode = '42501'; end if;
  return query select e.id, e.category, e.title, e.amount, e.currency, e.pkr_equivalent, e.incurred_on, e.status
    from public.expenses e where e.organization_id = p_org order by e.incurred_on desc, e.created_at desc limit 50;
end;
$$;
revoke all on function public.prolx_expenses(uuid, text) from public, anon, authenticated;
grant execute on function public.prolx_expenses(uuid, text) to authenticated;

create function public.prolx_save_expense(p_org uuid, p_workspace text, p_category text, p_title text, p_amount numeric, p_currency text, p_rate numeric, p_date date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'finance') then raise exception 'Expense creation denied' using errcode = '42501'; end if;
  insert into public.expenses (organization_id, category, title, amount, currency, exchange_rate, incurred_on, submitted_by, status)
  values (p_org, p_category, trim(p_title), p_amount, coalesce(p_currency, 'PKR'), coalesce(p_rate, 1), coalesce(p_date, current_date), auth.uid(), 'approved')
  returning id into result_id;
  perform public.prolx_audit(p_org, p_workspace, 'create', 'expense', result_id::text, jsonb_build_object('amount', p_amount, 'currency', p_currency));
  return result_id;
end;
$$;
revoke all on function public.prolx_save_expense(uuid, text, text, text, numeric, text, numeric, date) from public, anon, authenticated;
grant execute on function public.prolx_save_expense(uuid, text, text, text, numeric, text, numeric, date) to authenticated;

-- Payroll & Payslips RPCs
create function public.prolx_payroll_runs(p_org uuid, p_workspace text)
returns table (id uuid, period_label text, period_start date, period_end date, status text, total_net_pkr numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'finance') then raise exception 'Payroll access denied' using errcode = '42501'; end if;
  return query select pr.id, pr.period_label, pr.period_start, pr.period_end, pr.status, pr.total_net_pkr
    from public.payroll_runs pr where pr.organization_id = p_org order by pr.period_end desc limit 25;
end;
$$;
revoke all on function public.prolx_payroll_runs(uuid, text) from public, anon, authenticated;
grant execute on function public.prolx_payroll_runs(uuid, text) to authenticated;

create function public.prolx_payslips(p_org uuid, p_workspace text)
returns table (id uuid, period_label text, employee text, base_salary numeric, allowances numeric, overtime_pay numeric, deductions numeric, net_pay numeric, currency text, status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org);
  return query
    select ps.id, pr.period_label, coalesce(p.full_name, p.email, 'Employee'), ps.base_salary, ps.allowances, ps.overtime_pay, ps.deductions, ps.net_pay, ps.currency, ps.status
    from public.payslips ps
    join public.payroll_runs pr on pr.id = ps.payroll_run_id
    join public.profiles p on p.id = ps.profile_id
    where ps.organization_id = p_org
      and (p_workspace in ('executive', 'finance') or (ps.profile_id = auth.uid() and ps.status in ('approved', 'paid')))
    order by pr.period_end desc, p.full_name limit 50;
end;
$$;
revoke all on function public.prolx_payslips(uuid, text) from public, anon, authenticated;
grant execute on function public.prolx_payslips(uuid, text) to authenticated;

create function public.prolx_create_payroll_entry(
  p_org uuid, p_workspace text, p_period text, p_start date, p_end date,
  p_profile uuid, p_base numeric, p_allowances numeric, p_overtime numeric, p_deductions numeric
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  run_id uuid;
  slip_id uuid;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'finance') then raise exception 'Payroll creation denied' using errcode = '42501'; end if;
  select id into run_id from public.payroll_runs where organization_id = p_org and period_label = trim(p_period) limit 1;
  if run_id is null then
    insert into public.payroll_runs (organization_id, period_label, period_start, period_end, status, created_by)
    values (p_org, trim(p_period), p_start, p_end, 'approved', auth.uid()) returning id into run_id;
  end if;
  insert into public.payslips (organization_id, payroll_run_id, profile_id, base_salary, allowances, overtime_pay, deductions, status)
  values (p_org, run_id, p_profile, p_base, coalesce(p_allowances, 0), coalesce(p_overtime, 0), coalesce(p_deductions, 0), 'approved')
  on conflict (payroll_run_id, profile_id) do update set
    base_salary = excluded.base_salary, allowances = excluded.allowances, overtime_pay = excluded.overtime_pay, deductions = excluded.deductions
  returning id into slip_id;
  update public.payroll_runs set total_net_pkr = (select coalesce(sum(net_pay), 0) from public.payslips where payroll_run_id = run_id) where id = run_id;
  perform public.prolx_audit(p_org, p_workspace, 'upsert', 'payslip', slip_id::text, jsonb_build_object('profile_id', p_profile, 'period', trim(p_period)));
  return slip_id;
end;
$$;
revoke all on function public.prolx_create_payroll_entry(uuid, text, text, date, date, uuid, numeric, numeric, numeric, numeric) from public, anon, authenticated;
grant execute on function public.prolx_create_payroll_entry(uuid, text, text, date, date, uuid, numeric, numeric, numeric, numeric) to authenticated;

commit;


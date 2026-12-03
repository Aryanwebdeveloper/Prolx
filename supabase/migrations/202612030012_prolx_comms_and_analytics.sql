begin;

-- 1. In-app Notifications (prefixed to avoid colliding with any pre-existing legacy notifications table)
create table if not exists public.prolx_in_app_notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  recipient_id uuid not null references public.profiles on delete cascade,
  title text not null check (length(trim(title)) between 1 and 160),
  body text check (length(body) <= 1000),
  category text not null default 'system' check (category in ('system', 'attendance', 'leave', 'task', 'project', 'finance', 'hr', 'security')),
  link_path text check (length(link_path) <= 300),
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists prolx_notifications_recipient_idx on public.prolx_in_app_notifications (recipient_id, is_read, created_at desc);

-- 2. Conversations & Messages
create table if not exists public.prolx_conversations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  title text not null check (length(trim(title)) between 1 and 160),
  kind text not null default 'group' check (kind in ('direct', 'group', 'department', 'project', 'client')),
  department_id uuid,
  project_id uuid references public.projects on delete set null,
  created_by uuid not null references public.profiles on delete restrict,
  created_at timestamptz not null default now()
);

create table if not exists public.prolx_conversation_members (
  conversation_id uuid not null references public.prolx_conversations on delete cascade,
  profile_id uuid not null references public.profiles on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (conversation_id, profile_id)
);

create table if not exists public.prolx_messages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  conversation_id uuid not null references public.prolx_conversations on delete cascade,
  sender_id uuid not null references public.profiles on delete restrict,
  body text not null check (length(trim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index if not exists prolx_messages_conv_idx on public.prolx_messages (conversation_id, created_at desc);

alter table public.prolx_in_app_notifications enable row level security;
alter table public.prolx_conversations enable row level security;
alter table public.prolx_conversation_members enable row level security;
alter table public.prolx_messages enable row level security;

revoke all on public.prolx_in_app_notifications, public.prolx_conversations, public.prolx_conversation_members, public.prolx_messages from public, anon, authenticated;

-- Notifications RPCs
create or replace function public.prolx_notifications(p_org uuid)
returns table (id uuid, title text, body text, category text, link_path text, is_read boolean, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select n.id, n.title, n.body, n.category, n.link_path, n.is_read, n.created_at
  from public.prolx_in_app_notifications n
  where n.organization_id = p_org and n.recipient_id = auth.uid()
  order by n.is_read asc, n.created_at desc limit 30;
$$;
revoke all on function public.prolx_notifications(uuid) from public, anon, authenticated;
grant execute on function public.prolx_notifications(uuid) to authenticated;

create or replace function public.prolx_mark_notification_read(p_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.prolx_in_app_notifications set is_read = true where id = p_id and recipient_id = auth.uid();
$$;
revoke all on function public.prolx_mark_notification_read(uuid) from public, anon, authenticated;
grant execute on function public.prolx_mark_notification_read(uuid) to authenticated;

-- Conversations & Messages RPCs
create or replace function public.prolx_conversations(p_org uuid)
returns table (id uuid, title text, kind text, last_message text, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.id, c.title, c.kind,
    (select m.body from public.prolx_messages m where m.conversation_id = c.id order by m.created_at desc limit 1),
    coalesce((select max(m.created_at) from public.prolx_messages m where m.conversation_id = c.id), c.created_at) as updated_at
  from public.prolx_conversations c
  where c.organization_id = p_org
    and (c.created_by = auth.uid() or exists (select 1 from public.prolx_conversation_members cm where cm.conversation_id = c.id and cm.profile_id = auth.uid()))
  order by updated_at desc limit 30;
$$;
revoke all on function public.prolx_conversations(uuid) from public, anon, authenticated;
grant execute on function public.prolx_conversations(uuid) to authenticated;

create or replace function public.prolx_create_conversation(p_org uuid, p_workspace text, p_title text, p_kind text, p_member uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare conv_id uuid;
begin
  perform public.prolx_require(p_workspace, p_org);
  insert into public.prolx_conversations (organization_id, title, kind, created_by)
  values (p_org, trim(p_title), coalesce(p_kind, 'group'), auth.uid()) returning id into conv_id;
  insert into public.prolx_conversation_members (conversation_id, profile_id) values (conv_id, auth.uid()) on conflict do nothing;
  if p_member is not null then
    insert into public.prolx_conversation_members (conversation_id, profile_id) values (conv_id, p_member) on conflict do nothing;
  end if;
  return conv_id;
end;
$$;
revoke all on function public.prolx_create_conversation(uuid, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.prolx_create_conversation(uuid, text, text, text, uuid) to authenticated;

create or replace function public.prolx_messages(p_org uuid, p_conversation uuid)
returns table (id uuid, sender_name text, body text, is_own boolean, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.prolx_conversations c
    where c.id = p_conversation and c.organization_id = p_org
      and (c.created_by = auth.uid() or exists (select 1 from public.prolx_conversation_members cm where cm.conversation_id = c.id and cm.profile_id = auth.uid()))
  ) then
    raise exception 'Conversation access denied' using errcode = '42501';
  end if;
  return query
    select m.id, coalesce(p.full_name, p.email, 'User'), m.body, m.sender_id = auth.uid(), m.created_at
    from public.prolx_messages m join public.profiles p on p.id = m.sender_id
    where m.conversation_id = p_conversation
    order by m.created_at desc limit 50;
end;
$$;
revoke all on function public.prolx_messages(uuid, uuid) from public, anon, authenticated;
grant execute on function public.prolx_messages(uuid, uuid) to authenticated;

create or replace function public.prolx_send_message(p_org uuid, p_conversation uuid, p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare msg_id uuid;
begin
  if not exists (
    select 1 from public.prolx_conversations c
    where c.id = p_conversation and c.organization_id = p_org
      and (c.created_by = auth.uid() or exists (select 1 from public.prolx_conversation_members cm where cm.conversation_id = c.id and cm.profile_id = auth.uid()))
  ) then
    raise exception 'Conversation access denied' using errcode = '42501';
  end if;
  insert into public.prolx_messages (organization_id, conversation_id, sender_id, body)
  values (p_org, p_conversation, auth.uid(), trim(p_body)) returning id into msg_id;
  insert into public.prolx_in_app_notifications (organization_id, recipient_id, title, body, category)
  select p_org, cm.profile_id, 'New message', left(trim(p_body), 120), 'system'
  from public.prolx_conversation_members cm
  where cm.conversation_id = p_conversation and cm.profile_id <> auth.uid();
  return msg_id;
end;
$$;
revoke all on function public.prolx_send_message(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.prolx_send_message(uuid, uuid, text) to authenticated;

-- Real DB-derived Analytics Bundle
create or replace function public.prolx_analytics_bundle(p_org uuid, p_workspace text, p_department uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  return jsonb_build_object(
    'projectStatus', (
      select coalesce(jsonb_agg(jsonb_build_object('name', status, 'value', cnt)), '[]'::jsonb)
      from (
        select p.status, count(*)::int as cnt
        from public.projects p
        where p.organization_id = p_org and (p_workspace <> 'team' or p.department_id = p_department)
        group by p.status
      ) s
    ),
    'taskStatus', (
      select coalesce(jsonb_agg(jsonb_build_object('name', status, 'value', cnt)), '[]'::jsonb)
      from (
        select t.status, count(*)::int as cnt
        from public.tasks t join public.projects p on p.id = t.project_id
        where p.organization_id = p_org and (p_workspace <> 'team' or p.department_id = p_department)
        group by t.status
      ) s
    ),
    'leadPipeline', (
      select coalesce(jsonb_agg(jsonb_build_object('name', stage, 'value', cnt)), '[]'::jsonb)
      from (
        select l.stage, count(*)::int as cnt
        from public.leads l
        where l.organization_id = p_org and p_workspace in ('executive', 'sales', 'management')
        group by l.stage
      ) s
    ),
    'financeMonthly', (
      select coalesce(jsonb_agg(jsonb_build_object('month', m.label, 'revenue', m.rev, 'expenses', m.exp) order by m.mstart), '[]'::jsonb)
      from (
        select date_trunc('month', gs)::date as mstart,
          to_char(gs, 'Mon YYYY') as label,
          coalesce((select sum(i.total) from public.invoices i where i.status = 'paid' and date_trunc('month', i.issue_date)::date = date_trunc('month', gs)::date), 0)::numeric(14,2) as rev,
          coalesce((select sum(e.pkr_equivalent) from public.expenses e where e.organization_id = p_org and e.status in ('approved', 'paid') and date_trunc('month', e.incurred_on)::date = date_trunc('month', gs)::date), 0)::numeric(14,2) as exp
        from generate_series(date_trunc('month', now()) - interval '5 months', date_trunc('month', now()), interval '1 month') gs
      ) m
      where p_workspace in ('executive', 'finance')
    ),
    'attendanceSummary', (
      select coalesce(jsonb_agg(jsonb_build_object('name', status, 'value', cnt)), '[]'::jsonb)
      from (
        select a.status, count(*)::int as cnt
        from public.attendance a
        where a.date >= ((now() at time zone 'Asia/Karachi')::date - 30)
          and p_workspace in ('executive', 'hr', 'management')
        group by a.status
      ) s
    )
  );
end;
$$;
revoke all on function public.prolx_analytics_bundle(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.prolx_analytics_bundle(uuid, text, uuid) to authenticated;

-- Executive manual job trigger
create or replace function public.prolx_trigger_job(p_org uuid, p_job text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.prolx_require('executive', p_org);
  perform public.prolx_audit(p_org, 'executive', 'trigger', 'job_run', p_job);
  return public.prolx_run_job(p_job);
end;
$$;
revoke all on function public.prolx_trigger_job(uuid, text) from public, anon, authenticated;
grant execute on function public.prolx_trigger_job(uuid, text) to authenticated;

commit;

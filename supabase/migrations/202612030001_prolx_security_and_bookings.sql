begin;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and status = 'active'
  );
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated, service_role;

drop policy if exists profiles_select_admin on public.profiles;
drop policy if exists profiles_insert_own on public.profiles;
drop policy if exists profiles_update_admin on public.profiles;
drop policy if exists profiles_delete_admin on public.profiles;
create policy profiles_select_admin on public.profiles for select to authenticated using (public.is_admin());
create policy profiles_update_admin on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create function public.guard_profile_authority()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated') and
    (new.id is distinct from old.id or new.email is distinct from old.email or
     ((new.role, new.status) is distinct from (old.role, old.status)
       and (old.id = auth.uid() or not public.is_admin()))) then
    raise exception 'Profile authority changes require another active administrator' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger profiles_guard_authority before update on public.profiles
  for each row execute function public.guard_profile_authority();
revoke insert, delete, truncate on public.profiles from anon, authenticated;

-- Retain the public Staff registration choice, which still requires approval.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  display_name text := left(coalesce(new.raw_user_meta_data->>'full_name', ''), 160);
begin
  insert into public.profiles (id, email, full_name, role, status)
  values (new.id, new.email, display_name,
    case when new.raw_user_meta_data->>'role' = 'staff' then 'staff' else 'client' end, 'pending')
  on conflict (id) do nothing;

  if to_regclass('public.users') is not null and new.email is not null then
    insert into public.users (id, user_id, email, name, full_name, token_identifier, created_at, updated_at)
    values (new.id, new.id::text, new.email, display_name, display_name, new.email, new.created_at, new.updated_at)
    on conflict do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

alter table public.contacts enable row level security;
alter table public.consultations enable row level security;

-- Remove all historical permissive variants on these two intake tables.
do $$
declare old_policy record;
begin
  for old_policy in select tablename, policyname from pg_policies
    where schemaname = 'public' and tablename in ('contacts', 'consultations')
  loop
    execute format('drop policy %I on public.%I', old_policy.policyname, old_policy.tablename);
  end loop;
end;
$$;

revoke all on public.contacts, public.consultations from public, anon, authenticated;
grant select, insert, update, delete on public.contacts, public.consultations to authenticated;
grant insert (name, email, phone, service, budget, message) on public.contacts to anon;
grant insert (type, date, time, name, email, company, project_desc, budget, timeline) on public.consultations to anon;

create policy contacts_submit on public.contacts for insert to anon, authenticated with check (
  status = 'New' and client_id is null and length(trim(name)) between 1 and 160
  and length(email) <= 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  and length(trim(message)) between 10 and 12000 and coalesce(length(phone), 0) <= 200
  and coalesce(length(service), 0) <= 300 and coalesce(length(budget), 0) <= 200
);
create policy contacts_manage on public.contacts for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy contacts_owner on public.contacts for select to authenticated using (
  client_id = auth.uid() and exists (select 1 from public.profiles where id = auth.uid() and status = 'active')
);

create function public.valid_consultation_date(slot_date text)
returns boolean language plpgsql stable set search_path = '' as $$
declare
  day date;
  today date := (now() at time zone 'Asia/Karachi')::date;
begin
  if slot_date !~ '^\d{4}-\d{2}-\d{2}$' then return false; end if;
  day := slot_date::date;
  return day between today + 1 and today + 21 and extract(isodow from day) between 1 and 5;
exception when datetime_field_overflow or invalid_datetime_format then
  return false;
end;
$$;

create policy consultations_submit on public.consultations for insert to anon, authenticated with check (
  status = 'Scheduled' and type in ('discovery', 'discussion', 'review', 'client-sync')
  and public.valid_consultation_date(date)
  and time in ('9:00 AM', '10:00 AM', '11:00 AM', '12:00 PM', '2:00 PM', '3:00 PM', '4:00 PM', '5:00 PM')
  and length(trim(name)) between 1 and 160 and length(email) <= 254
  and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  and length(trim(project_desc)) between 10 and 12500
  and greatest(coalesce(length(company), 0), coalesce(length(budget), 0), coalesce(length(timeline), 0)) <= 300
);
create policy consultations_manage on public.consultations for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Existing collisions require a reviewed business resolution before this migration can commit.
-- Reserve every scheduled slot, including admin reschedules.
create unique index consultations_scheduled_slot on public.consultations (date, time)
  where status = 'Scheduled';

create function public.consultation_occupied_slots()
returns table (date text, "time" text) language sql stable security definer set search_path = '' as $$
  select c.date, c.time from public.consultations c
  where c.status = 'Scheduled' and c.date between
    ((now() at time zone 'Asia/Karachi')::date + 1)::text and
    ((now() at time zone 'Asia/Karachi')::date + 21)::text;
$$;
revoke all on function public.consultation_occupied_slots() from public;
grant execute on function public.consultation_occupied_slots() to anon, authenticated;

drop policy if exists blog_posts_select_public on public.blog_posts;
create policy blog_posts_select_public on public.blog_posts for select to anon, authenticated
  using (status = 'Published' and (published_at is null or published_at <= now()));

drop policy if exists "Users can view staff announcements" on public.staff_announcements;
create policy "Users can view staff announcements" on public.staff_announcements
for select to authenticated using (
  is_active and (scheduled_date is null or scheduled_date <= (now() at time zone 'Asia/Karachi')::date)
  and (coalesce(cardinality(target_user_ids), 0) = 0 or auth.uid() = any(target_user_ids))
  and exists (select 1 from public.profiles where id = auth.uid() and role = 'staff' and status = 'active')
);

commit;

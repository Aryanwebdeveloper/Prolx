-- Scoped Production Site Settings Update (For Owner Approval Later — Do NOT Run Automatically)
-- Updates only the canonical public office address in site_settings.
-- Leaves legal registration, recruiting venues, staff geofences, and historical records untouched.

begin;

insert into public.site_settings (key, value)
values ('address', 'IT Park, Havelian, Abbottabad, Pakistan')
on conflict (key) do update
set value = excluded.value;

commit;

begin;

-- ============================================================================
-- PROLX OS — Official Prolx Limited Stamp Assets & Configurable Selection
-- ============================================================================

alter table public.company_branding_settings
  add column if not exists stamp_red_url text not null default '/ChatGPT Image Dec 3, 2026, 04_43_20 PM-3.png',
  add column if not exists stamp_teal_url text not null default '/ChatGPT Image Dec 3, 2026, 04_43_19 PM-2.png',
  add column if not exists stamp_seal_url text not null default '/ChatGPT Image Dec 3, 2026, 04_43_18 PM-1.png',
  add column if not exists stamp_mode text not null default 'auto' check (stamp_mode in ('auto', 'red', 'teal', 'seal', 'none'));

update public.company_branding_settings
set
  stamp_url = '/ChatGPT Image Dec 3, 2026, 04_43_19 PM-2.png',
  stamp_red_url = coalesce(nullif(stamp_red_url, ''), '/ChatGPT Image Dec 3, 2026, 04_43_20 PM-3.png'),
  stamp_teal_url = coalesce(nullif(stamp_teal_url, ''), '/ChatGPT Image Dec 3, 2026, 04_43_19 PM-2.png'),
  stamp_seal_url = coalesce(nullif(stamp_seal_url, ''), '/ChatGPT Image Dec 3, 2026, 04_43_18 PM-1.png'),
  stamp_mode = coalesce(nullif(stamp_mode, ''), 'auto');

commit;


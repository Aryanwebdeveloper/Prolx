begin;

-- ============================================================================
-- PROLX OS — Corporate Letter & Agreement Management 2.0
-- Branding, Signatories, Template Engine, Atomic Numbering, Approval Workflow,
-- Immutable Issuance, Cryptographic Verification & Delivery Logs.
-- ============================================================================

-- 1. Company Branding Settings
create table if not exists public.company_branding_settings (
  organization_id uuid primary key references public.organizations on delete cascade,
  registered_legal_name text not null default 'PROLX (SMC-PRIVATE) LIMITED',
  public_brand_name text not null default 'Prolx Limited',
  logo_url text not null default '/brand/prolx.png',
  dark_logo_url text not null default '/brand/prolx-on-dark.png',
  stamp_url text default '/ProlxStampsBD.png',
  registered_address text,
  registration_number text,
  official_email text not null default 'hello@prolx.cloud',
  official_phone text,
  website text not null default 'https://prolx.cloud',
  incorporation_date date,
  default_footer_text text not null default 'PROLX (SMC-PRIVATE) LIMITED | hello@prolx.cloud | prolx.cloud',
  updated_by uuid references public.profiles on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.company_branding_settings (organization_id)
select id from public.organizations where slug = 'prolx'
on conflict (organization_id) do nothing;

-- 2. Authorized Signatories
create table if not exists public.authorized_signatories (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations on delete cascade,
  profile_id uuid references public.profiles on delete set null,
  signatory_name text not null check (length(trim(signatory_name)) between 2 and 120),
  designation text not null check (length(trim(designation)) between 2 and 120),
  department text,
  signature_image_url text,
  max_authority_level text not null default 'hr' check (max_authority_level in ('hr', 'management', 'finance', 'executive', 'ceo')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists authorized_signatories_org_idx on public.authorized_signatories (organization_id, is_active);

-- 3. Dynamic Letter Templates & Versions
create table if not exists public.letter_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations on delete cascade,
  template_key text not null,
  name text not null check (length(trim(name)) between 2 and 140),
  category text not null check (category in (
    'recruitment', 'internship', 'employment', 'engagement', 'commercial',
    'experience', 'hr_admin', 'confidentiality', 'disciplinary', 'general'
  )),
  description text,
  icon text not null default 'file-text',
  reference_prefix text not null default 'LTR',
  is_restricted boolean not null default false,
  requires_ceo_approval boolean not null default false,
  signature_required boolean not null default true,
  allowed_roles text[] not null default array['hr', 'executive'],
  verification_level text not null default 'public' check (verification_level in ('public', 'restricted')),
  is_system boolean not null default false,
  is_active boolean not null default true,
  archived_at timestamptz,
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, template_key)
);

create table if not exists public.letter_template_versions (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.letter_templates on delete cascade,
  organization_id uuid not null references public.organizations on delete cascade,
  version_number integer not null check (version_number >= 1),
  document_title text not null,
  fields_schema jsonb not null default '[]'::jsonb,
  conditional_sections jsonb not null default '[]'::jsonb,
  body_template text not null,
  status text not null default 'published' check (status in ('draft', 'published', 'archived')),
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  unique (template_id, version_number)
);

-- 4. Atomic Document Reference Numbering
create table if not exists public.letter_sequences (
  organization_id uuid not null references public.organizations on delete cascade,
  prefix text not null,
  year integer not null,
  last_seq integer not null default 0,
  primary key (organization_id, prefix, year)
);

-- Initialize LTR 2026 sequence from existing company_letters so existing LTR-2026-0001..0028 are never collided
do $$
declare
  prolx_org uuid;
  max_seq integer := 0;
begin
  select id into prolx_org from public.organizations where slug = 'prolx' limit 1;
  if prolx_org is not null then
    select coalesce(max(substring(id from 'LTR-2026-(\d+)$')::integer), 0)
    into max_seq
    from public.company_letters
    where id ~ '^LTR-2026-\d+$';

    insert into public.letter_sequences (organization_id, prefix, year, last_seq)
    values (prolx_org, 'LTR', 2026, max_seq)
    on conflict (organization_id, prefix, year)
    do update set last_seq = greatest(letter_sequences.last_seq, excluded.last_seq);
  end if;
end;
$$;

create or replace function public.prolx_next_letter_ref(
  p_org uuid,
  p_prefix text default 'LTR',
  p_year integer default null
) returns text language plpgsql security definer set search_path = '' as $$
declare
  yr integer := coalesce(p_year, extract(year from current_date)::integer);
  clean_prefix text := upper(regexp_replace(coalesce(nullif(trim(p_prefix), ''), 'LTR'), '[^A-Z0-9-]', '', 'g'));
  seq_num integer;
begin
  insert into public.letter_sequences (organization_id, prefix, year, last_seq)
  values (p_org, clean_prefix, yr, 1)
  on conflict (organization_id, prefix, year)
  do update set last_seq = letter_sequences.last_seq + 1
  returning last_seq into seq_num;

  return clean_prefix || '-' || yr::text || '-' || lpad(seq_num::text, 4, '0');
end;
$$;

-- 5. Extend company_letters (preserving all 28 historical records and IDs!)
alter table public.company_letters
  add column if not exists organization_id uuid references public.organizations on delete cascade,
  add column if not exists template_id uuid references public.letter_templates on delete set null,
  add column if not exists template_version_id uuid references public.letter_template_versions on delete set null,
  add column if not exists category text not null default 'general',
  add column if not exists recipient_type text not null default 'employee' check (recipient_type in ('employee', 'applicant', 'intern', 'contractor', 'client', 'external', 'company')),
  add column if not exists recipient_email text,
  add column if not exists recipient_snapshot jsonb not null default '{}'::jsonb,
  add column if not exists branding_snapshot jsonb not null default '{}'::jsonb,
  add column if not exists content_version integer not null default 1,
  add column if not exists approval_status text not null default 'draft' check (approval_status in ('draft', 'pending_approval', 'changes_requested', 'approved', 'issued', 'revoked', 'superseded')),
  add column if not exists requires_ceo_approval boolean not null default false,
  add column if not exists approved_by uuid references public.profiles on delete set null,
  add column if not exists approved_at timestamptz,
  add column if not exists issued_by uuid references public.profiles on delete set null,
  add column if not exists issued_at timestamptz,
  add column if not exists signatory_id uuid references public.authorized_signatories on delete set null,
  add column if not exists verification_token text,
  add column if not exists verification_level text not null default 'public' check (verification_level in ('public', 'restricted')),
  add column if not exists artifact_hash text,
  add column if not exists superseded_by text references public.company_letters (id) on delete set null,
  add column if not exists revoked_at timestamptz,
  add column if not exists revoked_reason text,
  add column if not exists archived_at timestamptz;

update public.company_letters
set
  organization_id = (select id from public.organizations where slug = 'prolx' limit 1),
  approval_status = case when status = 'sent' then 'issued' else 'draft' end
where organization_id is null;

create unique index if not exists company_letters_verification_token_idx
  on public.company_letters (verification_token) where verification_token is not null;

-- 6. Approval History & Email Delivery Logs
create table if not exists public.letter_approval_history (
  id uuid primary key default gen_random_uuid(),
  letter_id text not null references public.company_letters (id) on delete cascade,
  organization_id uuid not null references public.organizations on delete cascade,
  actor_id uuid references public.profiles on delete set null,
  action text not null,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists letter_approval_history_idx on public.letter_approval_history (letter_id, created_at);

create table if not exists public.letter_delivery_logs (
  id uuid primary key default gen_random_uuid(),
  letter_id text not null references public.company_letters (id) on delete cascade,
  organization_id uuid not null references public.organizations on delete cascade,
  recipient_email text not null,
  subject text not null,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  provider_message_id text,
  error_message text,
  attempts integer not null default 1,
  sent_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists letter_delivery_logs_idx on public.letter_delivery_logs (letter_id, created_at desc);

alter table public.company_branding_settings enable row level security;
alter table public.authorized_signatories enable row level security;
alter table public.letter_templates enable row level security;
alter table public.letter_template_versions enable row level security;
alter table public.letter_sequences enable row level security;
alter table public.letter_approval_history enable row level security;
alter table public.letter_delivery_logs enable row level security;

revoke all on public.company_branding_settings, public.authorized_signatories, public.letter_templates,
  public.letter_template_versions, public.letter_sequences, public.letter_approval_history, public.letter_delivery_logs
  from public, anon, authenticated;

-- Update company_letters RLS: recipients only see their own issued/sent letters (never drafts!)
drop policy if exists letters_select_recipient on public.company_letters;
create policy letters_select_recipient on public.company_letters for select to authenticated using (
  recipient_id = auth.uid()
  and approval_status in ('issued', 'revoked', 'superseded')
  and exists (select 1 from public.profiles p where p.id = auth.uid() and p.status = 'active')
);

-- 7. Public-Safe Verification RPC (Never exposes private compensation, home address, or body)
create or replace function public.prolx_verify_letter(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  ltr public.company_letters;
  brand public.company_branding_settings;
  ver_status text;
  masked_recipient text;
begin
  if p_token is null or length(trim(p_token)) < 16 then
    return jsonb_build_object('valid', false, 'status', 'unable_to_verify', 'message', 'Invalid verification token.');
  end if;

  select * into ltr from public.company_letters where verification_token = trim(p_token);
  if not found or ltr.approval_status in ('draft', 'pending_approval', 'changes_requested', 'approved') then
    return jsonb_build_object('valid', false, 'status', 'unable_to_verify', 'message', 'Document not found or not officially issued.');
  end if;

  select * into brand from public.company_branding_settings where organization_id = ltr.organization_id;

  ver_status := case ltr.approval_status
    when 'revoked' then 'revoked'
    when 'superseded' then 'superseded'
    when 'issued' then 'valid'
    else 'unable_to_verify'
  end;

  -- Mask recipient name by default for privacy unless public verification explicitly enabled
  if ltr.verification_level = 'restricted' then
    masked_recipient := 'Restricted (Authorized Verification Required)';
  else
    masked_recipient := regexp_replace(coalesce(ltr.recipient_name, 'Recipient'), '(?<=.{2}).', '*', 'g');
  end if;

  return jsonb_build_object(
    'valid', ver_status = 'valid',
    'status', ver_status,
    'reference', ltr.id,
    'document_type', ltr.letter_type,
    'subject', case when ltr.verification_level = 'restricted' then 'Confidential Corporate Document' else ltr.subject end,
    'recipient_masked', masked_recipient,
    'issued_at', ltr.issued_at,
    'revoked_at', ltr.revoked_at,
    'revoked_reason', case when ltr.approval_status = 'revoked' then ltr.revoked_reason else null end,
    'superseded_by', ltr.superseded_by,
    'artifact_hash', ltr.artifact_hash,
    'organization', jsonb_build_object(
      'legal_name', coalesce(brand.registered_legal_name, 'PROLX (SMC-PRIVATE) LIMITED'),
      'brand_name', coalesce(brand.public_brand_name, 'Prolx Limited'),
      'logo_url', coalesce(brand.logo_url, '/brand/prolx.png'),
      'website', coalesce(brand.website, 'https://prolx.cloud')
    )
  );
end;
$$;

-- 8. Letter Creation, Transition & Issuance RPCs (with Role & Self-Approval Guards)
create or replace function public.prolx_create_letter_v2(
  p_org uuid,
  p_workspace text,
  p_payload jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  prefix text := coalesce(nullif(trim(p_payload->>'reference_prefix'), ''), 'LTR');
  new_id text;
  is_restricted boolean := coalesce((p_payload->>'is_restricted')::boolean, false);
  req_ceo boolean := coalesce((p_payload->>'requires_ceo_approval')::boolean, false);
  rec_id uuid := nullif(trim(coalesce(p_payload->>'recipient_id', '')), '')::uuid;
  ltr_row public.company_letters;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('hr', 'executive', 'management', 'finance') then
    raise exception 'Letter creation denied in this workspace' using errcode = '42501';
  end if;
  if (is_restricted or req_ceo) and p_workspace not in ('executive', 'hr') then
    raise exception 'Restricted document templates require HR or Executive access' using errcode = '42501';
  end if;

  new_id := public.prolx_next_letter_ref(p_org, prefix, extract(year from current_date)::integer);

  insert into public.company_letters (
    id, organization_id, letter_type, category, recipient_id, recipient_type,
    recipient_name, recipient_email, created_by, subject, content,
    status, approval_status, requires_ceo_approval, verification_level, notes
  ) values (
    new_id,
    p_org,
    coalesce(nullif(trim(p_payload->>'letter_type'), ''), 'custom'),
    coalesce(nullif(trim(p_payload->>'category'), ''), 'general'),
    rec_id,
    coalesce(nullif(trim(p_payload->>'recipient_type'), ''), 'employee'),
    trim(coalesce(p_payload->>'recipient_name', '')),
    nullif(trim(coalesce(p_payload->>'recipient_email', '')), ''),
    actor,
    trim(coalesce(p_payload->>'subject', 'Corporate Letter')),
    coalesce(p_payload->'content', '{}'::jsonb),
    'draft',
    'draft',
    req_ceo,
    coalesce(nullif(trim(p_payload->>'verification_level'), ''), case when is_restricted then 'restricted' else 'public' end),
    nullif(trim(coalesce(p_payload->>'notes', '')), '')
  ) returning * into ltr_row;

  insert into public.letter_approval_history (letter_id, organization_id, actor_id, action, note)
  values (new_id, p_org, actor, 'created_draft', 'Draft created');

  perform public.prolx_audit(p_org, p_workspace, 'create', 'company_letter', new_id, jsonb_build_object('type', ltr_row.letter_type));
  return to_jsonb(ltr_row);
end;
$$;

create or replace function public.prolx_transition_letter_v2(
  p_org uuid,
  p_workspace text,
  p_letter_id text,
  p_action text,
  p_note text default null,
  p_signatory_id uuid default null,
  p_artifact_hash text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  ltr public.company_letters;
  brand public.company_branding_settings;
  v_token text;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('hr', 'executive', 'management', 'finance') then
    raise exception 'Letter workflow access denied' using errcode = '42501';
  end if;

  select * into ltr from public.company_letters where id = p_letter_id and organization_id = p_org for update;
  if not found then
    raise exception 'Letter not found' using errcode = '22023';
  end if;

  -- Prevent self-approval / self-issuance on sensitive documents or when recipient == actor
  if p_action in ('approve', 'issue') and ltr.recipient_id = actor then
    raise exception 'Self-approval or self-issuance of your own letter is not permitted' using errcode = '42501';
  end if;

  if p_action in ('approve', 'issue') and ltr.requires_ceo_approval and p_workspace <> 'executive' then
    raise exception 'This restricted agreement requires CEO / Executive authorization' using errcode = '42501';
  end if;

  if p_action = 'submit_for_approval' then
    if ltr.approval_status not in ('draft', 'changes_requested') then
      raise exception 'Only drafts can be submitted for approval' using errcode = '22023';
    end if;
    update public.company_letters set approval_status = 'pending_approval', updated_at = now() where id = ltr.id;

  elsif p_action = 'request_changes' then
    if ltr.approval_status <> 'pending_approval' then
      raise exception 'Only pending letters can be returned for changes' using errcode = '22023';
    end if;
    update public.company_letters set approval_status = 'changes_requested', updated_at = now() where id = ltr.id;

  elsif p_action = 'approve' then
    if ltr.approval_status not in ('draft', 'pending_approval', 'changes_requested') then
      raise exception 'Letter cannot be approved in current state' using errcode = '22023';
    end if;
    update public.company_letters set
      approval_status = 'approved',
      approved_by = actor,
      approved_at = now(),
      signatory_id = coalesce(p_signatory_id, signatory_id),
      updated_at = now()
    where id = ltr.id;

  elsif p_action = 'issue' then
    if ltr.approval_status in ('issued', 'revoked', 'superseded') then
      raise exception 'Issued documents are immutable and cannot be re-issued' using errcode = '22023';
    end if;
    if ltr.requires_ceo_approval and ltr.approval_status <> 'approved' and p_workspace <> 'executive' then
      raise exception 'Executive approval is required before issuing' using errcode = '42501';
    end if;

    select * into brand from public.company_branding_settings where organization_id = p_org;
    -- Cryptographically strong unguessable verification token (32 hex chars from random UUIDs)
    v_token := coalesce(ltr.verification_token, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''));

    update public.company_letters set
      approval_status = 'issued',
      status = 'sent',
      approved_by = coalesce(approved_by, actor),
      approved_at = coalesce(approved_at, now()),
      issued_by = actor,
      issued_at = now(),
      signatory_id = coalesce(p_signatory_id, signatory_id),
      verification_token = v_token,
      artifact_hash = coalesce(p_artifact_hash, artifact_hash),
      branding_snapshot = to_jsonb(brand),
      recipient_snapshot = jsonb_build_object(
        'recipient_id', ltr.recipient_id,
        'recipient_name', ltr.recipient_name,
        'recipient_email', ltr.recipient_email,
        'recipient_type', ltr.recipient_type
      ),
      updated_at = now()
    where id = ltr.id;

    if ltr.recipient_id is not null then
      insert into public.prolx_in_app_notifications (organization_id, recipient_id, title, body, category, link_path)
      values (
        p_org, ltr.recipient_id,
        'Official document issued: ' || ltr.subject,
        format('Document %s has been officially issued to your account.', ltr.id),
        'hr',
        '/dashboard/workspaces/staff?section=profile'
      );
    end if;

  elsif p_action = 'revoke' then
    if p_workspace not in ('hr', 'executive') then
      raise exception 'Revocation denied' using errcode = '42501';
    end if;
    if ltr.approval_status <> 'issued' then
      raise exception 'Only issued documents can be revoked' using errcode = '22023';
    end if;
    update public.company_letters set
      approval_status = 'revoked',
      revoked_at = now(),
      revoked_reason = coalesce(p_note, 'Revoked by authorized administrator'),
      updated_at = now()
    where id = ltr.id;
  else
    raise exception 'Unsupported letter transition action' using errcode = '22023';
  end if;

  insert into public.letter_approval_history (letter_id, organization_id, actor_id, action, note)
  values (ltr.id, p_org, actor, p_action, p_note);

  perform public.prolx_audit(p_org, p_workspace, p_action, 'company_letter', ltr.id, jsonb_build_object('note', p_note));

  select * into ltr from public.company_letters where id = p_letter_id;
  return to_jsonb(ltr);
end;
$$;

revoke all on function
  public.prolx_next_letter_ref(uuid, text, integer),
  public.prolx_verify_letter(text),
  public.prolx_create_letter_v2(uuid, text, jsonb),
  public.prolx_transition_letter_v2(uuid, text, text, text, text, uuid, text)
from public, anon, authenticated;

grant execute on function public.prolx_verify_letter(text) to anon, authenticated;
grant execute on function
  public.prolx_next_letter_ref(uuid, text, integer),
  public.prolx_create_letter_v2(uuid, text, jsonb),
  public.prolx_transition_letter_v2(uuid, text, text, text, text, uuid, text)
to authenticated;

commit;


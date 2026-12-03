begin;

-- ============================================================================
-- PROLX OS — Corporate Letter System 2.1 Corrective Migration
-- 1. Replaces hardcoded company_letters_letter_type_check with relational
--    integrity against public.letter_templates.
-- 2. Seeds all system templates (including legacy completion_letter).
-- 3. Adds secure custom template creation, branding & employee delivery RPCs.
-- 4. Preserves all 28 historical company_letters (LTR-2026-0001..0029).
-- ============================================================================

-- 1. Extend company_branding_settings & company_letters safely
alter table public.company_branding_settings
  add column if not exists letterhead_accent_color text not null default '#008C83',
  add column if not exists verification_base_url text not null default 'https://prolx.cloud';

alter table public.company_letters
  add column if not exists pdf_storage_path text,
  add column if not exists delivered_at timestamptz,
  add column if not exists expires_at date;

-- Ensure unique (organization_id, id)
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.company_letters'::regclass
      and conname = 'company_letters_org_id_unique'
  ) then
    alter table public.company_letters
      add constraint company_letters_org_id_unique unique (organization_id, id);
  end if;
end;
$$;

-- 2. Drop the restrictive legacy CHECK constraint
alter table public.company_letters
  drop constraint if exists company_letters_letter_type_check;

-- 3. Seed authoritative template registry for all organizations
do $$
declare
  org_rec record;
  tpl_id uuid;
  v_templates jsonb := $json$[
    {"key":"offer_letter","name":"Full-Time Job Offer Letter","category":"recruitment","prefix":"PLX-HR-OFF","restricted":false,"ceo":false,"roles":["hr","executive"],"ver":"restricted","desc":"Formal job offer with role, compensation, start date, and acceptance terms."},
    {"key":"part_time_offer_letter","name":"Part-Time Job Offer Letter","category":"recruitment","prefix":"PLX-HR-OFF","restricted":false,"ceo":false,"roles":["hr","executive"],"ver":"restricted","desc":"Offer letter for part-time employment with defined weekly schedule and pay."},
    {"key":"interview_invitation","name":"Interview Invitation Letter","category":"recruitment","prefix":"LTR","restricted":false,"ceo":false,"roles":["hr","executive","management"],"ver":"public","desc":"Invite a shortlisted candidate for a technical or HR interview."},
    {"key":"interview_confirmation","name":"Interview Confirmation Letter","category":"recruitment","prefix":"LTR","restricted":false,"ceo":false,"roles":["hr","executive","management"],"ver":"public","desc":"Confirm scheduled interview date, time, and panel details."},
    {"key":"candidate_shortlisting","name":"Candidate Shortlisting Letter","category":"recruitment","prefix":"LTR","restricted":false,"ceo":false,"roles":["hr","executive"],"ver":"public","desc":"Inform a candidate that their application has been shortlisted."},
    {"key":"candidate_selection","name":"Candidate Selection Letter","category":"recruitment","prefix":"LTR","restricted":false,"ceo":false,"roles":["hr","executive"],"ver":"public","desc":"Notify a candidate of selection prior to formal contract issuance."},
    {"key":"candidate_rejection","name":"Candidate Rejection Letter","category":"recruitment","prefix":"LTR","restricted":false,"ceo":false,"roles":["hr","executive"],"ver":"public","desc":"Respectful, professional notice to an unsuccessful candidate."},
    {"key":"appointment_letter","name":"Appointment Letter","category":"employment","prefix":"PLX-HR-APP","restricted":true,"ceo":true,"roles":["hr","executive"],"ver":"restricted","desc":"Official appointment confirmation with employment classification and joining date."},
    {"key":"full_time_employment_agreement","name":"Full-Time Employment Agreement","category":"employment","prefix":"PLX-AGR","restricted":true,"ceo":true,"roles":["hr","executive"],"ver":"restricted","desc":"Binding full-time employment contract requiring Executive/CEO approval."},
    {"key":"part_time_employment_agreement","name":"Part-Time Employment Agreement","category":"employment","prefix":"PLX-AGR","restricted":true,"ceo":true,"roles":["hr","executive"],"ver":"restricted","desc":"Binding part-time employment agreement specifying schedule and compensation."},
    {"key":"fixed_term_employment_contract","name":"Fixed-Term Employment Contract","category":"employment","prefix":"PLX-AGR","restricted":true,"ceo":true,"roles":["hr","executive"],"ver":"restricted","desc":"Fixed-duration employment contract with explicit start and end dates."},
    {"key":"joining_confirmation","name":"Joining Confirmation Letter","category":"employment","prefix":"LTR","restricted":false,"ceo":false,"roles":["hr","executive"],"ver":"public","desc":"Confirm employee onboarding and official joining date."},
    {"key":"probation_confirmation","name":"Probation Confirmation Letter","category":"employment","prefix":"LTR","restricted":false,"ceo":false,"roles":["hr","executive"],"ver":"public","desc":"Confirm successful completion of probationary period."},
    {"key":"probation_extension","name":"Probation Extension Letter","category":"employment","prefix":"LTR","restricted":true,"ceo":false,"roles":["hr","executive"],"ver":"restricted","desc":"Notify employee of probationary period extension and review goals."},
    {"key":"internship_letter","name":"Internship Offer Letter","category":"internship","prefix":"PLX-INT","restricted":false,"ceo":false,"roles":["hr","executive"],"ver":"public","desc":"Structured supervised internship offer with learning objectives and mentor."},
    {"key":"paid_internship_letter","name":"Paid Internship Offer Letter","category":"internship","prefix":"PLX-INT","restricted":false,"ceo":false,"roles":["hr","executive"],"ver":"restricted","desc":"Paid internship offer specifying stipend, payment schedule, and supervision."},
    {"key":"unpaid_training_agreement","name":"Unpaid Training / Internship Agreement","category":"internship","prefix":"PLX-INT","restricted":true,"ceo":true,"roles":["hr","executive"],"ver":"restricted","desc":"Supervised educational training arrangement requiring management/legal review."},
    {"key":"internship_completion","name":"Internship Completion Letter","category":"internship","prefix":"PLX-INT","restricted":false,"ceo":false,"roles":["hr","executive"],"ver":"public","desc":"Verify successful completion of an internship program."},
    {"key":"completion_letter","name":"Completion Letter (Legacy)","category":"internship","prefix":"PLX-INT","restricted":false,"ceo":false,"roles":["hr","executive"],"ver":"public","desc":"Legacy completion letter classification preserved for historical records."},
    {"key":"internal_training_letter","name":"Internal Training Participation Letter","category":"internship","prefix":"PLX-INT","restricted":false,"ceo":false,"roles":["hr","executive","management"],"ver":"public","desc":"Confirm employee participation in internal training or upskilling."},
    {"key":"independent_contractor_agreement","name":"Independent Contractor Agreement","category":"engagement","prefix":"PLX-AGR","restricted":true,"ceo":true,"roles":["hr","executive","management"],"ver":"restricted","desc":"Project-based or retainer independent contractor agreement with IP & payment terms."},
    {"key":"project_based_agreement","name":"Project-Based Engagement Agreement","category":"engagement","prefix":"PLX-AGR","restricted":true,"ceo":true,"roles":["executive","management"],"ver":"restricted","desc":"Fixed-scope or milestone-based project engagement agreement."},
    {"key":"consultancy_retainer_agreement","name":"Consultancy / Retainer Agreement","category":"engagement","prefix":"PLX-AGR","restricted":true,"ceo":true,"roles":["executive","management"],"ver":"restricted","desc":"Ongoing advisory or consultancy retainer agreement."},
    {"key":"deferred_fee_agreement","name":"Deferred Fee Agreement","category":"engagement","prefix":"PLX-AGR","restricted":true,"ceo":true,"roles":["executive","finance"],"ver":"restricted","desc":"Legally reviewed deferred compensation agreement with explicit payable amount & deadline."},
    {"key":"revenue_sharing_agreement","name":"Revenue Sharing Agreement","category":"commercial","prefix":"PLX-AGR","restricted":true,"ceo":true,"roles":["executive"],"ver":"restricted","desc":"Commercial revenue-sharing agreement (does NOT grant equity or shareholding)."},
    {"key":"profit_sharing_agreement","name":"Profit Sharing Agreement","category":"commercial","prefix":"PLX-AGR","restricted":true,"ceo":true,"roles":["executive"],"ver":"restricted","desc":"Net profit-sharing agreement defining permitted expenses & accounting (no equity)."},
    {"key":"business_collaboration_mou","name":"Business Collaboration MoU","category":"commercial","prefix":"PLX-AGR","restricted":true,"ceo":true,"roles":["executive","management"],"ver":"restricted","desc":"Memorandum of Understanding for commercial or technical collaboration."},
    {"key":"partnership_agreement","name":"Project-Specific Partnership Agreement","category":"commercial","prefix":"PLX-AGR","restricted":true,"ceo":true,"roles":["executive"],"ver":"restricted","desc":"Formal project-specific business partnership agreement requiring CEO approval."},
    {"key":"experience_letter","name":"Employee Experience Letter","category":"experience","prefix":"PLX-EXP","restricted":false,"ceo":false,"roles":["hr","executive"],"ver":"public","desc":"Verified employment experience letter with automatic service duration calculation."},
    {"key":"internship_experience_letter","name":"Internship Experience Letter","category":"experience","prefix":"PLX-EXP","restricted":false,"ceo":false,"roles":["hr","executive"],"ver":"public","desc":"Verified internship experience letter with dates and supervisor remarks."},
    {"key":"contractor_experience_letter","name":"Contractor / Service Experience Letter","category":"experience","prefix":"PLX-EXP","restricted":false,"ceo":false,"roles":["hr","executive","management"],"ver":"public","desc":"Verified service confirmation for independent contractors."},
    {"key":"employment_verification","name":"Employment Verification Letter","category":"experience","prefix":"PLX-EXP","restricted":false,"ceo":false,"roles":["hr","executive"],"ver":"public","desc":"Confirm current active employment status and designation."},
    {"key":"project_contribution_letter","name":"Project Contribution & Reference Letter","category":"experience","prefix":"PLX-EXP","restricted":false,"ceo":false,"roles":["hr","executive","management"],"ver":"public","desc":"Verify an individual's contribution to specific company projects."},
    {"key":"company_experience_capability","name":"Company Experience & Capability Letter","category":"experience","prefix":"PLX-EXP","restricted":true,"ceo":true,"roles":["executive","management"],"ver":"public","desc":"Describe verified organizational capabilities and completed company projects."},
    {"key":"salary_certificate","name":"Salary Certificate","category":"hr_admin","prefix":"LTR","restricted":true,"ceo":false,"roles":["hr","finance","executive"],"ver":"restricted","desc":"Official salary certification for banking, visa, or verification purposes."},
    {"key":"promotion_letter","name":"Promotion / Increment Letter","category":"hr_admin","prefix":"LTR","restricted":true,"ceo":true,"roles":["hr","executive"],"ver":"restricted","desc":"Formal notice of role promotion and/or compensation revision."},
    {"key":"department_transfer_letter","name":"Designation / Department Transfer Letter","category":"hr_admin","prefix":"LTR","restricted":false,"ceo":false,"roles":["hr","executive"],"ver":"public","desc":"Official notice of internal department or designation change."},
    {"key":"wfh_approval_letter","name":"Work From Home / Official Duty Letter","category":"hr_admin","prefix":"LTR","restricted":false,"ceo":false,"roles":["hr","executive","management"],"ver":"public","desc":"Formal authorization for remote work or official duty assignment."},
    {"key":"leave_approval_letter","name":"Leave Approval Letter","category":"hr_admin","prefix":"LTR","restricted":false,"ceo":false,"roles":["hr","executive"],"ver":"public","desc":"Official confirmation letter referencing an already-approved leave application."},
    {"key":"appreciation_letter","name":"Appreciation & Recognition Letter","category":"hr_admin","prefix":"LTR","restricted":false,"ceo":false,"roles":["hr","executive","management"],"ver":"public","desc":"Formal recognition of outstanding employee performance or milestone."},
    {"key":"nda_agreement","name":"Non-Disclosure Agreement (NDA)","category":"confidentiality","prefix":"PLX-AGR","restricted":true,"ceo":true,"roles":["hr","executive","management"],"ver":"restricted","desc":"Mutual or unilateral NDA protecting confidential business, client, and technical data."},
    {"key":"ip_assignment_agreement","name":"Intellectual Property Assignment Agreement","category":"confidentiality","prefix":"PLX-AGR","restricted":true,"ceo":true,"roles":["executive"],"ver":"restricted","desc":"Transfer and assignment of software, source code, and deliverables IP."},
    {"key":"software_development_agreement","name":"Software Development & SLA Agreement","category":"confidentiality","prefix":"PLX-AGR","restricted":true,"ceo":true,"roles":["executive","management"],"ver":"restricted","desc":"Client software engineering, source code handover, and maintenance SLA."},
    {"key":"warning_letter","name":"Formal Written Warning Letter","category":"disciplinary","prefix":"LTR","restricted":true,"ceo":false,"roles":["hr","executive"],"ver":"restricted","desc":"Human-reviewed disciplinary warning notice with corrective action plan."},
    {"key":"show_cause_notice","name":"Show Cause / Disciplinary Notice","category":"disciplinary","prefix":"LTR","restricted":true,"ceo":false,"roles":["hr","executive"],"ver":"restricted","desc":"Formal notice requesting written explanation prior to disciplinary review."},
    {"key":"relieving_letter","name":"Relieving Letter","category":"disciplinary","prefix":"LTR","restricted":false,"ceo":false,"roles":["hr","executive"],"ver":"public","desc":"Confirm formal separation and clearance of handover obligations."},
    {"key":"termination_letter","name":"Termination Letter","category":"disciplinary","prefix":"LTR","restricted":true,"ceo":true,"roles":["hr","executive"],"ver":"restricted","desc":"Formal employment termination notice requiring Executive/CEO review."},
    {"key":"client_proposal_letter","name":"Client Proposal / Project Acceptance","category":"general","prefix":"LTR","restricted":false,"ceo":false,"roles":["executive","management","finance"],"ver":"public","desc":"Official commercial correspondence for external clients or partners."},
    {"key":"authorization_letter","name":"Corporate Authorization Letter","category":"general","prefix":"LTR","restricted":true,"ceo":true,"roles":["executive"],"ver":"public","desc":"Authorize an individual or representative to act on behalf of the company."},
    {"key":"custom","name":"Custom Corporate Letter","category":"general","prefix":"LTR","restricted":false,"ceo":false,"roles":["hr","executive","management","finance"],"ver":"public","desc":"Flexible custom corporate letter on official Prolx Limited letterhead."}
  ]$json$::jsonb;
  t_item jsonb;
begin
  for org_rec in select id from public.organizations loop
    for t_item in select * from jsonb_array_elements(v_templates) loop
      insert into public.letter_templates (
        organization_id, template_key, name, category, description,
        reference_prefix, is_restricted, requires_ceo_approval,
        allowed_roles, verification_level, is_system, is_active
      ) values (
        org_rec.id,
        t_item->>'key',
        t_item->>'name',
        t_item->>'category',
        t_item->>'desc',
        t_item->>'prefix',
        (t_item->>'restricted')::boolean,
        (t_item->>'ceo')::boolean,
        array(select jsonb_array_elements_text(t_item->'roles')),
        t_item->>'ver',
        true,
        true
      )
      on conflict (organization_id, template_key) do update set
        name = excluded.name,
        category = excluded.category,
        description = excluded.description,
        reference_prefix = excluded.reference_prefix,
        is_restricted = excluded.is_restricted,
        requires_ceo_approval = excluded.requires_ceo_approval,
        allowed_roles = excluded.allowed_roles,
        verification_level = excluded.verification_level,
        updated_at = now()
      returning id into tpl_id;

      insert into public.letter_template_versions (
        template_id, organization_id, version_number, document_title, body_template, status
      ) values (
        tpl_id, org_rec.id, 1, t_item->>'name', t_item->>'desc', 'published'
      )
      on conflict (template_id, version_number) do nothing;
    end loop;
  end loop;
end;
$$;

-- 4. Backfill template_id & template_version_id on all existing company_letters
update public.company_letters cl
set
  template_id = lt.id,
  template_version_id = (
    select ltv.id from public.letter_template_versions ltv
    where ltv.template_id = lt.id
    order by ltv.version_number desc limit 1
  ),
  category = coalesce(nullif(cl.category, 'general'), lt.category)
from public.letter_templates lt
where lt.organization_id = cl.organization_id
  and lt.template_key = cl.letter_type
  and cl.template_id is null;

-- 5. Enforce relational integrity (FK to letter_templates instead of brittle hardcoded CHECK)
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.company_letters'::regclass
      and conname = 'company_letters_template_key_fkey'
  ) then
    alter table public.company_letters
      add constraint company_letters_template_key_fkey
      foreign key (organization_id, letter_type)
      references public.letter_templates (organization_id, template_key)
      on update cascade on delete restrict;
  end if;
end;
$$;

-- 6. Ensure letter_sequences is safely >= max existing LTR-2026-XXXX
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

-- 7. Harden prolx_create_letter_v2 to validate against active letter_templates registry
create or replace function public.prolx_create_letter_v2(
  p_org uuid,
  p_workspace text,
  p_payload jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  v_type text := nullif(trim(coalesce(p_payload->>'letter_type', '')), '');
  tpl public.letter_templates;
  tpl_ver_id uuid;
  prefix text;
  new_id text;
  rec_id uuid := nullif(trim(coalesce(p_payload->>'recipient_id', '')), '')::uuid;
  ltr_row public.company_letters;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('hr', 'executive', 'management', 'finance') then
    raise exception 'Letter creation denied in this workspace' using errcode = '42501';
  end if;

  if v_type is null then
    raise exception 'Template identifier is required' using errcode = '22023';
  end if;

  select * into tpl
  from public.letter_templates
  where organization_id = p_org and template_key = v_type;

  if not found then
    raise exception 'Invalid or unregistered document template: %', v_type using errcode = '22023';
  end if;

  if not tpl.is_active or tpl.archived_at is not null then
    raise exception 'This document template is disabled or archived' using errcode = '22023';
  end if;

  if not (p_workspace = any(tpl.allowed_roles)) and p_workspace <> 'executive' then
    raise exception 'Your workspace role (%) is not authorized for template %', p_workspace, tpl.name using errcode = '42501';
  end if;

  select id into tpl_ver_id
  from public.letter_template_versions
  where template_id = tpl.id and status = 'published'
  order by version_number desc limit 1;

  prefix := coalesce(nullif(trim(p_payload->>'reference_prefix'), ''), tpl.reference_prefix, 'LTR');
  new_id := public.prolx_next_letter_ref(p_org, prefix, extract(year from current_date)::integer);

  insert into public.company_letters (
    id, organization_id, template_id, template_version_id,
    letter_type, category, recipient_id, recipient_type,
    recipient_name, recipient_email, created_by, subject, content,
    status, approval_status, requires_ceo_approval, verification_level, notes
  ) values (
    new_id,
    p_org,
    tpl.id,
    tpl_ver_id,
    tpl.template_key,
    tpl.category,
    rec_id,
    coalesce(nullif(trim(p_payload->>'recipient_type'), ''), 'employee'),
    trim(coalesce(p_payload->>'recipient_name', '')),
    nullif(trim(coalesce(p_payload->>'recipient_email', '')), ''),
    actor,
    trim(coalesce(p_payload->>'subject', tpl.name)),
    coalesce(p_payload->'content', '{}'::jsonb),
    'draft',
    'draft',
    tpl.requires_ceo_approval,
    tpl.verification_level,
    nullif(trim(coalesce(p_payload->>'notes', '')), '')
  ) returning * into ltr_row;

  insert into public.letter_approval_history (letter_id, organization_id, actor_id, action, note)
  values (new_id, p_org, actor, 'created_draft', 'Draft created from template ' || tpl.template_key);

  perform public.prolx_audit(p_org, p_workspace, 'create', 'company_letter', new_id, jsonb_build_object('template', tpl.template_key));
  return to_jsonb(ltr_row);
end;
$$;

-- 8. Custom Template Creation RPC (no future SQL migration needed)
create or replace function public.prolx_save_custom_template(
  p_org uuid,
  p_workspace text,
  p_payload jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  v_key text := lower(regexp_replace(trim(coalesce(p_payload->>'template_key', '')), '[^a-z0-9_]+', '_', 'g'));
  v_name text := trim(coalesce(p_payload->>'name', ''));
  v_cat text := coalesce(nullif(trim(p_payload->>'category'), ''), 'general');
  tpl_row public.letter_templates;
  ver_num integer := 1;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('hr', 'executive') then
    raise exception 'Only HR or Executive administrators can manage letter templates' using errcode = '42501';
  end if;
  if length(v_key) < 3 or length(v_name) < 2 then
    raise exception 'Valid template key and display name are required' using errcode = '22023';
  end if;

  insert into public.letter_templates (
    organization_id, template_key, name, category, description,
    reference_prefix, is_restricted, requires_ceo_approval,
    allowed_roles, verification_level, is_system, is_active, created_by
  ) values (
    p_org,
    v_key,
    v_name,
    v_cat,
    nullif(trim(coalesce(p_payload->>'description', '')), ''),
    coalesce(nullif(trim(p_payload->>'reference_prefix'), ''), 'LTR'),
    coalesce((p_payload->>'is_restricted')::boolean, false),
    coalesce((p_payload->>'requires_ceo_approval')::boolean, false),
    coalesce(array(select jsonb_array_elements_text(p_payload->'allowed_roles')), array['hr','executive']),
    coalesce(nullif(p_payload->>'verification_level', ''), 'public'),
    false,
    coalesce((p_payload->>'is_active')::boolean, true),
    actor
  )
  on conflict (organization_id, template_key) do update set
    name = excluded.name,
    category = excluded.category,
    description = excluded.description,
    is_restricted = excluded.is_restricted,
    requires_ceo_approval = excluded.requires_ceo_approval,
    is_active = excluded.is_active,
    updated_at = now()
  returning * into tpl_row;

  select coalesce(max(version_number), 0) + 1 into ver_num
  from public.letter_template_versions where template_id = tpl_row.id;

  insert into public.letter_template_versions (
    template_id, organization_id, version_number, document_title,
    fields_schema, body_template, status, created_by
  ) values (
    tpl_row.id, p_org, ver_num, v_name,
    coalesce(p_payload->'fields_schema', '[]'::jsonb),
    coalesce(p_payload->>'body_template', ''),
    'published', actor
  );

  perform public.prolx_audit(p_org, p_workspace, 'save_template', 'letter_template', tpl_row.id::text, jsonb_build_object('key', v_key, 'version', ver_num));
  return to_jsonb(tpl_row);
end;
$$;

-- 9. Secure Employee Self-Service Issued Letters RPC
create or replace function public.prolx_my_issued_letters(p_org uuid)
returns table (
  id text,
  letter_type text,
  category text,
  subject text,
  recipient_name text,
  recipient_email text,
  content jsonb,
  approval_status text,
  issued_at timestamptz,
  revoked_at timestamptz,
  revoked_reason text,
  superseded_by text,
  verification_token text,
  artifact_hash text,
  pdf_storage_path text,
  branding_snapshot jsonb
) language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
begin
  perform public.prolx_require('staff', p_org);
  return query
  select
    cl.id, cl.letter_type, cl.category, cl.subject,
    cl.recipient_name, cl.recipient_email, cl.content,
    cl.approval_status, cl.issued_at, cl.revoked_at, cl.revoked_reason,
    cl.superseded_by, cl.verification_token, cl.artifact_hash,
    cl.pdf_storage_path, cl.branding_snapshot
  from public.company_letters cl
  where cl.organization_id = p_org
    and cl.recipient_id = actor
    and cl.approval_status in ('issued', 'revoked', 'superseded')
    and cl.archived_at is null
  order by cl.issued_at desc nulls last, cl.created_at desc;
end;
$$;

-- 10. Update prolx_verify_letter to handle expired state cleanly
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

  ver_status := case
    when ltr.approval_status = 'revoked' then 'revoked'
    when ltr.approval_status = 'superseded' then 'superseded'
    when ltr.expires_at is not null and ltr.expires_at < current_date then 'expired'
    when ltr.approval_status = 'issued' then 'valid'
    else 'unable_to_verify'
  end;

  if ltr.verification_level = 'restricted' then
    masked_recipient := 'Restricted (Authorized Verification Required)';
  else
    masked_recipient := regexp_replace(coalesce(ltr.recipient_name, 'Recipient'), '(?<=.{2}).', '*', 'g');
  end if;

  return jsonb_build_object(
    'valid', ver_status = 'valid',
    'status', ver_status,
    'verification_level', ltr.verification_level,
    'reference', ltr.id,
    'document_type', ltr.letter_type,
    'subject', case when ltr.verification_level = 'restricted' then 'Confidential Corporate Document' else ltr.subject end,
    'recipient_masked', masked_recipient,
    'issued_at', ltr.issued_at,
    'expires_at', ltr.expires_at,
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

-- 11. Grants
revoke all on function
  public.prolx_save_custom_template(uuid, text, jsonb),
  public.prolx_my_issued_letters(uuid)
from public, anon, authenticated;

grant execute on function
  public.prolx_save_custom_template(uuid, text, jsonb),
  public.prolx_my_issued_letters(uuid)
to authenticated;

commit;


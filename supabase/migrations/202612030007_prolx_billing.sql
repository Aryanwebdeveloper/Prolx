begin;

create sequence public.prolx_invoice_number;
select setval('public.prolx_invoice_number', coalesce(max(substring(id from '^INV-[0-9]{4}-([0-9]{1,12})$')::bigint), 0) + 1, false)
from public.invoices;
revoke all on sequence public.prolx_invoice_number from public, anon, authenticated;

create function public.prolx_invoice_lines(p_items jsonb)
returns table (description text, quantity numeric, unit_price numeric, total numeric, display_order integer)
language plpgsql immutable set search_path = '' as $$
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'An invoice requires line items' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) not between 1 and 100 or exists (
    select 1 from jsonb_array_elements(p_items) item where
      coalesce(jsonb_typeof(item->'description'), '') <> 'string'
      or coalesce(jsonb_typeof(item->'quantity'), '') <> 'number'
      or coalesce(jsonb_typeof(item->'unit_price'), '') <> 'number'
      or length(trim(item->>'description')) not between 1 and 1000
  ) then raise exception 'Check invoice descriptions and amounts' using errcode = '22023'; end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) item
    where (item->>'quantity')::numeric not between 0.01 and 99999999.99
      or (item->>'unit_price')::numeric not between 0 and 9999999999.99
      or (item->>'quantity')::numeric <> round((item->>'quantity')::numeric, 2)
      or (item->>'unit_price')::numeric <> round((item->>'unit_price')::numeric, 2)
  ) then raise exception 'Quantities and prices must use up to two decimal places' using errcode = '22023'; end if;
  return query select trim(item->>'description'), (item->>'quantity')::numeric, (item->>'unit_price')::numeric,
    round((item->>'quantity')::numeric * (item->>'unit_price')::numeric, 2), (position - 1)::integer
  from jsonb_array_elements(p_items) with ordinality as entries(item, position);
end;
$$;

create function public.prolx_save_invoice(p_workspace text, p_id text, p_changes jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  org uuid := (select o.id from public.organizations o where o.slug = 'prolx');
  invoice public.invoices;
  previous_status text;
  next_status text;
  issue_day date;
  due_day date;
  tax numeric;
  reduction numeric;
  net numeric;
  gross numeric;
  lines jsonb := p_changes->'items';
  invoice_no text;
  serial_number text;
  client uuid;
begin
  perform public.prolx_require(p_workspace, org);
  if p_workspace not in ('executive', 'finance') then raise exception 'Invoice access denied' using errcode = '42501'; end if;
  if p_changes is null or jsonb_typeof(p_changes) <> 'object' then raise exception 'Invalid invoice details' using errcode = '22023'; end if;

  if p_id is not null then
    select * into invoice from public.invoices where id = p_id for update;
    if not found then raise exception 'Invoice unavailable' using errcode = '22023'; end if;
    previous_status := invoice.status;
    if p_changes ? 'before' and p_changes->>'before' is distinct from previous_status then
      raise exception 'Invoice status has changed. Refresh before updating.' using errcode = '22023';
    end if;
    if previous_status in ('paid','cancelled') and (lines is not null or p_changes ? 'tax_rate' or p_changes ? 'discount') then
      raise exception 'Financial amounts are locked on paid and cancelled invoices' using errcode = '22023';
    end if;
  else
    client := (p_changes->>'client_id')::uuid;
    if not exists (select 1 from public.profiles p where p.id = client and p.role = 'client' and p.status = 'active') then
      raise exception 'Choose an active client' using errcode = '22023';
    end if;
    issue_day := coalesce((p_changes->>'issue_date')::date, (now() at time zone 'Asia/Karachi')::date);
    perform 1 from public.prolx_invoice_lines(lines);
  end if;

  due_day := case when p_changes ? 'due_date' then (p_changes->>'due_date')::date else invoice.due_date end;
  tax := coalesce((p_changes->>'tax_rate')::numeric, invoice.tax_rate, 0);
  reduction := coalesce((p_changes->>'discount')::numeric, invoice.discount, 0);
  if tax < 0 or tax > 100 or tax <> round(tax, 2) or reduction < 0 or reduction <> round(reduction, 2)
    or length(p_changes->>'notes') > 12000 then raise exception 'Check invoice tax, discount and notes' using errcode = '22023'; end if;
  next_status := case when p_id is null then 'draft' else coalesce(p_changes->>'status', previous_status) end;
  if next_status is distinct from previous_status and p_id is not null and not coalesce((previous_status, next_status) in (
    ('draft','sent'), ('draft','cancelled'), ('sent','paid'), ('sent','overdue'), ('sent','cancelled'), ('overdue','paid'), ('overdue','cancelled')
  ), false) then raise exception 'Invalid invoice status transition' using errcode = '22023'; end if;

  if lines is not null then
    select sum(l.total) into net from public.prolx_invoice_lines(lines) l;
  else net := invoice.subtotal;
  end if;
  if p_id is null or lines is not null or p_changes ? 'tax_rate' or p_changes ? 'discount' then
    gross := net + round(net * tax / 100, 2) - reduction;
    if gross < 0 or gross > 9999999999.99 or net > 9999999999.99 then raise exception 'Invoice total is outside the supported range' using errcode = '22023'; end if;
  else gross := invoice.total;
  end if;

  if p_id is null then
    serial_number := nextval('public.prolx_invoice_number')::text;
    invoice_no := 'INV-' || extract(year from issue_day)::text || '-' || lpad(serial_number, greatest(4, length(serial_number)), '0');
    insert into public.invoices (id, client_id, created_by, issue_date, due_date, subtotal, tax_rate, discount, total, notes)
      values (invoice_no, client, auth.uid(), issue_day, due_day, net, tax, reduction, gross, p_changes->>'notes') returning * into invoice;
  else
    update public.invoices set status = next_status, due_date = due_day, subtotal = net, tax_rate = tax, discount = reduction, total = gross,
      notes = case when p_changes ? 'notes' then p_changes->>'notes' else invoice.notes end,
      pdf_url = case when p_changes ? 'pdf_url' then p_changes->>'pdf_url' else invoice.pdf_url end
      where id = p_id returning * into invoice;
  end if;
  if lines is not null then
    delete from public.invoice_items where invoice_id = invoice.id;
    insert into public.invoice_items (invoice_id, description, quantity, unit_price, total, display_order)
      select invoice.id, l.description, l.quantity, l.unit_price, l.total, l.display_order from public.prolx_invoice_lines(lines) l;
  end if;
  perform public.prolx_audit(org, p_workspace, case when p_id is null then 'create' else 'update' end, 'invoice', invoice.id,
    jsonb_build_object('previous_status',previous_status,'status',invoice.status,'total',invoice.total));
  return jsonb_build_object('invoice', to_jsonb(invoice), 'newly_paid', invoice.status = 'paid' and previous_status is distinct from 'paid');
end;
$$;

create function public.prolx_invoice_clients(p_org uuid, p_workspace text, p_search text)
returns table (id uuid, full_name text, email text) language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive','finance','management') or not exists (select 1 from public.organizations o where o.id = p_org and o.slug = 'prolx') then
    raise exception 'Client lookup access denied' using errcode = '42501';
  end if;
  return query select p.id, p.full_name, case when p_workspace <> 'management' then p.email end from public.profiles p
  where p.role = 'client' and p.status = 'active' and (coalesce(p.full_name,'') ilike '%' || left(coalesce(p_search,''),100) || '%'
    or (p_workspace <> 'management' and coalesce(p.email,'') ilike '%' || left(coalesce(p_search,''),100) || '%'))
  order by p.full_name, p.id limit 100;
end;
$$;

drop policy if exists invoices_select_staff on public.invoices;
drop policy if exists invoices_select_client on public.invoices;
drop policy if exists invoices_insert_staff on public.invoices;
drop policy if exists invoices_update_staff on public.invoices;
drop policy if exists invoice_items_insert_staff on public.invoice_items;
drop policy if exists invoice_items_update_staff on public.invoice_items;
drop policy if exists invoice_items_delete_staff on public.invoice_items;
create policy invoices_select_client on public.invoices for select to authenticated using (
  client_id = auth.uid() and status <> 'draft' and exists (select 1 from public.profiles p where p.id = auth.uid() and p.status = 'active')
);
revoke insert, update on public.invoices from anon, authenticated;
revoke insert, update, delete on public.invoice_items from anon, authenticated;

revoke all on function public.prolx_invoice_lines(jsonb), public.prolx_save_invoice(text, text, jsonb), public.prolx_invoice_clients(uuid, text, text) from public, anon, authenticated;
grant execute on function public.prolx_save_invoice(text, text, jsonb), public.prolx_invoice_clients(uuid, text, text) to authenticated;

commit;

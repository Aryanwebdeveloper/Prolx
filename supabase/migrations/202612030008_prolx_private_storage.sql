begin;

update storage.buckets set public = false where id in ('attendance_proofs','invoices','letters');

drop policy if exists attendance_storage_read_auth on storage.objects;
drop policy if exists attendance_storage_insert_staff on storage.objects;
drop policy if exists invoices_storage_read_auth on storage.objects;
drop policy if exists invoices_storage_insert_staff on storage.objects;
drop policy if exists letters_storage_read_auth on storage.objects;

create policy attendance_storage_read_own on storage.objects for select to authenticated using (
  bucket_id = 'attendance_proofs' and (storage.foldername(name))[1] = auth.uid()::text
  and exists (select 1 from public.profiles p where p.id = auth.uid() and p.status = 'active')
);
create policy attendance_storage_insert_own on storage.objects for insert to authenticated with check (
  bucket_id = 'attendance_proofs' and (storage.foldername(name))[1] = auth.uid()::text
  and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'staff' and p.status = 'active')
);

-- Use the active-profile administrator check for legacy certificate management.
drop policy if exists certificates_select_admin on public.certificates;
drop policy if exists certificates_insert_admin on public.certificates;
drop policy if exists certificates_update_admin on public.certificates;
drop policy if exists certificates_delete_admin on public.certificates;
create policy certificates_manage on public.certificates for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists letters_select_recipient on public.company_letters;
drop policy if exists letters_select_creator on public.company_letters;
create policy letters_select_recipient on public.company_letters for select to authenticated using (
  recipient_id = auth.uid() and status = 'sent'
  and exists (select 1 from public.profiles p where p.id = auth.uid() and p.status = 'active')
);

commit;

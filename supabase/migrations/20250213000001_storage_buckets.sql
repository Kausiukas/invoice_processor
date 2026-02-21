-- Create storage buckets (run in Supabase SQL editor if buckets don't exist)
-- Or create via Dashboard: Storage > New Bucket > invoices-pdf, invoices-exports

-- Policy: users can upload to their own folder in invoices-pdf
insert into storage.buckets (id, name, public)
values ('invoices-pdf', 'invoices-pdf', false)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('invoices-exports', 'invoices-exports', false)
on conflict (id) do nothing;

-- RLS for storage.objects
create policy "Users can upload own PDFs" on storage.objects
  for insert with check (
    bucket_id = 'invoices-pdf' and
    (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Users can read own PDFs" on storage.objects
  for select using (
    bucket_id = 'invoices-pdf' and
    (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Users can delete own PDFs" on storage.objects
  for delete using (
    bucket_id = 'invoices-pdf' and
    (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Users can upload own exports" on storage.objects
  for insert with check (
    bucket_id = 'invoices-exports' and
    (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Users can read own exports" on storage.objects
  for select using (
    bucket_id = 'invoices-exports' and
    (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Users can delete own exports" on storage.objects
  for delete using (
    bucket_id = 'invoices-exports' and
    (storage.foldername(name))[1] = auth.uid()::text
  );

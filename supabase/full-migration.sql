-- Full migration: run this in Supabase Dashboard > SQL Editor if CLI is not used
-- Or: psql $DATABASE_URL -f supabase/full-migration.sql

-- ========== 1. Tables ==========
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'processing' check (status in ('processing', 'ready', 'error')),
  vendor_name text,
  invoice_number text,
  invoice_date date,
  total_amount decimal(15, 2),
  currency text default 'EUR',
  pdf_path text,
  extracted_data jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.line_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  description text,
  quantity decimal(15, 2),
  unit_price decimal(15, 2),
  total decimal(15, 2),
  sort_order int default 0
);

create table if not exists public.generated_files (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  file_path text not null,
  created_at timestamptz default now()
);

create index if not exists invoices_user_id_idx on public.invoices(user_id);
create index if not exists invoices_status_idx on public.invoices(status);
create index if not exists invoices_created_at_idx on public.invoices(created_at desc);
create index if not exists line_items_invoice_id_idx on public.line_items(invoice_id);
create index if not exists generated_files_invoice_id_idx on public.generated_files(invoice_id);

-- ========== 2. RLS ==========
alter table public.invoices enable row level security;
alter table public.line_items enable row level security;
alter table public.generated_files enable row level security;

drop policy if exists "Users can view own invoices" on public.invoices;
drop policy if exists "Users can insert own invoices" on public.invoices;
drop policy if exists "Users can update own invoices" on public.invoices;
drop policy if exists "Users can delete own invoices" on public.invoices;

create policy "Users can view own invoices" on public.invoices for select using (auth.uid() = user_id);
create policy "Users can insert own invoices" on public.invoices for insert with check (auth.uid() = user_id);
create policy "Users can update own invoices" on public.invoices for update using (auth.uid() = user_id);
create policy "Users can delete own invoices" on public.invoices for delete using (auth.uid() = user_id);

drop policy if exists "Users can view own line_items" on public.line_items;
drop policy if exists "Users can insert line_items for own invoices" on public.line_items;
drop policy if exists "Users can update line_items for own invoices" on public.line_items;
drop policy if exists "Users can delete line_items for own invoices" on public.line_items;

create policy "Users can view own line_items" on public.line_items for select using (exists (select 1 from public.invoices i where i.id = invoice_id and i.user_id = auth.uid()));
create policy "Users can insert line_items for own invoices" on public.line_items for insert with check (exists (select 1 from public.invoices i where i.id = invoice_id and i.user_id = auth.uid()));
create policy "Users can update line_items for own invoices" on public.line_items for update using (exists (select 1 from public.invoices i where i.id = invoice_id and i.user_id = auth.uid()));
create policy "Users can delete line_items for own invoices" on public.line_items for delete using (exists (select 1 from public.invoices i where i.id = invoice_id and i.user_id = auth.uid()));

drop policy if exists "Users can view own generated_files" on public.generated_files;
drop policy if exists "Users can insert generated_files for own invoices" on public.generated_files;

create policy "Users can view own generated_files" on public.generated_files for select using (exists (select 1 from public.invoices i where i.id = invoice_id and i.user_id = auth.uid()));
create policy "Users can insert generated_files for own invoices" on public.generated_files for insert with check (exists (select 1 from public.invoices i where i.id = invoice_id and i.user_id = auth.uid()));

-- ========== 3. Storage buckets & policies ==========
-- Create buckets (may need to run via Dashboard > Storage if this fails)
insert into storage.buckets (id, name, public)
values ('invoices-pdf', 'invoices-pdf', false)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('invoices-exports', 'invoices-exports', false)
on conflict (id) do nothing;

-- Storage policies: files under userId/...
-- Drop first to allow re-run
drop policy if exists "Users can upload own PDFs" on storage.objects;
drop policy if exists "Users can read own PDFs" on storage.objects;
drop policy if exists "Users can delete own PDFs" on storage.objects;
drop policy if exists "Users can upload own exports" on storage.objects;
drop policy if exists "Users can read own exports" on storage.objects;
drop policy if exists "Users can delete own exports" on storage.objects;

create policy "Users can upload own PDFs" on storage.objects for insert with check (
  bucket_id = 'invoices-pdf' and (storage.foldername(name))[1] = auth.uid()::text
);
create policy "Users can read own PDFs" on storage.objects for select using (
  bucket_id = 'invoices-pdf' and (storage.foldername(name))[1] = auth.uid()::text
);
create policy "Users can delete own PDFs" on storage.objects for delete using (
  bucket_id = 'invoices-pdf' and (storage.foldername(name))[1] = auth.uid()::text
);
create policy "Users can upload own exports" on storage.objects for insert with check (
  bucket_id = 'invoices-exports' and (storage.foldername(name))[1] = auth.uid()::text
);
create policy "Users can read own exports" on storage.objects for select using (
  bucket_id = 'invoices-exports' and (storage.foldername(name))[1] = auth.uid()::text
);
create policy "Users can delete own exports" on storage.objects for delete using (
  bucket_id = 'invoices-exports' and (storage.foldername(name))[1] = auth.uid()::text
);

-- ========== 4. User settings ==========
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  settings jsonb not null default '{}',
  updated_at timestamptz default now()
);

create index if not exists user_settings_updated_at_idx on public.user_settings(updated_at desc);

alter table public.user_settings enable row level security;

create policy "Users can view own settings" on public.user_settings for select using (auth.uid() = user_id);
create policy "Users can insert own settings" on public.user_settings for insert with check (auth.uid() = user_id);
create policy "Users can update own settings" on public.user_settings for update using (auth.uid() = user_id);

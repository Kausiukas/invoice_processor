-- invoices table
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

-- line_items table
create table if not exists public.line_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  description text,
  quantity decimal(15, 2),
  unit_price decimal(15, 2),
  total decimal(15, 2),
  sort_order int default 0
);

-- generated_files table (Excel exports)
create table if not exists public.generated_files (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  file_path text not null,
  created_at timestamptz default now()
);

-- indexes
create index if not exists invoices_user_id_idx on public.invoices(user_id);
create index if not exists invoices_status_idx on public.invoices(status);
create index if not exists invoices_created_at_idx on public.invoices(created_at desc);
create index if not exists line_items_invoice_id_idx on public.line_items(invoice_id);
create index if not exists generated_files_invoice_id_idx on public.generated_files(invoice_id);

-- RLS
alter table public.invoices enable row level security;
alter table public.line_items enable row level security;
alter table public.generated_files enable row level security;

-- RLS policies: users see only their own data
create policy "Users can view own invoices" on public.invoices
  for select using (auth.uid() = user_id);

create policy "Users can insert own invoices" on public.invoices
  for insert with check (auth.uid() = user_id);

create policy "Users can update own invoices" on public.invoices
  for update using (auth.uid() = user_id);

create policy "Users can delete own invoices" on public.invoices
  for delete using (auth.uid() = user_id);

create policy "Users can view own line_items" on public.line_items
  for select using (exists (select 1 from public.invoices i where i.id = invoice_id and i.user_id = auth.uid()));

create policy "Users can insert line_items for own invoices" on public.line_items
  for insert with check (exists (select 1 from public.invoices i where i.id = invoice_id and i.user_id = auth.uid()));

create policy "Users can update line_items for own invoices" on public.line_items
  for update using (exists (select 1 from public.invoices i where i.id = invoice_id and i.user_id = auth.uid()));

create policy "Users can delete line_items for own invoices" on public.line_items
  for delete using (exists (select 1 from public.invoices i where i.id = invoice_id and i.user_id = auth.uid()));

create policy "Users can view own generated_files" on public.generated_files
  for select using (exists (select 1 from public.invoices i where i.id = invoice_id and i.user_id = auth.uid()));

create policy "Users can insert generated_files for own invoices" on public.generated_files
  for insert with check (exists (select 1 from public.invoices i where i.id = invoice_id and i.user_id = auth.uid()));

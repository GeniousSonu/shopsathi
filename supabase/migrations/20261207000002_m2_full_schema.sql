-- M2: Full PRD Section 7 Schema + RLS on every table

-- 1. Devices (per-business bill numbering sequences)
create table if not exists public.devices (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  code text not null,
  last_sequence integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, code)
);

-- 2. Products
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  category_id uuid null references public.categories(id) on delete set null,
  name text not null,
  brand text not null default '',
  image_path text null,
  quick_sell boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Variants (cost_paise hidden from cashiers via variants_cashier view)
create table if not exists public.variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  sku text not null,
  barcode text not null,
  attributes jsonb not null default '{}'::jsonb,
  mrp_paise integer not null check (mrp_paise >= 0),
  price_paise integer not null check (price_paise >= 0),
  min_price_paise integer not null default 0 check (min_price_paise >= 0),
  cost_paise integer not null default 0 check (cost_paise >= 0),
  reorder_level integer not null default 5 check (reorder_level >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, barcode)
);

-- Cashier-safe view omitting cost_paise (ARCHITECTURE §4)
create or replace view public.variants_cashier with (security_invoker = true) as
select
  id, product_id, business_id, sku, barcode, attributes,
  mrp_paise, price_paise, min_price_paise, reorder_level, active,
  created_at, updated_at
from public.variants;

-- 4. Stock Movements (append-only)
create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  variant_id uuid not null references public.variants(id) on delete cascade,
  qty_delta integer not null,
  reason text not null check (reason in ('opening', 'purchase', 'sale', 'return', 'adjust', 'damage')),
  ref_id uuid null,
  note text not null default '',
  created_by uuid not null,
  device_id uuid null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. Customers (org-scoped, shared across all businesses of one owner)
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  phone text not null,
  name text not null default '',
  whatsapp_ok boolean not null default false,
  consent_at timestamptz null,
  notes text not null default '',
  anonymized_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, phone)
);

-- 6. Bills (append-only; voids are status updates or reversing entries via controlled flow)
create table if not exists public.bills (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  bill_no text not null,
  device_id uuid null,
  customer_id uuid null references public.customers(id) on delete set null,
  subtotal_paise integer not null check (subtotal_paise >= 0),
  item_discount_paise integer not null default 0 check (item_discount_paise >= 0),
  bill_discount_paise integer not null default 0 check (bill_discount_paise >= 0),
  coin_redeemed integer not null default 0 check (coin_redeemed >= 0),
  coin_discount_paise integer not null default 0 check (coin_discount_paise >= 0),
  round_off_paise integer not null default 0,
  total_paise integer not null check (total_paise >= 0),
  status text not null default 'completed' check (status in ('completed', 'void')),
  approved_by uuid null,
  public_token text not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, bill_no),
  unique (public_token)
);

-- 7. Bill Items (append-only snapshots)
create table if not exists public.bill_items (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references public.bills(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  variant_id uuid not null references public.variants(id),
  name_snapshot text not null,
  barcode_snapshot text not null,
  attributes_snapshot jsonb not null default '{}'::jsonb,
  qty integer not null check (qty > 0),
  mrp_paise integer not null check (mrp_paise >= 0),
  unit_price_paise integer not null check (unit_price_paise >= 0),
  discount_paise integer not null default 0 check (discount_paise >= 0),
  line_total_paise integer not null check (line_total_paise >= 0),
  cost_snapshot_paise integer not null default 0 check (cost_snapshot_paise >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 8. Payments (append-only)
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references public.bills(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  method text not null check (method in ('cash', 'upi', 'credit')),
  amount_paise integer not null check (amount_paise >= 0),
  reference text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 9. Coin Ledger (append-only, org-scoped)
create table if not exists public.coin_ledger (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  bill_id uuid null references public.bills(id) on delete set null,
  type text not null check (type in ('earn', 'redeem', 'reverse', 'adjust', 'expire')),
  coins integer not null,
  note text not null default '',
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 10. Credit Ledger (append-only udhaar)
create table if not exists public.credit_ledger (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  type text not null check (type in ('charge', 'payment')),
  amount_paise integer not null check (amount_paise > 0),
  bill_id uuid null references public.bills(id) on delete set null,
  note text not null default '',
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 11. Returns & Return Items
create table if not exists public.returns (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  original_bill_id uuid not null references public.bills(id),
  refund_method text not null check (refund_method in ('cash', 'upi', 'coins', 'credit')),
  refund_paise integer not null check (refund_paise >= 0),
  reason text not null default '',
  approved_by uuid null,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.return_items (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null references public.returns(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  bill_item_id uuid not null references public.bill_items(id),
  variant_id uuid not null references public.variants(id),
  qty integer not null check (qty > 0),
  refund_paise integer not null check (refund_paise >= 0),
  restock boolean not null default true,
  damaged boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 12. Audit Log (append-only)
create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  business_id uuid null references public.businesses(id) on delete set null,
  actor uuid not null,
  action text not null,
  entity text not null,
  entity_id uuid null,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Indexes
create index if not exists idx_products_biz on public.products(business_id);
create index if not exists idx_variants_biz_barcode on public.variants(business_id, barcode);
create index if not exists idx_variants_product on public.variants(product_id);
create index if not exists idx_stock_movements_variant on public.stock_movements(variant_id);
create index if not exists idx_customers_org_phone on public.customers(org_id, phone);
create index if not exists idx_bills_biz_created on public.bills(business_id, created_at desc);
create index if not exists idx_bill_items_bill on public.bill_items(bill_id);
create index if not exists idx_coin_ledger_customer on public.coin_ledger(org_id, customer_id);
create index if not exists idx_credit_ledger_customer on public.credit_ledger(org_id, customer_id);

-- Enable RLS on all M2 tables
alter table public.devices enable row level security;
alter table public.products enable row level security;
alter table public.variants enable row level security;
alter table public.stock_movements enable row level security;
alter table public.customers enable row level security;
alter table public.bills enable row level security;
alter table public.bill_items enable row level security;
alter table public.payments enable row level security;
alter table public.coin_ledger enable row level security;
alter table public.credit_ledger enable row level security;
alter table public.returns enable row level security;
alter table public.return_items enable row level security;
alter table public.audit_log enable row level security;

-- Helper to check business access by business_id alone
create or replace function public.can_access_business(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.businesses b
    where b.id = p_business_id and public.has_business_access(b.org_id, b.id)
  );
$$;

create or replace function public.can_biz_permission(p_business_id uuid, p_key text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.businesses b
    where b.id = p_business_id and public.has_permission(b.org_id, b.id, p_key)
  );
$$;

-- Devices
drop policy if exists "devices_access" on public.devices;
create policy "devices_access" on public.devices
  for all using (public.can_access_business(business_id))
  with check (public.can_access_business(business_id));

-- Products
drop policy if exists "products_select" on public.products;
create policy "products_select" on public.products
  for select using (public.can_access_business(business_id));

drop policy if exists "products_write" on public.products;
create policy "products_write" on public.products
  for all using (public.can_biz_permission(business_id, 'can_edit_products'))
  with check (public.can_biz_permission(business_id, 'can_edit_products'));

-- Variants
drop policy if exists "variants_select" on public.variants;
create policy "variants_select" on public.variants
  for select using (public.can_access_business(business_id));

drop policy if exists "variants_write" on public.variants;
create policy "variants_write" on public.variants
  for all using (public.can_biz_permission(business_id, 'can_edit_products'))
  with check (public.can_biz_permission(business_id, 'can_edit_products'));

-- Stock movements (append-only: select + insert; no update/delete)
drop policy if exists "stock_movements_select" on public.stock_movements;
create policy "stock_movements_select" on public.stock_movements
  for select using (public.can_access_business(business_id));

drop policy if exists "stock_movements_insert" on public.stock_movements;
create policy "stock_movements_insert" on public.stock_movements
  for insert with check (
    public.can_biz_permission(business_id, 'can_bill')
    or public.can_biz_permission(business_id, 'can_adjust_stock')
  );

-- Customers (org-scoped)
drop policy if exists "customers_select" on public.customers;
create policy "customers_select" on public.customers
  for select using (public.is_org_member(org_id));

drop policy if exists "customers_insert" on public.customers;
create policy "customers_insert" on public.customers
  for insert with check (public.has_permission(org_id, null, 'can_manage_customers'));

drop policy if exists "customers_update" on public.customers;
create policy "customers_update" on public.customers
  for update using (public.has_permission(org_id, null, 'can_manage_customers'));

-- Bills (select + insert; void only by permitted)
drop policy if exists "bills_select" on public.bills;
create policy "bills_select" on public.bills
  for select using (public.can_access_business(business_id));

drop policy if exists "bills_insert" on public.bills;
create policy "bills_insert" on public.bills
  for insert with check (public.can_biz_permission(business_id, 'can_bill'));

drop policy if exists "bills_void_update" on public.bills;
create policy "bills_void_update" on public.bills
  for update using (public.can_biz_permission(business_id, 'can_void_bill'))
  with check (public.can_biz_permission(business_id, 'can_void_bill'));

-- Bill items & payments (append-only: select + insert)
drop policy if exists "bill_items_select" on public.bill_items;
create policy "bill_items_select" on public.bill_items
  for select using (public.can_access_business(business_id));

drop policy if exists "bill_items_insert" on public.bill_items;
create policy "bill_items_insert" on public.bill_items
  for insert with check (public.can_biz_permission(business_id, 'can_bill'));

drop policy if exists "payments_select" on public.payments;
create policy "payments_select" on public.payments
  for select using (public.can_access_business(business_id));

drop policy if exists "payments_insert" on public.payments;
create policy "payments_insert" on public.payments
  for insert with check (public.can_biz_permission(business_id, 'can_bill'));

-- Coin & Credit ledgers (append-only: select + insert)
drop policy if exists "coin_ledger_select" on public.coin_ledger;
create policy "coin_ledger_select" on public.coin_ledger
  for select using (public.is_org_member(org_id));

drop policy if exists "coin_ledger_insert" on public.coin_ledger;
create policy "coin_ledger_insert" on public.coin_ledger
  for insert with check (
    public.can_biz_permission(business_id, 'can_bill')
    or public.has_permission(org_id, business_id, 'can_adjust_coins')
    or public.can_biz_permission(business_id, 'can_return')
  );

drop policy if exists "credit_ledger_select" on public.credit_ledger;
create policy "credit_ledger_select" on public.credit_ledger
  for select using (public.is_org_member(org_id));

drop policy if exists "credit_ledger_insert" on public.credit_ledger;
create policy "credit_ledger_insert" on public.credit_ledger
  for insert with check (
    public.can_biz_permission(business_id, 'can_bill')
    or public.has_permission(org_id, business_id, 'can_manage_customers')
  );

-- Returns & Return items
drop policy if exists "returns_select" on public.returns;
create policy "returns_select" on public.returns
  for select using (public.can_access_business(business_id));

drop policy if exists "returns_insert" on public.returns;
create policy "returns_insert" on public.returns
  for insert with check (public.can_biz_permission(business_id, 'can_return'));

drop policy if exists "return_items_select" on public.return_items;
create policy "return_items_select" on public.return_items
  for select using (public.can_access_business(business_id));

drop policy if exists "return_items_insert" on public.return_items;
create policy "return_items_insert" on public.return_items
  for insert with check (public.can_biz_permission(business_id, 'can_return'));

-- Audit log (append-only: select + insert)
drop policy if exists "audit_log_select" on public.audit_log;
create policy "audit_log_select" on public.audit_log
  for select using (public.is_org_member(org_id));

drop policy if exists "audit_log_insert" on public.audit_log;
create policy "audit_log_insert" on public.audit_log
  for insert with check (public.is_org_member(org_id));


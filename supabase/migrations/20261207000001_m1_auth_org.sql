-- M1: Organizations, Profiles, Businesses, Memberships, Categories, Staff PIN Auth, Recovery Codes
-- All money in integer paise. RLS mandatory on every table.

create extension if not exists pgcrypto;

-- 1. Organizations (one per owner account)
create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  coin_name text not null default 'Coins',
  earn_amount_paise integer not null default 60000 check (earn_amount_paise > 0),
  earn_coins integer not null default 10 check (earn_coins >= 0),
  coin_value_paise integer not null default 100 check (coin_value_paise > 0),
  max_redeem_coins integer not null default 50 check (max_redeem_coins >= 0),
  expiry_months integer null check (expiry_months is null or expiry_months > 0),
  is_demo boolean not null default false,
  demo_expires_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Profiles (maps auth.users to org + username + language)
create table if not exists public.profiles (
  user_id uuid primary key,
  org_id uuid not null references public.organizations(id) on delete cascade,
  display_name text not null,
  username text not null,
  language text not null default 'en' check (language in ('en', 'hi', 'bn', 'or')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, username)
);

-- 3. Businesses (multiple shops under one organization)
create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  type text not null default 'general' check (type in ('shoe', 'nursery', 'jewellery', 'cosmetics', 'general')),
  code text not null,
  address text not null default '',
  phone text not null default '',
  gstin text null,
  upi_id text null,
  receipt_footer text not null default '',
  printer_paper integer not null default 58 check (printer_paper in (58, 80)),
  allow_negative_stock boolean not null default true,
  round_off_enabled boolean not null default true,
  require_pin_for_redeem boolean not null default false,
  coin_override jsonb null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (code)
);

-- 4. Memberships (role + permissions JSON; business_id NULL means all businesses in org)
create table if not exists public.memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  org_id uuid not null references public.organizations(id) on delete cascade,
  business_id uuid null references public.businesses(id) on delete cascade,
  role text not null check (role in ('owner', 'manager', 'cashier')),
  permissions jsonb not null default '{}'::jsonb,
  max_discount_percent integer not null default 10 check (max_discount_percent >= 0 and max_discount_percent <= 100),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, org_id)
);

-- 5. Categories (business-scoped)
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, name)
);

-- 6. Staff PIN Auth (server-only via Edge Functions; no client RLS access)
create table if not exists public.staff_pin_auth (
  user_id uuid primary key,
  org_id uuid not null references public.organizations(id) on delete cascade,
  shop_code text not null,
  username text not null,
  pin_salt text not null,
  pin_hash text not null,
  failed_attempts integer not null default 0,
  locked_until timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop_code, username)
);

-- 7. Recovery Codes (server-only via Edge Functions; no client RLS access)
create table if not exists public.recovery_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  org_id uuid not null references public.organizations(id) on delete cascade,
  code_hash text not null,
  used_at timestamptz null,
  created_at timestamptz not null default now()
);

-- Indexes
create index if not exists idx_profiles_org on public.profiles(org_id);
create index if not exists idx_businesses_org on public.businesses(org_id);
create index if not exists idx_memberships_user on public.memberships(user_id);
create index if not exists idx_memberships_org on public.memberships(org_id);
create index if not exists idx_categories_business on public.categories(business_id);

-- RLS Helper Functions (security definer, stable)
create or replace function public.is_org_member(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.memberships m
    where m.user_id = auth.uid()
      and m.org_id = p_org_id
      and m.active = true
  );
$$;

create or replace function public.is_org_owner(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.memberships m
    where m.user_id = auth.uid()
      and m.org_id = p_org_id
      and m.role = 'owner'
      and m.active = true
  );
$$;

create or replace function public.has_business_access(p_org_id uuid, p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.memberships m
    where m.user_id = auth.uid()
      and m.org_id = p_org_id
      and m.active = true
      and (m.business_id is null or m.business_id = p_business_id)
  );
$$;

create or replace function public.has_permission(p_org_id uuid, p_business_id uuid, p_key text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.memberships m
    where m.user_id = auth.uid()
      and m.org_id = p_org_id
      and m.active = true
      and (m.business_id is null or p_business_id is null or m.business_id = p_business_id)
      and (
        m.role = 'owner'
        or coalesce((m.permissions ->> p_key)::boolean, false) = true
      )
  );
$$;

-- Enable RLS on all tables
alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.businesses enable row level security;
alter table public.memberships enable row level security;
alter table public.categories enable row level security;
alter table public.staff_pin_auth enable row level security;
alter table public.recovery_codes enable row level security;

-- Organizations policies
drop policy if exists "org_select_member" on public.organizations;
create policy "org_select_member" on public.organizations
  for select using (public.is_org_member(id));

drop policy if exists "org_update_owner" on public.organizations;
create policy "org_update_owner" on public.organizations
  for update using (public.is_org_owner(id)) with check (public.is_org_owner(id));

-- Profiles policies
drop policy if exists "profiles_select_org" on public.profiles;
create policy "profiles_select_org" on public.profiles
  for select using (user_id = auth.uid() or public.is_org_member(org_id));

drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self" on public.profiles
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Businesses policies
drop policy if exists "businesses_select_access" on public.businesses;
create policy "businesses_select_access" on public.businesses
  for select using (public.has_business_access(org_id, id));

drop policy if exists "businesses_insert_owner" on public.businesses;
create policy "businesses_insert_owner" on public.businesses
  for insert with check (public.is_org_owner(org_id));

drop policy if exists "businesses_update_owner_or_manager" on public.businesses;
create policy "businesses_update_owner_or_manager" on public.businesses
  for update using (
    public.is_org_owner(org_id)
    or public.has_permission(org_id, id, 'can_manage_businesses')
  );

drop policy if exists "businesses_delete_owner" on public.businesses;
create policy "businesses_delete_owner" on public.businesses
  for delete using (public.is_org_owner(org_id));

-- Memberships policies
drop policy if exists "memberships_select_self_or_owner" on public.memberships;
create policy "memberships_select_self_or_owner" on public.memberships
  for select using (user_id = auth.uid() or public.is_org_owner(org_id));

drop policy if exists "memberships_insert_owner" on public.memberships;
create policy "memberships_insert_owner" on public.memberships
  for insert with check (public.is_org_owner(org_id));

drop policy if exists "memberships_update_owner" on public.memberships;
create policy "memberships_update_owner" on public.memberships
  for update using (public.is_org_owner(org_id)) with check (public.is_org_owner(org_id));

drop policy if exists "memberships_delete_owner" on public.memberships;
create policy "memberships_delete_owner" on public.memberships
  for delete using (public.is_org_owner(org_id));

-- Categories policies
drop policy if exists "categories_select_access" on public.categories;
create policy "categories_select_access" on public.categories
  for select using (
    exists (
      select 1 from public.businesses b
      where b.id = business_id and public.has_business_access(b.org_id, b.id)
    )
  );

drop policy if exists "categories_write_permitted" on public.categories;
create policy "categories_write_permitted" on public.categories
  for all using (
    exists (
      select 1 from public.businesses b
      where b.id = business_id and public.has_permission(b.org_id, b.id, 'can_edit_products')
    )
  ) with check (
    exists (
      select 1 from public.businesses b
      where b.id = business_id and public.has_permission(b.org_id, b.id, 'can_edit_products')
    )
  );

-- staff_pin_auth and recovery_codes intentionally have NO client policies (RLS denies all non-service-role access).


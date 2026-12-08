-- Silent sync (sync_seq, sync_push, sync_pull), Access Control (subscriptions, platform_admins), and Safe Data Wipe (platform_config)

create sequence if not exists public.sync_seq_global;

create or replace function public.bump_sync_seq()
returns trigger
language plpgsql
as $$
begin
  new.sync_seq := nextval('public.sync_seq_global');
  return new;
end;
$$;

do $$
declare
  tbl text;
  tables text[] := array[
    'organizations',
    'businesses',
    'categories',
    'products',
    'variants',
    'customers',
    'bills',
    'bill_items',
    'payments',
    'stock_movements',
    'coin_ledger',
    'credit_ledger',
    'returns',
    'return_items',
    'audit_log'
  ];
begin
  foreach tbl in array tables loop
    execute format('alter table public.%I add column if not exists sync_seq bigint not null default nextval(''public.sync_seq_global'')', tbl);
    execute format('create index if not exists %I on public.%I (sync_seq)', tbl || '_sync_seq_idx', tbl);
    execute format('drop trigger if exists trg_bump_sync_seq on public.%I', tbl);
    execute format('create trigger trg_bump_sync_seq before insert or update on public.%I for each row execute function public.bump_sync_seq()', tbl);
  end loop;
end $$;

-- Platform config for safe data wipe & support contact
create table if not exists public.platform_config (
  id integer primary key default 1 check (id = 1),
  data_epoch bigint not null default 1,
  reset_local boolean not null default false,
  support_contact text not null default 'support@tillivo.in',
  updated_at timestamptz not null default now()
);

insert into public.platform_config (id, data_epoch, reset_local, support_contact)
values (1, 1, false, 'support@tillivo.in')
on conflict (id) do nothing;

alter table public.platform_config enable row level security;

drop policy if exists platform_config_read on public.platform_config;
create policy platform_config_read on public.platform_config
  for select to anon, authenticated using (true);

-- Platform admins (no client write access)
create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.platform_admins enable row level security;

drop policy if exists platform_admins_self_read on public.platform_admins;
create policy platform_admins_self_read on public.platform_admins
  for select to authenticated using (user_id = auth.uid());

-- Subscriptions
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null unique references public.organizations(id) on delete cascade,
  plan text not null check (plan in ('trial', 'one_time')),
  status text not null check (status in ('trial', 'active', 'expired', 'suspended')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  granted_by uuid references auth.users(id),
  source text not null default 'manual' check (source in ('manual', 'payment')),
  payment_ref text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.subscriptions enable row level security;

drop policy if exists subscriptions_org_read on public.subscriptions;
create policy subscriptions_org_read on public.subscriptions
  for select to authenticated
  using (
    exists (
      select 1 from public.memberships m
      where m.user_id = auth.uid()
        and m.org_id = subscriptions.org_id
        and m.active = true
    )
  );

-- Backfill 30-day trial for existing orgs without a subscription
insert into public.subscriptions (org_id, plan, status, starts_at, ends_at, source)
select o.id, 'trial', 'trial', o.created_at, o.created_at + interval '30 days', 'manual'
from public.organizations o
where not exists (select 1 from public.subscriptions s where s.org_id = o.id);

-- Helper to check if a user has active membership in a business's org
create or replace function public.sync_can_write_org(p_org_id uuid, p_created_at timestamptz)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_sub public.subscriptions%rowtype;
  v_member boolean;
begin
  select exists (
    select 1 from public.memberships m
    where m.user_id = auth.uid()
      and m.org_id = p_org_id
      and m.active = true
  ) into v_member;

  if not v_member then
    return 'forbidden';
  end if;

  select * into v_sub from public.subscriptions where org_id = p_org_id;
  if not found then
    return 'ok';
  end if;

  if v_sub.status = 'suspended' then
    -- Allow rows created before suspension, block new rows created after
    if p_created_at > v_sub.updated_at + interval '7 days' then
      return 'plan_expired';
    end if;
    return 'ok';
  end if;

  if v_sub.ends_at is not null and p_created_at > v_sub.ends_at + interval '7 days' then
    return 'plan_expired';
  end if;

  return 'ok';
end;
$$;

-- sync_push(batch jsonb): upserts up to 100 rows idempotently, isolating per-row errors
create or replace function public.sync_push(batch jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_item jsonb;
  v_tbl text;
  v_id uuid;
  v_payload jsonb;
  v_results jsonb := '[]'::jsonb;
  v_count int := 0;
  v_org_id uuid;
  v_biz_id uuid;
  v_created timestamptz;
  v_check text;
begin
  if auth.uid() is null then
    raise exception 'Unauthorized';
  end if;

  if jsonb_typeof(batch) <> 'array' then
    raise exception 'batch must be a json array';
  end if;

  if jsonb_array_length(batch) > 100 then
    raise exception 'batch exceeds 100 rows';
  end if;

  for v_item in select * from jsonb_array_elements(batch) loop
    v_count := v_count + 1;
    v_tbl := v_item->>'table';
    v_id := (v_item->>'id')::uuid;
    v_payload := v_item->'payload';
    v_created := coalesce((v_payload->>'created_at')::timestamptz, now());

    begin
      -- Resolve org_id for entitlement check
      v_org_id := nullif(v_payload->>'org_id', '')::uuid;
      if v_org_id is null and v_payload ? 'business_id' then
        v_biz_id := nullif(v_payload->>'business_id', '')::uuid;
        select org_id into v_org_id from public.businesses where id = v_biz_id;
      elsif v_org_id is null and v_tbl = 'bill_items' and v_payload ? 'bill_id' then
        select b.org_id into v_org_id
        from public.bills bl join public.businesses b on b.id = bl.business_id
        where bl.id = (v_payload->>'bill_id')::uuid;
      elsif v_org_id is null and v_tbl = 'return_items' and v_payload ? 'return_id' then
        select b.org_id into v_org_id
        from public.returns r join public.businesses b on b.id = r.business_id
        where r.id = (v_payload->>'return_id')::uuid;
      end if;

      if v_org_id is not null then
        v_check := public.sync_can_write_org(v_org_id, v_created);
        if v_check <> 'ok' then
          v_results := v_results || jsonb_build_object('id', v_id, 'table', v_tbl, 'status', 'rejected', 'reason', v_check);
          continue;
        end if;
      end if;

      if v_tbl = 'categories' then
        insert into public.categories (id, business_id, name, created_at, updated_at)
        values (v_id, (v_payload->>'business_id')::uuid, v_payload->>'name', v_created, coalesce((v_payload->>'updated_at')::timestamptz, now()))
        on conflict (id) do update set name = excluded.name, updated_at = excluded.updated_at;
      elsif v_tbl = 'products' then
        insert into public.products (id, business_id, category_id, name, brand, hsn_code, active, created_at, updated_at)
        values (
          v_id, (v_payload->>'business_id')::uuid, nullif(v_payload->>'category_id','')::uuid,
          v_payload->>'name', nullif(v_payload->>'brand',''), nullif(v_payload->>'hsn_code',''),
          coalesce((v_payload->>'active')::boolean, true), v_created, coalesce((v_payload->>'updated_at')::timestamptz, now())
        )
        on conflict (id) do update set
          category_id = excluded.category_id, name = excluded.name, brand = excluded.brand,
          hsn_code = excluded.hsn_code, active = excluded.active, updated_at = excluded.updated_at;
      elsif v_tbl = 'variants' then
        insert into public.variants (id, product_id, business_id, sku, barcode, attributes, mrp_paise, price_paise, min_price_paise, cost_paise, reorder_level, active, created_at, updated_at)
        values (
          v_id, (v_payload->>'product_id')::uuid, (v_payload->>'business_id')::uuid,
          v_payload->>'sku', v_payload->>'barcode', coalesce(v_payload->'attributes', '{}'::jsonb),
          (v_payload->>'mrp_paise')::integer, (v_payload->>'price_paise')::integer,
          (v_payload->>'min_price_paise')::integer, (v_payload->>'cost_paise')::integer,
          coalesce((v_payload->>'reorder_level')::integer, 0), coalesce((v_payload->>'active')::boolean, true),
          v_created, coalesce((v_payload->>'updated_at')::timestamptz, now())
        )
        on conflict (id) do update set
          sku = excluded.sku, barcode = excluded.barcode, attributes = excluded.attributes,
          mrp_paise = excluded.mrp_paise, price_paise = excluded.price_paise,
          min_price_paise = excluded.min_price_paise, cost_paise = excluded.cost_paise,
          reorder_level = excluded.reorder_level, active = excluded.active, updated_at = excluded.updated_at;
      elsif v_tbl = 'customers' then
        insert into public.customers (id, org_id, name, phone, whatsapp_ok, notes, created_at, updated_at)
        values (
          v_id, (v_payload->>'org_id')::uuid, v_payload->>'name', v_payload->>'phone',
          coalesce((v_payload->>'whatsapp_ok')::boolean, false), nullif(v_payload->>'notes',''),
          v_created, coalesce((v_payload->>'updated_at')::timestamptz, now())
        )
        on conflict (id) do update set
          name = excluded.name, phone = excluded.phone, whatsapp_ok = excluded.whatsapp_ok,
          notes = excluded.notes, updated_at = excluded.updated_at;
      elsif v_tbl = 'bills' then
        insert into public.bills (id, business_id, customer_id, cashier_id, approver_id, bill_no, public_token, status, subtotal_paise, item_discount_paise, bill_discount_paise, coin_redeemed, coin_discount_paise, round_off_paise, total_paise, notes, created_at)
        values (
          v_id, (v_payload->>'business_id')::uuid, nullif(v_payload->>'customer_id','')::uuid,
          (v_payload->>'cashier_id')::uuid, nullif(v_payload->>'approver_id','')::uuid,
          v_payload->>'bill_no', v_payload->>'public_token', coalesce(v_payload->>'status','completed'),
          (v_payload->>'subtotal_paise')::integer, (v_payload->>'item_discount_paise')::integer,
          (v_payload->>'bill_discount_paise')::integer, coalesce((v_payload->>'coin_redeemed')::integer, 0),
          coalesce((v_payload->>'coin_discount_paise')::integer, 0), coalesce((v_payload->>'round_off_paise')::integer, 0),
          (v_payload->>'total_paise')::integer, nullif(v_payload->>'notes',''), v_created
        )
        on conflict (id) do nothing;
      elsif v_tbl = 'bill_items' then
        insert into public.bill_items (id, bill_id, variant_id, name_snapshot, attributes_snapshot, qty, mrp_paise, unit_price_paise, discount_paise, line_total_paise)
        values (
          v_id, (v_payload->>'bill_id')::uuid, (v_payload->>'variant_id')::uuid,
          v_payload->>'name_snapshot', coalesce(v_payload->'attributes_snapshot', '{}'::jsonb),
          (v_payload->>'qty')::integer, (v_payload->>'mrp_paise')::integer,
          (v_payload->>'unit_price_paise')::integer, (v_payload->>'discount_paise')::integer,
          (v_payload->>'line_total_paise')::integer
        )
        on conflict (id) do nothing;
      elsif v_tbl = 'payments' then
        insert into public.payments (id, bill_id, customer_id, business_id, method, amount_paise, reference, created_at)
        values (
          v_id, nullif(v_payload->>'bill_id','')::uuid, nullif(v_payload->>'customer_id','')::uuid,
          (v_payload->>'business_id')::uuid, v_payload->>'method', (v_payload->>'amount_paise')::integer,
          nullif(v_payload->>'reference',''), v_created
        )
        on conflict (id) do nothing;
      elsif v_tbl = 'stock_movements' then
        insert into public.stock_movements (id, business_id, variant_id, kind, qty_delta, ref_type, ref_id, note, created_by, created_at)
        values (
          v_id, (v_payload->>'business_id')::uuid, (v_payload->>'variant_id')::uuid,
          v_payload->>'kind', (v_payload->>'qty_delta')::integer,
          v_payload->>'ref_type', nullif(v_payload->>'ref_id','')::uuid,
          nullif(v_payload->>'note',''), (v_payload->>'created_by')::uuid, v_created
        )
        on conflict (id) do nothing;
      elsif v_tbl = 'coin_ledger' then
        insert into public.coin_ledger (id, org_id, business_id, customer_id, bill_id, kind, coins, note, created_by, created_at)
        values (
          v_id, (v_payload->>'org_id')::uuid, (v_payload->>'business_id')::uuid,
          (v_payload->>'customer_id')::uuid, nullif(v_payload->>'bill_id','')::uuid,
          v_payload->>'kind', (v_payload->>'coins')::integer, nullif(v_payload->>'note',''),
          (v_payload->>'created_by')::uuid, v_created
        )
        on conflict (id) do nothing;
      elsif v_tbl = 'credit_ledger' then
        insert into public.credit_ledger (id, org_id, business_id, customer_id, bill_id, payment_id, kind, amount_paise, note, created_by, created_at)
        values (
          v_id, (v_payload->>'org_id')::uuid, (v_payload->>'business_id')::uuid,
          (v_payload->>'customer_id')::uuid, nullif(v_payload->>'bill_id','')::uuid,
          nullif(v_payload->>'payment_id','')::uuid, v_payload->>'kind',
          (v_payload->>'amount_paise')::integer, nullif(v_payload->>'note',''),
          (v_payload->>'created_by')::uuid, v_created
        )
        on conflict (id) do nothing;
      else
        v_results := v_results || jsonb_build_object('id', v_id, 'table', v_tbl, 'status', 'rejected', 'reason', 'unsupported_table');
        continue;
      end if;

      v_results := v_results || jsonb_build_object('id', v_id, 'table', v_tbl, 'status', 'ok');
    exception when others then
      v_results := v_results || jsonb_build_object('id', v_id, 'table', v_tbl, 'status', 'rejected', 'reason', sqlerrm);
    end;
  end loop;

  return v_results;
end;
$$;

-- sync_pull(cursors jsonb, page_limit int): keyset pull by sync_seq > cursor
create or replace function public.sync_pull(cursors jsonb default '{}'::jsonb, page_limit integer default 200)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  v_limit integer := least(greatest(coalesce(page_limit, 200), 1), 500);
  v_cfg public.platform_config%rowtype;
  v_cat_seq bigint := coalesce((cursors->>'categories')::bigint, 0);
  v_prod_seq bigint := coalesce((cursors->>'products')::bigint, 0);
  v_var_seq bigint := coalesce((cursors->>'variants')::bigint, 0);
  v_cust_seq bigint := coalesce((cursors->>'customers')::bigint, 0);
  v_bill_seq bigint := coalesce((cursors->>'bills')::bigint, 0);
  v_cats jsonb;
  v_prods jsonb;
  v_vars jsonb;
  v_custs jsonb;
  v_bills jsonb;
begin
  if auth.uid() is null then
    raise exception 'Unauthorized';
  end if;

  select * into v_cfg from public.platform_config where id = 1;

  select coalesce(jsonb_agg(t), '[]'::jsonb) into v_cats
  from (select * from public.categories where sync_seq > v_cat_seq order by sync_seq asc limit v_limit) t;

  select coalesce(jsonb_agg(t), '[]'::jsonb) into v_prods
  from (select * from public.products where sync_seq > v_prod_seq order by sync_seq asc limit v_limit) t;

  select coalesce(jsonb_agg(t), '[]'::jsonb) into v_vars
  from (select * from public.variants where sync_seq > v_var_seq order by sync_seq asc limit v_limit) t;

  select coalesce(jsonb_agg(t), '[]'::jsonb) into v_custs
  from (select * from public.customers where sync_seq > v_cust_seq order by sync_seq asc limit v_limit) t;

  select coalesce(jsonb_agg(t), '[]'::jsonb) into v_bills
  from (select * from public.bills where sync_seq > v_bill_seq order by sync_seq asc limit v_limit) t;

  return jsonb_build_object(
    'data_epoch', coalesce(v_cfg.data_epoch, 1),
    'reset_local', coalesce(v_cfg.reset_local, false),
    'support_contact', coalesce(v_cfg.support_contact, 'support@tillivo.in'),
    'changes', jsonb_build_object(
      'categories', v_cats,
      'products', v_prods,
      'variants', v_vars,
      'customers', v_custs,
      'bills', v_bills
    )
  );
end;
$$;

grant select on public.platform_config to anon, authenticated;
grant select on public.platform_admins to authenticated;
grant select on public.subscriptions to authenticated;
grant all privileges on public.platform_config, public.platform_admins, public.subscriptions to service_role;
grant usage, select on sequence public.sync_seq_global to authenticated, service_role;
grant execute on function public.sync_push(jsonb) to authenticated;
grant execute on function public.sync_pull(jsonb, integer) to authenticated;


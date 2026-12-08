-- Centralized RLS helpers, parent-child tenant verification triggers,
-- schema_version handshake, unknown-key drift counters, and full 15-table sync_push / sync_pull.

-- 1. Schema version table for client/server handshake
create table if not exists public.schema_version (
  id integer primary key default 1 check (id = 1),
  current_version integer not null default 1,
  min_supported_client_version integer not null default 1,
  updated_at timestamptz not null default now()
);

insert into public.schema_version (id, current_version, min_supported_client_version)
values (1, 1, 1)
on conflict (id) do update
  set current_version = greatest(public.schema_version.current_version, 1),
      updated_at = now();

alter table public.schema_version enable row level security;
drop policy if exists schema_version_read on public.schema_version;
create policy schema_version_read on public.schema_version
  for select to authenticated, anon
  using (true);

grant select on public.schema_version to authenticated, anon;

-- 2. Unknown-key drift counter (aggregates key names only, zero PII)
create table if not exists public.sync_drift_counters (
  table_name text not null,
  key_name text not null,
  hit_count bigint not null default 0,
  last_seen_at timestamptz not null default now(),
  primary key (table_name, key_name)
);

alter table public.sync_drift_counters enable row level security;
-- Only platform admins or service_role read drift counters; sync_record_drift writes via SECURITY DEFINER
drop policy if exists sync_drift_admin_read on public.sync_drift_counters;
create policy sync_drift_admin_read on public.sync_drift_counters
  for select to authenticated
  using (exists (select 1 from public.platform_admins pa where pa.user_id = auth.uid()));

create or replace function public.sync_record_drift(p_table text, p_keys text[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_k text;
begin
  if p_keys is null or array_length(p_keys, 1) is null then
    return;
  end if;
  foreach v_k in array p_keys loop
    insert into public.sync_drift_counters (table_name, key_name, hit_count, last_seen_at)
    values (p_table, v_k, 1, now())
    on conflict (table_name, key_name) do update
      set hit_count = public.sync_drift_counters.hit_count + 1,
          last_seen_at = now();
  end loop;
end;
$$;

-- 3. Indexed membership lookup & centralized SECURITY DEFINER RLS helpers
create index if not exists idx_memberships_user_org_active
  on public.memberships (user_id, org_id, active, business_id);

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

create or replace function public.has_business_access(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.businesses b
    join public.memberships m on m.org_id = b.org_id
    where b.id = p_business_id
      and m.user_id = auth.uid()
      and m.active = true
      and (m.business_id is null or m.business_id = b.id)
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

create or replace function public.has_permission(p_business_id uuid, p_key text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.businesses b
    join public.memberships m on m.org_id = b.org_id
    where b.id = p_business_id
      and m.user_id = auth.uid()
      and m.active = true
      and (m.business_id is null or m.business_id = b.id)
      and (
        m.role = 'owner'
        or coalesce((m.permissions ->> p_key)::boolean, false) = true
      )
  );
$$;

-- Keep legacy aliases delegating to the unified helpers
create or replace function public.can_access_business(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_business_access(p_business_id);
$$;

create or replace function public.can_biz_permission(p_business_id uuid, p_key text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_permission(p_business_id, p_key);
$$;

-- 4. Rewrite RLS policies on all 15 synced tables using centralized helpers only
-- (explicit SELECT / INSERT / UPDATE / DELETE; no DELETE on append-only ledgers)

-- businesses
drop policy if exists businesses_select_access on public.businesses;
drop policy if exists businesses_insert_owner on public.businesses;
drop policy if exists businesses_update_owner_or_manager on public.businesses;
drop policy if exists businesses_delete_owner on public.businesses;
create policy businesses_select_access on public.businesses
  for select to authenticated using (public.has_business_access(org_id, id));
create policy businesses_insert_owner on public.businesses
  for insert to authenticated with check (public.is_org_owner(org_id));
create policy businesses_update_owner_or_manager on public.businesses
  for update to authenticated
  using (public.is_org_owner(org_id) or public.has_permission(org_id, id, 'can_manage_businesses'))
  with check (public.is_org_owner(org_id) or public.has_permission(org_id, id, 'can_manage_businesses'));
create policy businesses_delete_owner on public.businesses
  for delete to authenticated using (public.is_org_owner(org_id));

-- categories (no cross-table RLS join; uses SECURITY DEFINER helper on business_id)
drop policy if exists categories_select_access on public.categories;
drop policy if exists categories_write_permitted on public.categories;
drop policy if exists categories_insert on public.categories;
drop policy if exists categories_update on public.categories;
drop policy if exists categories_delete on public.categories;
create policy categories_select on public.categories
  for select to authenticated using (public.has_business_access(business_id));
create policy categories_insert on public.categories
  for insert to authenticated with check (public.has_permission(business_id, 'can_edit_products'));
create policy categories_update on public.categories
  for update to authenticated
  using (public.has_permission(business_id, 'can_edit_products'))
  with check (public.has_permission(business_id, 'can_edit_products'));
create policy categories_delete on public.categories
  for delete to authenticated using (public.has_permission(business_id, 'can_edit_products'));

-- devices
drop policy if exists devices_access on public.devices;
drop policy if exists devices_select on public.devices;
drop policy if exists devices_insert on public.devices;
drop policy if exists devices_update on public.devices;
create policy devices_select on public.devices
  for select to authenticated using (public.has_business_access(business_id));
create policy devices_insert on public.devices
  for insert to authenticated with check (public.has_business_access(business_id));
create policy devices_update on public.devices
  for update to authenticated
  using (public.has_business_access(business_id))
  with check (public.has_business_access(business_id));

-- products
drop policy if exists products_select on public.products;
drop policy if exists products_write on public.products;
drop policy if exists products_insert on public.products;
drop policy if exists products_update on public.products;
drop policy if exists products_delete on public.products;
create policy products_select on public.products
  for select to authenticated using (public.has_business_access(business_id));
create policy products_insert on public.products
  for insert to authenticated with check (public.has_permission(business_id, 'can_edit_products'));
create policy products_update on public.products
  for update to authenticated
  using (public.has_permission(business_id, 'can_edit_products'))
  with check (public.has_permission(business_id, 'can_edit_products'));
create policy products_delete on public.products
  for delete to authenticated using (public.has_permission(business_id, 'can_edit_products'));

-- variants
drop policy if exists variants_select on public.variants;
drop policy if exists variants_write on public.variants;
drop policy if exists variants_insert on public.variants;
drop policy if exists variants_update on public.variants;
drop policy if exists variants_delete on public.variants;
create policy variants_select on public.variants
  for select to authenticated using (public.has_business_access(business_id));
create policy variants_insert on public.variants
  for insert to authenticated with check (public.has_permission(business_id, 'can_edit_products'));
create policy variants_update on public.variants
  for update to authenticated
  using (public.has_permission(business_id, 'can_edit_products'))
  with check (public.has_permission(business_id, 'can_edit_products'));
create policy variants_delete on public.variants
  for delete to authenticated using (public.has_permission(business_id, 'can_edit_products'));

-- customers
drop policy if exists customers_select on public.customers;
drop policy if exists customers_insert on public.customers;
drop policy if exists customers_update on public.customers;
create policy customers_select on public.customers
  for select to authenticated using (public.is_org_member(org_id));
create policy customers_insert on public.customers
  for insert to authenticated with check (public.has_permission(org_id, null::uuid, 'can_manage_customers'));
create policy customers_update on public.customers
  for update to authenticated
  using (public.has_permission(org_id, null::uuid, 'can_manage_customers'))
  with check (public.has_permission(org_id, null::uuid, 'can_manage_customers'));

-- bills (append-only; only void update allowed)
drop policy if exists bills_select on public.bills;
drop policy if exists bills_insert on public.bills;
drop policy if exists bills_void_update on public.bills;
create policy bills_select on public.bills
  for select to authenticated using (public.has_business_access(business_id));
create policy bills_insert on public.bills
  for insert to authenticated with check (public.has_permission(business_id, 'can_bill'));
create policy bills_void_update on public.bills
  for update to authenticated
  using (public.has_permission(business_id, 'can_void_bill'))
  with check (public.has_permission(business_id, 'can_void_bill'));

-- bill_items (append-only)
drop policy if exists bill_items_select on public.bill_items;
drop policy if exists bill_items_insert on public.bill_items;
create policy bill_items_select on public.bill_items
  for select to authenticated using (public.has_business_access(business_id));
create policy bill_items_insert on public.bill_items
  for insert to authenticated with check (public.has_permission(business_id, 'can_bill'));

-- payments (append-only)
drop policy if exists payments_select on public.payments;
drop policy if exists payments_insert on public.payments;
create policy payments_select on public.payments
  for select to authenticated using (public.has_business_access(business_id));
create policy payments_insert on public.payments
  for insert to authenticated with check (public.has_permission(business_id, 'can_bill'));

-- stock_movements (append-only)
drop policy if exists stock_movements_select on public.stock_movements;
drop policy if exists stock_movements_insert on public.stock_movements;
create policy stock_movements_select on public.stock_movements
  for select to authenticated using (public.has_business_access(business_id));
create policy stock_movements_insert on public.stock_movements
  for insert to authenticated
  with check (
    public.has_permission(business_id, 'can_bill')
    or public.has_permission(business_id, 'can_adjust_stock')
    or public.has_permission(business_id, 'can_edit_products')
    or public.has_permission(business_id, 'can_return')
  );

-- coin_ledger (append-only)
drop policy if exists coin_ledger_select on public.coin_ledger;
drop policy if exists coin_ledger_insert on public.coin_ledger;
create policy coin_ledger_select on public.coin_ledger
  for select to authenticated using (public.is_org_member(org_id));
create policy coin_ledger_insert on public.coin_ledger
  for insert to authenticated
  with check (
    public.has_permission(org_id, business_id, 'can_bill')
    or public.has_permission(org_id, business_id, 'can_adjust_coins')
    or public.has_permission(org_id, business_id, 'can_return')
  );

-- credit_ledger (append-only)
drop policy if exists credit_ledger_select on public.credit_ledger;
drop policy if exists credit_ledger_insert on public.credit_ledger;
create policy credit_ledger_select on public.credit_ledger
  for select to authenticated using (public.is_org_member(org_id));
create policy credit_ledger_insert on public.credit_ledger
  for insert to authenticated
  with check (
    public.has_permission(org_id, business_id, 'can_bill')
    or public.has_permission(org_id, business_id, 'can_manage_customers')
    or public.has_permission(org_id, business_id, 'can_return')
  );

-- returns (append-only)
drop policy if exists returns_select on public.returns;
drop policy if exists returns_insert on public.returns;
create policy returns_select on public.returns
  for select to authenticated using (public.has_business_access(business_id));
create policy returns_insert on public.returns
  for insert to authenticated with check (public.has_permission(business_id, 'can_return'));

-- return_items (append-only)
drop policy if exists return_items_select on public.return_items;
drop policy if exists return_items_insert on public.return_items;
create policy return_items_select on public.return_items
  for select to authenticated using (public.has_business_access(business_id));
create policy return_items_insert on public.return_items
  for insert to authenticated with check (public.has_permission(business_id, 'can_return'));

-- audit_log (append-only)
drop policy if exists audit_log_select on public.audit_log;
drop policy if exists audit_log_insert on public.audit_log;
create policy audit_log_select on public.audit_log
  for select to authenticated using (public.is_org_member(org_id));
create policy audit_log_insert on public.audit_log
  for insert to authenticated with check (public.is_org_member(org_id));

-- 5. Server-side defaulting & parent-tenant verification trigger
create or replace function public.sync_verify_parent_tenant()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_parent_biz uuid;
  v_parent_org uuid;
begin
  if tg_table_name = 'variants' then
    select p.business_id into v_parent_biz from public.products p where p.id = new.product_id;
    if v_parent_biz is not null and v_parent_biz <> new.business_id then
      raise exception 'TENANT_MISMATCH: variant.business_id does not match parent product';
    end if;
  elsif tg_table_name = 'bill_items' then
    select b.business_id into v_parent_biz from public.bills b where b.id = new.bill_id;
    if v_parent_biz is not null and v_parent_biz <> new.business_id then
      raise exception 'TENANT_MISMATCH: bill_item.business_id does not match parent bill';
    end if;
  elsif tg_table_name = 'payments' then
    select b.business_id into v_parent_biz from public.bills b where b.id = new.bill_id;
    if v_parent_biz is not null and v_parent_biz <> new.business_id then
      raise exception 'TENANT_MISMATCH: payment.business_id does not match parent bill';
    end if;
  elsif tg_table_name = 'stock_movements' then
    if new.created_by is null and auth.uid() is not null then
      new.created_by := auth.uid();
    end if;
    select v.business_id into v_parent_biz from public.variants v where v.id = new.variant_id;
    if v_parent_biz is not null and v_parent_biz <> new.business_id then
      raise exception 'TENANT_MISMATCH: stock_movement.business_id does not match parent variant';
    end if;
  elsif tg_table_name = 'bills' then
    if new.created_by is null and auth.uid() is not null then
      new.created_by := auth.uid();
    end if;
  elsif tg_table_name = 'returns' then
    if new.created_by is null and auth.uid() is not null then
      new.created_by := auth.uid();
    end if;
    select b.business_id into v_parent_biz from public.bills b where b.id = new.original_bill_id;
    if v_parent_biz is not null and v_parent_biz <> new.business_id then
      raise exception 'TENANT_MISMATCH: return.business_id does not match original bill';
    end if;
  elsif tg_table_name = 'return_items' then
    select r.business_id into v_parent_biz from public.returns r where r.id = new.return_id;
    if v_parent_biz is not null and v_parent_biz <> new.business_id then
      raise exception 'TENANT_MISMATCH: return_item.business_id does not match parent return';
    end if;
  elsif tg_table_name in ('coin_ledger', 'credit_ledger') then
    if new.created_by is null and auth.uid() is not null then
      new.created_by := auth.uid();
    end if;
    select b.org_id into v_parent_org from public.businesses b where b.id = new.business_id;
    if v_parent_org is not null and v_parent_org <> new.org_id then
      raise exception 'TENANT_MISMATCH: ledger.org_id does not match business.org_id';
    end if;
  elsif tg_table_name = 'audit_log' then
    if new.actor is null and auth.uid() is not null then
      new.actor := auth.uid();
    end if;
  end if;
  return new;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['variants','bills','bill_items','payments','stock_movements','coin_ledger','credit_ledger','returns','return_items','audit_log'] loop
    execute format('drop trigger if exists trg_sync_verify_tenant on public.%I;', t);
    execute format('create trigger trg_sync_verify_tenant before insert on public.%I for each row execute function public.sync_verify_parent_tenant();', t);
  end loop;
end $$;

-- 6. Tolerant sync_push(batch jsonb, client_schema_version integer default 1)
-- Uses jsonb_populate_record + explicit column lists, drops unknown keys while logging key names (no PII).
drop function if exists public.sync_push(jsonb);
create or replace function public.sync_push(
  batch jsonb,
  client_schema_version integer default 1
)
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
  v_org_id uuid;
  v_biz_id uuid;
  v_created timestamptz;
  v_check text;
  v_sv public.schema_version%rowtype;
  v_unknown_keys text[];
  v_allowed_keys text[];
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

  select * into v_sv from public.schema_version where id = 1;
  if coalesce(client_schema_version, 1) < coalesce(v_sv.min_supported_client_version, 1) then
    return jsonb_build_object(
      'schema_version', coalesce(v_sv.current_version, 1),
      'min_supported_version', coalesce(v_sv.min_supported_client_version, 1),
      'client_upgrade_required', true,
      'results', '[]'::jsonb
    );
  end if;

  for v_item in select * from jsonb_array_elements(batch) loop
    v_tbl := v_item->>'table';
    v_id := (v_item->>'id')::uuid;
    v_payload := coalesce(v_item->'payload', '{}'::jsonb) || jsonb_build_object('id', v_id);
    v_created := coalesce((v_payload->>'created_at')::timestamptz, now());

    begin
      -- Resolve allowed columns from information_schema (excluding sync_seq) to track unknown drift keys
      select array_agg(c.column_name::text) into v_allowed_keys
      from information_schema.columns c
      where c.table_schema = 'public' and c.table_name = v_tbl and c.column_name <> 'sync_seq';

      if v_allowed_keys is null then
        v_results := v_results || jsonb_build_object(
          'id', v_id, 'table', v_tbl, 'status', 'rejected',
          'sqlstate', '42P01', 'reason', 'unsupported_table'
        );
        continue;
      end if;

      select array_agg(k) into v_unknown_keys
      from jsonb_object_keys(v_payload) as k
      where not (k = any(v_allowed_keys));

      if v_unknown_keys is not null and array_length(v_unknown_keys, 1) > 0 then
        perform public.sync_record_drift(v_tbl, v_unknown_keys);
      end if;

      -- Resolve org_id for subscription entitlement check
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
          v_results := v_results || jsonb_build_object(
            'id', v_id, 'table', v_tbl, 'status', 'rejected',
            'sqlstate', '42501', 'reason', v_check
          );
          continue;
        end if;
      end if;

      if v_tbl = 'businesses' then
        insert into public.businesses (id, org_id, name, type, code, address, phone, gstin, upi_id, receipt_footer, printer_paper, allow_negative_stock, round_off_enabled, require_pin_for_redeem, redeem_verification, verify_customer_phone, coin_override, created_at, updated_at)
        select r.id, r.org_id, r.name, r.type, r.code, coalesce(r.address,''), coalesce(r.phone,''), r.gstin, r.upi_id, coalesce(r.receipt_footer,''), coalesce(r.printer_paper,58), coalesce(r.allow_negative_stock,true), coalesce(r.round_off_enabled,true), coalesce(r.require_pin_for_redeem,false), coalesce(r.redeem_verification,'off'), coalesce(r.verify_customer_phone,false), r.coin_override, coalesce(r.created_at, v_created), coalesce(r.updated_at, now())
        from jsonb_populate_record(null::public.businesses, v_payload) as r
        on conflict (id) do update set
          name = excluded.name, type = excluded.type, address = excluded.address, phone = excluded.phone,
          gstin = excluded.gstin, upi_id = excluded.upi_id, receipt_footer = excluded.receipt_footer,
          printer_paper = excluded.printer_paper, allow_negative_stock = excluded.allow_negative_stock,
          round_off_enabled = excluded.round_off_enabled, require_pin_for_redeem = excluded.require_pin_for_redeem,
          redeem_verification = excluded.redeem_verification, verify_customer_phone = excluded.verify_customer_phone,
          coin_override = excluded.coin_override, updated_at = excluded.updated_at;

      elsif v_tbl = 'categories' then
        insert into public.categories (id, business_id, name, created_at, updated_at)
        select r.id, r.business_id, r.name, coalesce(r.created_at, v_created), coalesce(r.updated_at, now())
        from jsonb_populate_record(null::public.categories, v_payload) as r
        on conflict (id) do update set name = excluded.name, updated_at = excluded.updated_at;

      elsif v_tbl = 'devices' then
        insert into public.devices (id, business_id, name, code, last_sequence, created_at, updated_at)
        select r.id, r.business_id, r.name, r.code, coalesce(r.last_sequence, 0), coalesce(r.created_at, v_created), coalesce(r.updated_at, now())
        from jsonb_populate_record(null::public.devices, v_payload) as r
        on conflict (id) do update set
          name = excluded.name, last_sequence = greatest(public.devices.last_sequence, excluded.last_sequence), updated_at = excluded.updated_at;

      elsif v_tbl = 'products' then
        insert into public.products (id, business_id, category_id, name, brand, image_path, quick_sell, active, created_at, updated_at)
        select r.id, r.business_id, r.category_id, r.name, coalesce(r.brand,''), r.image_path, coalesce(r.quick_sell,false), coalesce(r.active,true), coalesce(r.created_at, v_created), coalesce(r.updated_at, now())
        from jsonb_populate_record(null::public.products, v_payload) as r
        on conflict (id) do update set
          category_id = excluded.category_id, name = excluded.name, brand = excluded.brand,
          image_path = excluded.image_path, quick_sell = excluded.quick_sell,
          active = excluded.active, updated_at = excluded.updated_at;

      elsif v_tbl = 'variants' then
        insert into public.variants (id, product_id, business_id, sku, barcode, attributes, mrp_paise, price_paise, min_price_paise, cost_paise, reorder_level, active, created_at, updated_at)
        select r.id, r.product_id, r.business_id, coalesce(nullif(r.sku,''), nullif(r.barcode,''), r.id::text), r.barcode, coalesce(r.attributes, '{}'::jsonb), r.mrp_paise, r.price_paise, coalesce(r.min_price_paise,0), coalesce(r.cost_paise,0), coalesce(r.reorder_level,5), coalesce(r.active,true), coalesce(r.created_at, v_created), coalesce(r.updated_at, now())
        from jsonb_populate_record(null::public.variants, v_payload) as r
        on conflict (id) do update set
          sku = excluded.sku, barcode = excluded.barcode, attributes = excluded.attributes,
          mrp_paise = excluded.mrp_paise, price_paise = excluded.price_paise,
          min_price_paise = excluded.min_price_paise, cost_paise = excluded.cost_paise,
          reorder_level = excluded.reorder_level, active = excluded.active, updated_at = excluded.updated_at;

      elsif v_tbl = 'customers' then
        insert into public.customers (id, org_id, phone, name, whatsapp_ok, consent_at, verified_at, notes, anonymized_at, created_at, updated_at)
        select r.id, r.org_id, r.phone, r.name, coalesce(r.whatsapp_ok,false), r.consent_at, r.verified_at, coalesce(r.notes,''), r.anonymized_at, coalesce(r.created_at, v_created), coalesce(r.updated_at, now())
        from jsonb_populate_record(null::public.customers, v_payload) as r
        on conflict (id) do update set
          phone = excluded.phone, name = excluded.name, whatsapp_ok = excluded.whatsapp_ok,
          consent_at = excluded.consent_at, verified_at = excluded.verified_at,
          notes = excluded.notes, anonymized_at = excluded.anonymized_at, updated_at = excluded.updated_at;

      elsif v_tbl = 'bills' then
        insert into public.bills (id, business_id, bill_no, device_id, customer_id, subtotal_paise, item_discount_paise, bill_discount_paise, coin_redeemed, coin_discount_paise, round_off_paise, total_paise, status, approved_by, public_token, created_by, created_at, updated_at)
        select r.id, r.business_id, r.bill_no, r.device_id, r.customer_id, r.subtotal_paise, coalesce(r.item_discount_paise,0), coalesce(r.bill_discount_paise,0), coalesce(r.coin_redeemed,0), coalesce(r.coin_discount_paise,0), coalesce(r.round_off_paise,0), r.total_paise, coalesce(r.status,'completed'), r.approved_by, r.public_token, coalesce(r.created_by, auth.uid()), coalesce(r.created_at, v_created), coalesce(r.updated_at, now())
        from jsonb_populate_record(null::public.bills, v_payload) as r
        on conflict (id) do nothing;

      elsif v_tbl = 'bill_items' then
        insert into public.bill_items (id, bill_id, business_id, variant_id, name_snapshot, barcode_snapshot, attributes_snapshot, qty, mrp_paise, unit_price_paise, discount_paise, line_total_paise, cost_snapshot_paise, created_at, updated_at)
        select r.id, r.bill_id, r.business_id, r.variant_id, r.name_snapshot, coalesce(r.barcode_snapshot,''), coalesce(r.attributes_snapshot,'{}'::jsonb), r.qty, r.mrp_paise, r.unit_price_paise, coalesce(r.discount_paise,0), r.line_total_paise, coalesce(r.cost_snapshot_paise,0), coalesce(r.created_at, v_created), coalesce(r.updated_at, now())
        from jsonb_populate_record(null::public.bill_items, v_payload) as r
        on conflict (id) do nothing;

      elsif v_tbl = 'payments' then
        insert into public.payments (id, bill_id, business_id, method, amount_paise, reference, created_at, updated_at)
        select r.id, r.bill_id, r.business_id, r.method, r.amount_paise, coalesce(r.reference,''), coalesce(r.created_at, v_created), coalesce(r.updated_at, now())
        from jsonb_populate_record(null::public.payments, v_payload) as r
        on conflict (id) do nothing;

      elsif v_tbl = 'stock_movements' then
        insert into public.stock_movements (id, business_id, variant_id, qty_delta, reason, ref_id, note, created_by, device_id, created_at, updated_at)
        select r.id, r.business_id, r.variant_id, r.qty_delta, r.reason, r.ref_id, coalesce(r.note,''), coalesce(r.created_by, auth.uid()), r.device_id, coalesce(r.created_at, v_created), coalesce(r.updated_at, now())
        from jsonb_populate_record(null::public.stock_movements, v_payload) as r
        on conflict (id) do nothing;

      elsif v_tbl = 'coin_ledger' then
        insert into public.coin_ledger (id, org_id, customer_id, business_id, bill_id, type, coins, note, created_by, created_at, updated_at)
        select r.id, r.org_id, r.customer_id, r.business_id, r.bill_id, r.type, r.coins, coalesce(r.note,''), coalesce(r.created_by, auth.uid()), coalesce(r.created_at, v_created), coalesce(r.updated_at, now())
        from jsonb_populate_record(null::public.coin_ledger, v_payload) as r
        on conflict (id) do nothing;

      elsif v_tbl = 'credit_ledger' then
        insert into public.credit_ledger (id, org_id, customer_id, business_id, type, amount_paise, bill_id, note, created_by, created_at, updated_at)
        select r.id, r.org_id, r.customer_id, r.business_id, r.type, r.amount_paise, r.bill_id, coalesce(r.note,''), coalesce(r.created_by, auth.uid()), coalesce(r.created_at, v_created), coalesce(r.updated_at, now())
        from jsonb_populate_record(null::public.credit_ledger, v_payload) as r
        on conflict (id) do nothing;

      elsif v_tbl = 'returns' then
        insert into public.returns (id, business_id, original_bill_id, refund_method, refund_paise, reason, approved_by, created_by, created_at, updated_at)
        select r.id, r.business_id, r.original_bill_id, r.refund_method, r.refund_paise, coalesce(r.reason,''), r.approved_by, coalesce(r.created_by, auth.uid()), coalesce(r.created_at, v_created), coalesce(r.updated_at, now())
        from jsonb_populate_record(null::public.returns, v_payload) as r
        on conflict (id) do nothing;

      elsif v_tbl = 'return_items' then
        insert into public.return_items (id, return_id, business_id, bill_item_id, variant_id, qty, refund_paise, restock, damaged, created_at, updated_at)
        select r.id, r.return_id, r.business_id, r.bill_item_id, r.variant_id, r.qty, r.refund_paise, coalesce(r.restock,true), coalesce(r.damaged,false), coalesce(r.created_at, v_created), coalesce(r.updated_at, now())
        from jsonb_populate_record(null::public.return_items, v_payload) as r
        on conflict (id) do nothing;

      elsif v_tbl = 'audit_log' then
        insert into public.audit_log (id, org_id, business_id, actor, action, entity, entity_id, meta, created_at, updated_at)
        select r.id, r.org_id, r.business_id, coalesce(r.actor, auth.uid()), r.action, r.entity, r.entity_id, coalesce(r.meta,'{}'::jsonb), coalesce(r.created_at, v_created), coalesce(r.updated_at, now())
        from jsonb_populate_record(null::public.audit_log, v_payload) as r
        on conflict (id) do nothing;
      end if;

      v_results := v_results || jsonb_build_object('id', v_id, 'table', v_tbl, 'status', 'ok');
    exception when others then
      v_results := v_results || jsonb_build_object(
        'id', v_id, 'table', v_tbl, 'status', 'rejected',
        'sqlstate', sqlstate, 'reason', sqlerrm
      );
    end;
  end loop;

  return jsonb_build_object(
    'schema_version', coalesce(v_sv.current_version, 1),
    'min_supported_version', coalesce(v_sv.min_supported_client_version, 1),
    'results', v_results
  );
end;
$$;

-- 7. Complete keyset sync_pull across all 15 synced tables + schema_version handshake
drop function if exists public.sync_pull(jsonb, integer);
create or replace function public.sync_pull(
  cursors jsonb default '{}'::jsonb,
  page_limit integer default 200,
  client_schema_version integer default 1
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  v_limit integer := least(greatest(coalesce(page_limit, 200), 1), 500);
  v_cfg public.platform_config%rowtype;
  v_sv public.schema_version%rowtype;
  v_changes jsonb := '{}'::jsonb;
  v_tbl text;
  v_seq bigint;
  v_rows jsonb;
begin
  if auth.uid() is null then
    raise exception 'Unauthorized';
  end if;

  select * into v_cfg from public.platform_config where id = 1;
  select * into v_sv from public.schema_version where id = 1;

  if coalesce(client_schema_version, 1) >= coalesce(v_sv.min_supported_client_version, 1) then
    foreach v_tbl in array array[
      'businesses','categories','devices','products','variants','customers',
      'bills','bill_items','payments','stock_movements','coin_ledger',
      'credit_ledger','returns','return_items','audit_log'
    ] loop
      v_seq := coalesce((cursors->>v_tbl)::bigint, 0);
      execute format(
        'select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from (select * from public.%I where sync_seq > $1 order by sync_seq asc limit $2) t',
        v_tbl
      ) into v_rows using v_seq, v_limit;
      v_changes := v_changes || jsonb_build_object(v_tbl, v_rows);
    end loop;
  end if;

  return jsonb_build_object(
    'data_epoch', coalesce(v_cfg.data_epoch, 1),
    'reset_local', coalesce(v_cfg.reset_local, false),
    'schema_version', coalesce(v_sv.current_version, 1),
    'min_supported_version', coalesce(v_sv.min_supported_client_version, 1),
    'changes', v_changes
  );
end;
$$;

grant execute on function public.sync_push(jsonb, integer) to authenticated;
grant execute on function public.sync_pull(jsonb, integer, integer) to authenticated;


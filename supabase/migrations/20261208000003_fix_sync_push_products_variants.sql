-- Fix products (image_path, quick_sell instead of hsn_code) and variants (sku fallback) in sync_push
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
        insert into public.products (id, business_id, category_id, name, brand, image_path, quick_sell, active, created_at, updated_at)
        values (
          v_id, (v_payload->>'business_id')::uuid, nullif(v_payload->>'category_id','')::uuid,
          v_payload->>'name', nullif(v_payload->>'brand',''), nullif(v_payload->>'image_path',''),
          coalesce((v_payload->>'quick_sell')::boolean, false),
          coalesce((v_payload->>'active')::boolean, true), v_created, coalesce((v_payload->>'updated_at')::timestamptz, now())
        )
        on conflict (id) do update set
          category_id = excluded.category_id, name = excluded.name, brand = excluded.brand,
          image_path = excluded.image_path, quick_sell = excluded.quick_sell,
          active = excluded.active, updated_at = excluded.updated_at;
      elsif v_tbl = 'variants' then
        insert into public.variants (id, product_id, business_id, sku, barcode, attributes, mrp_paise, price_paise, min_price_paise, cost_paise, reorder_level, active, created_at, updated_at)
        values (
          v_id, (v_payload->>'product_id')::uuid, (v_payload->>'business_id')::uuid,
          coalesce(nullif(v_payload->>'sku',''), nullif(v_payload->>'barcode',''), v_id::text),
          v_payload->>'barcode', coalesce(v_payload->'attributes', '{}'::jsonb),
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


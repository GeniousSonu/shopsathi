-- Area 5: Returns/Exchanges/Voids columns + sync_push v3 (categories sort_order/deleted_at, bills exchange_of/needs_review, returns exchange_bill_id)

alter table public.organizations
  add column if not exists return_window_days integer not null default 30,
  add column if not exists void_same_day_only boolean not null default true;

alter table public.bills
  add column if not exists exchange_of uuid references public.bills(id),
  add column if not exists needs_review boolean not null default false;

alter table public.returns
  add column if not exists exchange_bill_id uuid;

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
        insert into public.businesses (id, org_id, name, type, code, address, phone, gstin, upi_id, receipt_footer, printer_paper, allow_negative_stock, round_off_enabled, require_pin_for_redeem, redeem_verification, verify_customer_phone, coin_override, categories_seeded_at, deleted_at, created_at, updated_at)
        select r.id, r.org_id, r.name, r.type, r.code, coalesce(r.address,''), coalesce(r.phone,''), r.gstin, r.upi_id, coalesce(r.receipt_footer,''), coalesce(r.printer_paper,58), coalesce(r.allow_negative_stock,true), coalesce(r.round_off_enabled,true), coalesce(r.require_pin_for_redeem,false), coalesce(r.redeem_verification,'off'), coalesce(r.verify_customer_phone,false), r.coin_override, r.categories_seeded_at, r.deleted_at, coalesce(r.created_at, v_created), coalesce(r.updated_at, now())
        from jsonb_populate_record(null::public.businesses, v_payload) as r
        on conflict (id) do update set
          name = excluded.name, type = excluded.type, address = excluded.address, phone = excluded.phone,
          gstin = excluded.gstin, upi_id = excluded.upi_id, receipt_footer = excluded.receipt_footer,
          printer_paper = excluded.printer_paper, allow_negative_stock = excluded.allow_negative_stock,
          round_off_enabled = excluded.round_off_enabled, require_pin_for_redeem = excluded.require_pin_for_redeem,
          redeem_verification = excluded.redeem_verification, verify_customer_phone = excluded.verify_customer_phone,
          coin_override = excluded.coin_override, categories_seeded_at = coalesce(public.businesses.categories_seeded_at, excluded.categories_seeded_at),
          deleted_at = excluded.deleted_at, updated_at = excluded.updated_at;

      elsif v_tbl = 'categories' then
        insert into public.categories (id, business_id, name, sort_order, deleted_at, created_at, updated_at)
        select r.id, r.business_id, r.name, coalesce(r.sort_order, 0), r.deleted_at, coalesce(r.created_at, v_created), coalesce(r.updated_at, now())
        from jsonb_populate_record(null::public.categories, v_payload) as r
        on conflict (id) do update set
          name = excluded.name,
          sort_order = excluded.sort_order,
          deleted_at = excluded.deleted_at,
          updated_at = excluded.updated_at;

      elsif v_tbl = 'devices' then
        insert into public.devices (id, business_id, name, code, last_sequence, created_at, updated_at)
        select r.id, r.business_id, r.name, r.code, coalesce(r.last_sequence, 0), coalesce(r.created_at, v_created), coalesce(r.updated_at, now())
        from jsonb_populate_record(null::public.devices, v_payload) as r
        on conflict (id) do update set
          name = excluded.name, last_sequence = greatest(public.devices.last_sequence, excluded.last_sequence), updated_at = excluded.updated_at;

      elsif v_tbl = 'product_images' then
        insert into public.product_images (id, org_id, business_id, product_id, variant_id, path, thumb_path, bytes, width, height, mime, sha256, created_by, created_at, updated_at, status)
        select r.id, r.org_id, r.business_id, r.product_id, r.variant_id, r.path, r.thumb_path, r.bytes, r.width, r.height, r.mime, r.sha256, coalesce(r.created_by, auth.uid()), coalesce(r.created_at, v_created), coalesce(r.updated_at, now()), coalesce(r.status, 'pending')
        from jsonb_populate_record(null::public.product_images, v_payload) as r
        on conflict (id) do update set
          status = case when public.product_images.status = 'ready' and excluded.status = 'orphaned' then 'orphaned' else public.product_images.status end,
          updated_at = excluded.updated_at;

      elsif v_tbl = 'business_vocab' then
        insert into public.business_vocab (id, org_id, business_id, kind, value, uses_count, created_at, updated_at)
        select r.id, r.org_id, r.business_id, r.kind, r.value, coalesce(r.uses_count, 1), coalesce(r.created_at, v_created), coalesce(r.updated_at, now())
        from jsonb_populate_record(null::public.business_vocab, v_payload) as r
        on conflict (id) do update set
          uses_count = greatest(public.business_vocab.uses_count, excluded.uses_count),
          updated_at = excluded.updated_at;

      elsif v_tbl = 'products' then
        insert into public.products (id, business_id, category_id, name, brand, image_path, image_id, quick_sell, active, created_at, updated_at)
        select r.id, r.business_id, r.category_id, r.name, coalesce(r.brand,''), r.image_path, r.image_id, coalesce(r.quick_sell,false), coalesce(r.active,true), coalesce(r.created_at, v_created), coalesce(r.updated_at, now())
        from jsonb_populate_record(null::public.products, v_payload) as r
        on conflict (id) do update set
          category_id = excluded.category_id, name = excluded.name, brand = excluded.brand,
          image_path = excluded.image_path, image_id = excluded.image_id, quick_sell = excluded.quick_sell,
          active = excluded.active, updated_at = excluded.updated_at;

      elsif v_tbl = 'variants' then
        insert into public.variants (id, product_id, business_id, sku, barcode, attributes, mrp_paise, price_paise, min_price_paise, cost_paise, reorder_level, image_id, active, created_at, updated_at)
        select r.id, r.product_id, r.business_id, coalesce(nullif(r.sku,''), nullif(r.barcode,''), r.id::text), r.barcode, coalesce(r.attributes, '{}'::jsonb), r.mrp_paise, r.price_paise, coalesce(r.min_price_paise,0), coalesce(r.cost_paise,0), coalesce(r.reorder_level,5), r.image_id, coalesce(r.active,true), coalesce(r.created_at, v_created), coalesce(r.updated_at, now())
        from jsonb_populate_record(null::public.variants, v_payload) as r
        on conflict (id) do update set
          sku = excluded.sku, barcode = excluded.barcode, attributes = excluded.attributes,
          mrp_paise = excluded.mrp_paise, price_paise = excluded.price_paise,
          min_price_paise = excluded.min_price_paise, cost_paise = excluded.cost_paise,
          reorder_level = excluded.reorder_level, image_id = excluded.image_id, active = excluded.active, updated_at = excluded.updated_at;

      elsif v_tbl = 'customers' then
        insert into public.customers (id, org_id, phone, name, whatsapp_ok, consent_at, verified_at, notes, anonymized_at, created_at, updated_at)
        select r.id, r.org_id, r.phone, r.name, coalesce(r.whatsapp_ok,false), r.consent_at, r.verified_at, coalesce(r.notes,''), r.anonymized_at, coalesce(r.created_at, v_created), coalesce(r.updated_at, now())
        from jsonb_populate_record(null::public.customers, v_payload) as r
        on conflict (id) do update set
          phone = excluded.phone, name = excluded.name, whatsapp_ok = excluded.whatsapp_ok,
          consent_at = excluded.consent_at, verified_at = excluded.verified_at,
          notes = excluded.notes, anonymized_at = excluded.anonymized_at, updated_at = excluded.updated_at;

      elsif v_tbl = 'bills' then
        insert into public.bills (id, business_id, bill_no, device_id, customer_id, subtotal_paise, item_discount_paise, bill_discount_paise, coin_redeemed, coin_discount_paise, round_off_paise, total_paise, status, approved_by, public_token, exchange_of, needs_review, created_by, created_at, updated_at)
        select r.id, r.business_id, r.bill_no, r.device_id, r.customer_id, r.subtotal_paise, coalesce(r.item_discount_paise,0), coalesce(r.bill_discount_paise,0), coalesce(r.coin_redeemed,0), coalesce(r.coin_discount_paise,0), coalesce(r.round_off_paise,0), r.total_paise, coalesce(r.status,'completed'), r.approved_by, r.public_token, r.exchange_of, coalesce(r.needs_review, false), coalesce(r.created_by, auth.uid()), coalesce(r.created_at, v_created), coalesce(r.updated_at, now())
        from jsonb_populate_record(null::public.bills, v_payload) as r
        on conflict (id) do update set
          status = case when excluded.status = 'void' then 'void' else public.bills.status end,
          needs_review = public.bills.needs_review or excluded.needs_review,
          updated_at = excluded.updated_at;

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
        insert into public.returns (id, business_id, original_bill_id, refund_method, refund_paise, reason, approved_by, exchange_bill_id, created_by, created_at, updated_at)
        select r.id, r.business_id, r.original_bill_id, r.refund_method, r.refund_paise, coalesce(r.reason,''), r.approved_by, r.exchange_bill_id, coalesce(r.created_by, auth.uid()), coalesce(r.created_at, v_created), coalesce(r.updated_at, now())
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


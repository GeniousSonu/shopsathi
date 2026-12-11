-- M18: richer customer receipt page (/b/:token).
-- Same contract as M6 (unguessable token, returns only that bill), plus:
--   payments      [{ method, amount_paise }]  so the receipt can say "Paid by UPI"
--   coins_earned  coins this bill earned       so the receipt can say "+29 coins"
-- Still never returns customer name/phone, costs, staff, or other bills.

create or replace function public.get_public_bill(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_bill public.bills%rowtype;
  v_biz public.businesses%rowtype;
  v_items jsonb;
  v_payments jsonb;
  v_coins_earned integer := 0;
  v_coin_balance integer := 0;
begin
  if p_token is null or length(trim(p_token)) < 16 then
    return null;
  end if;

  select * into v_bill
  from public.bills
  where public_token = trim(p_token)
  limit 1;

  if not found then
    return null;
  end if;

  select * into v_biz
  from public.businesses
  where id = v_bill.business_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'name', bi.name_snapshot,
    'attributes', bi.attributes_snapshot,
    'qty', bi.qty,
    'mrp_paise', bi.mrp_paise,
    'unit_price_paise', bi.unit_price_paise,
    'discount_paise', bi.discount_paise,
    'line_total_paise', bi.line_total_paise
  ) order by bi.created_at, bi.id), '[]'::jsonb)
  into v_items
  from public.bill_items bi
  where bi.bill_id = v_bill.id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'method', p.method,
    'amount_paise', p.amount_paise
  ) order by p.created_at, p.method, p.id), '[]'::jsonb)
  into v_payments
  from public.payments p
  where p.bill_id = v_bill.id
    and p.amount_paise > 0;

  if v_bill.customer_id is not null then
    select coalesce(sum(cl.coins), 0)::integer
    into v_coin_balance
    from public.coin_ledger cl
    where cl.org_id = v_biz.org_id
      and cl.customer_id = v_bill.customer_id;

    select coalesce(sum(cl.coins), 0)::integer
    into v_coins_earned
    from public.coin_ledger cl
    where cl.bill_id = v_bill.id
      and cl.type = 'earn';
  end if;

  return jsonb_build_object(
    'bill_no', v_bill.bill_no,
    'status', v_bill.status,
    'created_at', v_bill.created_at,
    'subtotal_paise', v_bill.subtotal_paise,
    'item_discount_paise', v_bill.item_discount_paise,
    'bill_discount_paise', v_bill.bill_discount_paise,
    'coin_redeemed', v_bill.coin_redeemed,
    'coin_discount_paise', v_bill.coin_discount_paise,
    'round_off_paise', v_bill.round_off_paise,
    'total_paise', v_bill.total_paise,
    'business', jsonb_build_object(
      'name', v_biz.name,
      'address', v_biz.address,
      'phone', v_biz.phone,
      'gstin', v_biz.gstin,
      'receipt_footer', v_biz.receipt_footer
    ),
    'items', v_items,
    'payments', v_payments,
    'coins_earned', v_coins_earned,
    'customer_coin_balance', v_coin_balance
  );
end;
$$;

grant execute on function public.get_public_bill(text) to anon, authenticated, service_role;

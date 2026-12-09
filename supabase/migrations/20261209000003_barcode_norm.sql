-- Part C: Normalized barcode lookup column & index on variants

alter table public.variants
  add column if not exists barcode_norm text;

create or replace function public.normalize_barcode_sql(raw text)
returns text
language plpgsql
immutable
as $$
declare
  v text;
  v_compact text;
begin
  if raw is null then
    return null;
  end if;
  -- Strip control chars, zero-width chars, and trim
  v := btrim(regexp_replace(raw, E'[\\x00-\\x1F\\x7F\\u200B-\\u200D\\uFEFF]', '', 'g'));
  -- Strip AIM symbology prefix (]C1, ]E0, etc.)
  v := btrim(regexp_replace(v, '^\\](C1|E0|E4|d2|Q3|I1|A0)', ''));
  if v = '' then
    return null;
  end if;
  v_compact := regexp_replace(v, '[\\s-]+', '', 'g');
  if v_compact ~ '^\\d{6,14}$' then
    return v_compact;
  end if;
  return regexp_replace(v, '\\s+', ' ', 'g');
end;
$$;

create or replace function public.trg_variants_barcode_norm()
returns trigger
language plpgsql
as $$
begin
  if new.barcode_norm is null or new.barcode_norm = '' or (tg_op = 'UPDATE' and new.barcode is distinct from old.barcode) then
    new.barcode_norm := public.normalize_barcode_sql(new.barcode);
  end if;
  return new;
end;
$$;

drop trigger if exists variants_barcode_norm_trg on public.variants;
create trigger variants_barcode_norm_trg
  before insert or update on public.variants
  for each row
  execute function public.trg_variants_barcode_norm();

update public.variants
set barcode_norm = public.normalize_barcode_sql(barcode)
where barcode_norm is null;

create index if not exists idx_variants_business_barcode_norm
  on public.variants (business_id, barcode_norm)
  where barcode_norm is not null and active = true;


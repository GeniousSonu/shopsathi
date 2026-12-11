-- M19: deleting an item frees its barcode.
--
-- Items are never hard-deleted: bill_items reference variants, and old bills must keep
-- their lines, so "delete" sets active = false. The original unique key also covered
-- inactive rows, so a deleted item's barcode could never go on a new item: the app
-- refused it, and a device that saved one offline had its sync rejected by this key.
-- Only active items reserve a barcode now; deleted items keep theirs as history.

alter table public.variants
  drop constraint if exists variants_business_id_barcode_key;

create unique index if not exists variants_business_barcode_active_key
  on public.variants (business_id, barcode)
  where active;

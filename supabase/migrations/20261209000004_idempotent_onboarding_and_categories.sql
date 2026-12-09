-- Area 1 & 2: Idempotency keys, persisted onboarding state machine, unique constraints, and dynamic categories

create table if not exists public.idempotency_keys (
  key text primary key,
  user_id uuid,
  scope text not null,
  response jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_idempotency_keys_created_at
  on public.idempotency_keys (created_at);

alter table public.idempotency_keys enable row level security;
-- No direct client policies; accessed by Edge Functions (service_role) and SECURITY DEFINER RPCs.

alter table public.organizations
  add column if not exists onboarding_state text not null default 'account_created'
  check (onboarding_state in ('account_created', 'business_type_chosen', 'completed'));

update public.organizations o
set onboarding_state = 'completed'
where onboarding_state = 'account_created'
  and exists (
    select 1 from public.businesses b
    where b.org_id = o.id
      and (
        b.type <> 'general'
        or exists (select 1 from public.categories c where c.business_id = b.id)
        or exists (select 1 from public.products p where p.business_id = b.id)
      )
  );

alter table public.businesses
  add column if not exists categories_seeded_at timestamptz,
  add column if not exists deleted_at timestamptz;

-- Safe dedupe of empty duplicate businesses before adding unique index
delete from public.businesses b
where b.id in (
  select b2.id
  from public.businesses b2
  join (
    select org_id, lower(btrim(name)) as norm_name, min(created_at) as min_created
    from public.businesses
    where deleted_at is null
    group by org_id, lower(btrim(name))
    having count(*) > 1
  ) dup
    on b2.org_id = dup.org_id
   and lower(btrim(b2.name)) = dup.norm_name
   and b2.created_at > dup.min_created
  where b2.deleted_at is null
    and not exists (select 1 from public.products p where p.business_id = b2.id)
    and not exists (select 1 from public.bills bl where bl.business_id = b2.id)
    and not exists (select 1 from public.stock_movements sm where sm.business_id = b2.id)
);

create unique index if not exists idx_businesses_org_name_unique
  on public.businesses (org_id, lower(btrim(name)))
  where deleted_at is null;

create unique index if not exists idx_memberships_user_org_biz
  on public.memberships (
    user_id,
    org_id,
    coalesce(business_id, '00000000-0000-0000-0000-000000000000'::uuid)
  );

alter table public.categories
  add column if not exists sort_order integer not null default 0,
  add column if not exists deleted_at timestamptz;

-- Safe dedupe of duplicate categories (reassign products to earliest survivor)
do $$
declare
  rec record;
begin
  for rec in
    select
      c.id as dup_id,
      first_value(c.id) over (
        partition by c.business_id, lower(btrim(c.name))
        order by c.created_at asc, c.id asc
      ) as keep_id
    from public.categories c
    where c.deleted_at is null
  loop
    if rec.dup_id <> rec.keep_id then
      update public.products set category_id = rec.keep_id where category_id = rec.dup_id;
      delete from public.categories where id = rec.dup_id;
    end if;
  end loop;
end $$;

create unique index if not exists idx_categories_biz_name_unique
  on public.categories (business_id, lower(btrim(name)))
  where deleted_at is null;

create or replace function public.complete_onboarding(
  p_org_id uuid,
  p_business_id uuid,
  p_business_type text,
  p_categories jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_seeded_at timestamptz;
  v_cat jsonb;
  v_idx integer := 0;
begin
  if auth.uid() is null or not public.is_org_owner(p_org_id) then
    raise exception 'Forbidden';
  end if;

  select categories_seeded_at into v_seeded_at
  from public.businesses
  where id = p_business_id and org_id = p_org_id and deleted_at is null;

  if not found then
    raise exception 'Business not found';
  end if;

  update public.businesses
  set type = p_business_type,
      categories_seeded_at = coalesce(categories_seeded_at, now()),
      updated_at = now()
  where id = p_business_id and org_id = p_org_id;

  if v_seeded_at is null and jsonb_typeof(p_categories) = 'array' then
    for v_cat in select * from jsonb_array_elements(p_categories) loop
      v_idx := v_idx + 1;
      insert into public.categories (id, business_id, name, sort_order, created_at, updated_at)
      values (
        (v_cat->>'id')::uuid,
        p_business_id,
        btrim(v_cat->>'name'),
        coalesce((v_cat->>'sort_order')::integer, v_idx * 10),
        now(),
        now()
      )
      on conflict do nothing;
    end loop;
  end if;

  update public.organizations
  set onboarding_state = 'completed',
      updated_at = now()
  where id = p_org_id;

  return jsonb_build_object('ok', true, 'onboarding_state', 'completed');
end;
$$;

grant execute on function public.complete_onboarding(uuid, uuid, text, jsonb) to authenticated;


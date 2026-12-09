-- Part A: Server-side device_sessions (15d owner / 7d staff sliding window, 90d cap) + org session policy

alter table public.organizations
  add column if not exists staff_session_days integer not null default 7 check (staff_session_days in (7, 15)),
  add column if not exists allow_staff_passkeys boolean not null default true;

create table if not exists public.device_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  org_id uuid not null references public.organizations(id) on delete cascade,
  device_id text not null,
  device_label text not null default 'Phone',
  role text not null default 'owner' check (role in ('owner', 'manager', 'cashier')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);

create unique index if not exists idx_device_sessions_user_device
  on public.device_sessions (user_id, device_id)
  where revoked_at is null;
create index if not exists idx_device_sessions_org_user on public.device_sessions (org_id, user_id);

alter table public.device_sessions enable row level security;

drop policy if exists device_sessions_select on public.device_sessions;
create policy device_sessions_select on public.device_sessions
  for select to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.memberships m
      where m.user_id = auth.uid()
        and m.org_id = device_sessions.org_id
        and m.role = 'owner'
        and m.active = true
    )
  );

grant select on public.device_sessions to authenticated;

create or replace function public.session_touch(
  p_device_id text,
  p_device_label text default 'Phone'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_mem record;
  v_org record;
  v_row public.device_sessions%rowtype;
  v_days integer;
  v_now timestamptz := now();
  v_sliding timestamptz;
  v_cap timestamptz;
  v_next_exp timestamptz;
begin
  if v_uid is null then
    raise exception 'Unauthorized';
  end if;

  select m.org_id, m.role, m.active into v_mem
  from public.memberships m
  where m.user_id = v_uid
  order by m.created_at asc
  limit 1;

  if not found or not v_mem.active then
    return jsonb_build_object('ok', false, 'reason', 'membership_inactive');
  end if;

  select staff_session_days, allow_staff_passkeys into v_org
  from public.organizations where id = v_mem.org_id;

  v_days := case when v_mem.role = 'owner' then 15 else coalesce(v_org.staff_session_days, 7) end;

  select * into v_row
  from public.device_sessions
  where user_id = v_uid and device_id = p_device_id
  order by created_at desc
  limit 1;

  if found then
    if v_row.revoked_at is not null then
      return jsonb_build_object('ok', false, 'reason', 'revoked');
    end if;
    v_cap := v_row.created_at + interval '90 days';
    if v_now >= v_cap or v_now >= v_row.expires_at then
      return jsonb_build_object('ok', false, 'reason', 'expired');
    end if;
    v_sliding := v_now + (v_days || ' days')::interval;
    v_next_exp := least(v_sliding, v_cap);
    update public.device_sessions
      set last_seen_at = v_now,
          expires_at = v_next_exp,
          device_label = coalesce(nullif(p_device_label, ''), device_label)
      where id = v_row.id;
    return jsonb_build_object(
      'ok', true,
      'device_session_id', v_row.id,
      'expires_at', v_next_exp,
      'staff_session_days', coalesce(v_org.staff_session_days, 7),
      'allow_staff_passkeys', coalesce(v_org.allow_staff_passkeys, true)
    );
  end if;

  v_next_exp := v_now + (v_days || ' days')::interval;
  insert into public.device_sessions (user_id, org_id, device_id, device_label, role, created_at, last_seen_at, expires_at)
  values (v_uid, v_mem.org_id, p_device_id, coalesce(nullif(p_device_label, ''), 'Phone'), v_mem.role, v_now, v_now, v_next_exp)
  returning * into v_row;

  insert into public.audit_log (org_id, business_id, actor, action, entity, entity_id, meta)
  values (v_mem.org_id, null, v_uid, 'device_session_started', 'device_sessions', v_row.id, jsonb_build_object('device_label', v_row.device_label));

  return jsonb_build_object(
    'ok', true,
    'device_session_id', v_row.id,
    'expires_at', v_row.expires_at,
    'staff_session_days', coalesce(v_org.staff_session_days, 7),
    'allow_staff_passkeys', coalesce(v_org.allow_staff_passkeys, true)
  );
end;
$$;

create or replace function public.revoke_device_session(
  p_session_id uuid default null,
  p_revoke_all boolean default false,
  p_target_user_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_owner boolean := false;
  v_org_id uuid;
  v_count integer := 0;
begin
  if v_uid is null then
    raise exception 'Unauthorized';
  end if;

  select org_id, (role = 'owner') into v_org_id, v_is_owner
  from public.memberships
  where user_id = v_uid and active = true
  order by created_at asc
  limit 1;

  if p_revoke_all then
    if p_target_user_id is not null and p_target_user_id <> v_uid and v_is_owner then
      update public.device_sessions
        set revoked_at = now()
        where org_id = v_org_id and user_id = p_target_user_id and revoked_at is null;
    elsif v_is_owner and p_target_user_id is null then
      update public.device_sessions
        set revoked_at = now()
        where org_id = v_org_id and revoked_at is null;
    else
      update public.device_sessions
        set revoked_at = now()
        where user_id = v_uid and revoked_at is null;
    end if;
  elsif p_session_id is not null then
    update public.device_sessions
      set revoked_at = now()
      where id = p_session_id
        and revoked_at is null
        and (user_id = v_uid or (v_is_owner and org_id = v_org_id));
  end if;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.update_org_auth_policy(
  p_staff_session_days integer default null,
  p_allow_staff_passkeys boolean default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_org_id uuid;
begin
  if v_uid is null then raise exception 'Unauthorized'; end if;
  select org_id into v_org_id
  from public.memberships
  where user_id = v_uid and role = 'owner' and active = true
  limit 1;
  if v_org_id is null then raise exception 'Forbidden'; end if;

  update public.organizations
    set staff_session_days = coalesce(p_staff_session_days, staff_session_days),
        allow_staff_passkeys = coalesce(p_allow_staff_passkeys, allow_staff_passkeys),
        updated_at = now()
    where id = v_org_id;

  return jsonb_build_object('ok', true);
end;
$$;

-- Optional Supabase Custom Access Token Hook (blocks expired/revoked device_sessions at token mint)
create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := (event->>'user_id')::uuid;
  v_claims jsonb := coalesce(event->'claims', '{}'::jsonb);
  v_ds record;
begin
  select id, expires_at, created_at, revoked_at into v_ds
  from public.device_sessions
  where user_id = v_uid
  order by last_seen_at desc
  limit 1;

  if found then
    if v_ds.revoked_at is not null
       or now() >= v_ds.expires_at
       or now() >= (v_ds.created_at + interval '90 days') then
      return jsonb_build_object(
        'error', jsonb_build_object('http_code', 403, 'message', 'device_session_ended')
      );
    end if;
    v_claims := jsonb_set(v_claims, '{device_session_id}', to_jsonb(v_ds.id::text));
  end if;

  return jsonb_set(event, '{claims}', v_claims);
end;
$$;

grant execute on function public.session_touch(text, text) to authenticated;
grant execute on function public.revoke_device_session(uuid, boolean, uuid) to authenticated;
grant execute on function public.update_org_auth_policy(integer, boolean) to authenticated;
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;


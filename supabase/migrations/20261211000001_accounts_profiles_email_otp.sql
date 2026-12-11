-- M17 SaaS accounts: richer profiles, verified email + email OTPs, per-device session control.
-- Email/phone are personal data: only the owner of the profile can read them (column privileges + RPC).

-- 1. Profile fields
alter table public.profiles
  add column if not exists email text,
  add column if not exists email_verified_at timestamptz,
  add column if not exists phone text,
  add column if not exists avatar_url text;

alter table public.profiles drop constraint if exists profiles_avatar_url_check;
alter table public.profiles add constraint profiles_avatar_url_check
  check (avatar_url is null or (avatar_url like 'data:image/%' and length(avatar_url) <= 120000)) not valid;

alter table public.profiles drop constraint if exists profiles_phone_check;
alter table public.profiles add constraint profiles_phone_check
  check (phone is null or phone ~ '^\+?[0-9]{7,15}$') not valid;

alter table public.profiles drop constraint if exists profiles_display_name_check;
alter table public.profiles add constraint profiles_display_name_check
  check (length(btrim(display_name)) between 1 and 60) not valid;

-- A verified email identifies exactly one account (used for email login + password reset)
create unique index if not exists idx_profiles_verified_email
  on public.profiles (lower(email))
  where email_verified_at is not null;

-- Profiles are written only through update_my_profile / Edge Functions (email is server-owned).
drop policy if exists "profiles_update_self" on public.profiles;
revoke insert, update, delete on public.profiles from authenticated, anon;

-- Teammates may see names/avatars, never email or phone.
revoke select on public.profiles from authenticated, anon;
grant select (user_id, org_id, display_name, username, language, avatar_url, created_at, updated_at)
  on public.profiles to authenticated;

-- 2. Email OTPs (server-only; codes stored as HMAC hashes)
create table if not exists public.email_otps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  purpose text not null check (purpose in ('verify_email', 'reset_password')),
  email text not null,
  code_hash text not null,
  attempts integer not null default 0,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_email_otps_user_purpose
  on public.email_otps (user_id, purpose, created_at desc);

alter table public.email_otps enable row level security;
revoke all on public.email_otps from anon, authenticated;

-- 3. Device sessions: link to the Supabase auth session (real remote sign-out) + new-device alerts
alter table public.device_sessions
  add column if not exists alerted_at timestamptz,
  add column if not exists auth_session_id uuid;

-- JWT helpers (PostgREST sets request.jwt.claims; NULL outside a request)
create or replace function public._jwt_claims()
returns jsonb
language sql
stable
as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb);
$$;

-- Ends device sessions AND deletes their Supabase auth sessions so refresh tokens stop working.
create or replace function public._end_device_sessions(p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
  v_auth uuid[];
begin
  update public.device_sessions
    set revoked_at = now()
    where id = any(p_ids) and revoked_at is null;
  get diagnostics v_count = row_count;

  select array_agg(auth_session_id) into v_auth
  from public.device_sessions
  where id = any(p_ids) and auth_session_id is not null;

  if v_auth is not null and to_regclass('auth.sessions') is not null then
    execute 'delete from auth.sessions where id = any($1)' using v_auth;
  end if;
  return v_count;
end;
$$;
revoke all on function public._end_device_sessions(uuid[]) from public, anon, authenticated;

-- Owner or self revokes (same semantics as before, now also kills the auth session)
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
  v_ids uuid[];
begin
  if v_uid is null then
    raise exception 'Unauthorized';
  end if;

  select org_id, (role = 'owner') into v_org_id, v_is_owner
  from public.memberships
  where user_id = v_uid and active = true
  order by created_at asc
  limit 1;

  select array_agg(id) into v_ids
  from public.device_sessions ds
  where ds.revoked_at is null
    and case
      when p_revoke_all and p_target_user_id is not null and p_target_user_id <> v_uid and v_is_owner
        then ds.org_id = v_org_id and ds.user_id = p_target_user_id
      when p_revoke_all and p_target_user_id is null and v_is_owner
        then ds.org_id = v_org_id
      when p_revoke_all
        then ds.user_id = v_uid
      when p_session_id is not null
        then ds.id = p_session_id and (ds.user_id = v_uid or (v_is_owner and ds.org_id = v_org_id))
      else false
    end;

  if v_ids is null then
    return 0;
  end if;
  return public._end_device_sessions(v_ids);
end;
$$;

-- Service-role helper for password reset / change (Edge Function `account`)
create or replace function public.admin_end_user_sessions(
  p_user_id uuid,
  p_keep_device_id text default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ids uuid[];
begin
  select array_agg(id) into v_ids
  from public.device_sessions
  where user_id = p_user_id
    and revoked_at is null
    and device_id is distinct from p_keep_device_id;
  if v_ids is null then
    return 0;
  end if;
  return public._end_device_sessions(v_ids);
end;
$$;
revoke all on function public.admin_end_user_sessions(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_end_user_sessions(uuid, text) to service_role;

-- Token hook: judge the device session bound to THIS auth session, not the user's latest device.
create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claims jsonb := coalesce(event->'claims', '{}'::jsonb);
  v_sid uuid := nullif(v_claims->>'session_id', '')::uuid;
  v_ds record;
begin
  if v_sid is not null then
    select id, expires_at, created_at, revoked_at into v_ds
    from public.device_sessions
    where auth_session_id = v_sid
    order by created_at desc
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
  end if;

  return jsonb_set(event, '{claims}', v_claims);
end;
$$;

-- 4. Own profile (full, including private fields)
create or replace function public.get_my_profile()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'user_id', p.user_id,
    'org_id', p.org_id,
    'display_name', p.display_name,
    'username', p.username,
    'language', p.language,
    'email', p.email,
    'email_verified_at', p.email_verified_at,
    'phone', p.phone,
    'avatar_url', p.avatar_url,
    'created_at', p.created_at
  )
  from public.profiles p
  where p.user_id = auth.uid();
$$;

-- 5. Edit own profile. NULL = keep; '' clears phone; p_clear_avatar removes the photo.
create or replace function public.update_my_profile(
  p_display_name text default null,
  p_phone text default null,
  p_language text default null,
  p_avatar_url text default null,
  p_clear_avatar boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Unauthorized';
  end if;

  update public.profiles
    set display_name = coalesce(nullif(btrim(p_display_name), ''), display_name),
        phone = case
          when p_phone is null then phone
          when btrim(p_phone) = '' then null
          else regexp_replace(p_phone, '[\s\-()]', '', 'g')
        end,
        language = coalesce(p_language, language),
        avatar_url = case
          when p_clear_avatar then null
          else coalesce(p_avatar_url, avatar_url)
        end,
        updated_at = now()
    where user_id = v_uid;

  if not found then
    raise exception 'Profile not found';
  end if;

  return public.get_my_profile();
end;
$$;

-- 6. Sign out all my other devices (keeps the current one)
create or replace function public.revoke_other_device_sessions(p_current_device_id text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ids uuid[];
begin
  if auth.uid() is null then
    raise exception 'Unauthorized';
  end if;
  select array_agg(id) into v_ids
  from public.device_sessions
  where user_id = auth.uid()
    and device_id <> coalesce(p_current_device_id, '')
    and revoked_at is null;
  if v_ids is null then
    return 0;
  end if;
  return public._end_device_sessions(v_ids);
end;
$$;

-- 7. session_touch: binds the auth session, reports new devices (alerts), and lets a device that was
--    signed out (or expired) start a fresh session after a NEW sign-in. Previously a revoked device
--    could never log in again because device_id never changes.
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
  v_claims jsonb := public._jwt_claims();
  v_sid uuid := nullif(v_claims->>'session_id', '')::uuid;
  -- amr[0].timestamp = when this sign-in happened (stable across token refreshes)
  v_signed_in_at timestamptz := to_timestamp(nullif(v_claims->'amr'->0->>'timestamp', '')::double precision);
  v_ended_at timestamptz;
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
    v_cap := v_row.created_at + interval '90 days';
    v_ended_at := coalesce(v_row.revoked_at, case when v_now >= least(v_row.expires_at, v_cap) then least(v_row.expires_at, v_cap) end);
  end if;

  if found and v_ended_at is not null then
    -- Same sign-in that was ended -> stay signed out. A newer sign-in -> start a fresh device session.
    if v_signed_in_at is null or v_signed_in_at <= v_ended_at then
      return jsonb_build_object('ok', false, 'reason', case when v_row.revoked_at is not null then 'revoked' else 'expired' end);
    end if;
    update public.device_sessions set revoked_at = coalesce(revoked_at, v_now) where id = v_row.id;
  elsif found then
    v_sliding := v_now + (v_days || ' days')::interval;
    v_next_exp := least(v_sliding, v_cap);
    update public.device_sessions
      set last_seen_at = v_now,
          expires_at = v_next_exp,
          auth_session_id = coalesce(v_sid, auth_session_id),
          device_label = coalesce(nullif(p_device_label, ''), device_label)
      where id = v_row.id;
    return jsonb_build_object(
      'ok', true,
      'is_new', false,
      'device_session_id', v_row.id,
      'expires_at', v_next_exp,
      'staff_session_days', coalesce(v_org.staff_session_days, 7),
      'allow_staff_passkeys', coalesce(v_org.allow_staff_passkeys, true)
    );
  end if;

  v_next_exp := v_now + (v_days || ' days')::interval;
  insert into public.device_sessions (user_id, org_id, device_id, device_label, role, created_at, last_seen_at, expires_at, auth_session_id)
  values (v_uid, v_mem.org_id, p_device_id, coalesce(nullif(p_device_label, ''), 'Phone'), v_mem.role, v_now, v_now, v_next_exp, v_sid)
  returning * into v_row;

  insert into public.audit_log (org_id, business_id, actor, action, entity, entity_id, meta)
  values (v_mem.org_id, null, v_uid, 'device_session_started', 'device_sessions', v_row.id, jsonb_build_object('device_label', v_row.device_label));

  return jsonb_build_object(
    'ok', true,
    'is_new', true,
    'device_session_id', v_row.id,
    'expires_at', v_row.expires_at,
    'staff_session_days', coalesce(v_org.staff_session_days, 7),
    'allow_staff_passkeys', coalesce(v_org.allow_staff_passkeys, true)
  );
end;
$$;

grant execute on function public.get_my_profile() to authenticated;
grant execute on function public.update_my_profile(text, text, text, text, boolean) to authenticated;
grant execute on function public.revoke_other_device_sessions(text) to authenticated;
grant execute on function public.session_touch(text, text) to authenticated;

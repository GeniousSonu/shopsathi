-- M16: WhatsApp Automation & OTP (Baileys Gateway)
-- All tables have RLS enabled. Auth state and OTP hashes are service-role only.

-- 1. Extend businesses and customers for OTP / phone verification
alter table public.businesses
  add column if not exists redeem_verification text not null default 'manager_pin'
    check (redeem_verification in ('off', 'manager_pin', 'whatsapp_otp')),
  add column if not exists verify_customer_phone boolean not null default false;

alter table public.customers
  add column if not exists verified_at timestamptz null;

-- 2. WhatsApp Sessions (org-scoped or single platform scope)
create table if not exists public.wa_sessions (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('org', 'platform')),
  org_id uuid null references public.organizations(id) on delete cascade,
  status text not null default 'unlinked'
    check (status in ('unlinked', 'pairing', 'connected', 'needs_relink', 'paused', 'suspected_banned')),
  phone_masked text null,
  pairing_phone text null,
  pairing_code text null,
  qr_data text null,
  last_connected_at timestamptz null,
  last_error text null,
  hourly_cap integer not null default 60 check (hourly_cap > 0),
  daily_cap integer not null default 300 check (daily_cap > 0),
  consecutive_failures integer not null default 0,
  kill_switch boolean not null default false,
  settings jsonb not null default '{"auto_bill":true,"coin_updates":true,"due_reminders":true,"owner_daily_summary":false,"marketing":false}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((scope = 'org' and org_id is not null) or (scope = 'platform' and org_id is null))
);

create unique index if not exists idx_wa_sessions_org_unique
  on public.wa_sessions(org_id) where scope = 'org';
create unique index if not exists idx_wa_sessions_platform_unique
  on public.wa_sessions(scope) where scope = 'platform';

-- 3. Encrypted Baileys Auth State (service role only)
create table if not exists public.wa_auth_state (
  session_id uuid not null references public.wa_sessions(id) on delete cascade,
  key text not null,
  value text not null,
  updated_at timestamptz not null default now(),
  primary key (session_id, key)
);

-- 4. WhatsApp Outbox (priority queue)
create table if not exists public.wa_outbox (
  id uuid primary key default gen_random_uuid(),
  org_id uuid null references public.organizations(id) on delete cascade,
  business_id uuid null references public.businesses(id) on delete cascade,
  scope text not null default 'org' check (scope in ('org', 'platform')),
  to_phone text not null,
  kind text not null check (kind in ('otp', 'bill', 'coin_update', 'due_reminder', 'owner_alert', 'owner_daily_summary', 'campaign')),
  priority integer not null default 2 check (priority between 0 and 3),
  template_key text not null,
  params jsonb not null default '{}'::jsonb,
  lang text not null default 'en' check (lang in ('en', 'hi', 'bn', 'or')),
  status text not null default 'queued'
    check (status in ('queued', 'claimed', 'sent', 'delivered', 'read', 'failed', 'cancelled')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  claimed_by text null,
  claimed_at timestamptz null,
  provider_message_id text null,
  error_code text null,
  dedupe_key text not null unique,
  created_at timestamptz not null default now(),
  sent_at timestamptz null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_wa_outbox_claim
  on public.wa_outbox(status, priority, next_attempt_at, created_at);
create index if not exists idx_wa_outbox_org_created
  on public.wa_outbox(org_id, created_at desc);

-- 5. WhatsApp OTPs (service role only)
create table if not exists public.wa_otps (
  id uuid primary key default gen_random_uuid(),
  org_id uuid null references public.organizations(id) on delete cascade,
  purpose text not null check (purpose in ('coin_redeem', 'customer_verify', 'owner_recovery')),
  phone_hash text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0,
  consumed_at timestamptz null,
  created_at timestamptz not null default now()
);

create index if not exists idx_wa_otps_lookup
  on public.wa_otps(purpose, phone_hash, created_at desc);

-- 6. WhatsApp Opt-outs (checked before every non-OTP send)
create table if not exists public.wa_optouts (
  org_id uuid not null references public.organizations(id) on delete cascade,
  phone_hash text not null,
  opted_out_at timestamptz not null default now(),
  primary key (org_id, phone_hash)
);

-- 7. Gateway Heartbeat
create table if not exists public.wa_gateway_heartbeat (
  gateway_id text primary key,
  beat_at timestamptz not null default now(),
  version text not null default '0.1.0',
  session_count integer not null default 0
);

-- 8. Message Log (metadata only, no message bodies, 30-day retention)
create table if not exists public.wa_message_log (
  id uuid primary key default gen_random_uuid(),
  outbox_id uuid null references public.wa_outbox(id) on delete set null,
  org_id uuid null references public.organizations(id) on delete cascade,
  kind text not null,
  masked_phone text not null,
  status text not null,
  error_code text null,
  sent_at timestamptz null,
  delivered_at timestamptz null,
  read_at timestamptz null,
  created_at timestamptz not null default now()
);

create index if not exists idx_wa_message_log_org_created
  on public.wa_message_log(org_id, created_at desc);

-- 9. Number/LID 24h verification cache (service role only)
create table if not exists public.wa_jid_cache (
  phone_e164 text primary key,
  exists_on_wa boolean not null,
  jid text null,
  lid text null,
  checked_at timestamptz not null default now()
);

-- Enable RLS on all M16 tables
alter table public.wa_sessions enable row level security;
alter table public.wa_auth_state enable row level security;
alter table public.wa_outbox enable row level security;
alter table public.wa_otps enable row level security;
alter table public.wa_optouts enable row level security;
alter table public.wa_gateway_heartbeat enable row level security;
alter table public.wa_message_log enable row level security;
alter table public.wa_jid_cache enable row level security;

-- wa_sessions: only org owner can read full row (including pairing_code / qr_data)
drop policy if exists "wa_sessions_select_owner" on public.wa_sessions;
create policy "wa_sessions_select_owner" on public.wa_sessions
  for select using (org_id is not null and public.is_org_owner(org_id));

-- wa_outbox: org members can read their org's outbox; clients can insert only transactional/reminder kinds for consented org customers
drop policy if exists "wa_outbox_select_member" on public.wa_outbox;
create policy "wa_outbox_select_member" on public.wa_outbox
  for select using (org_id is not null and public.is_org_member(org_id));

drop policy if exists "wa_outbox_insert_client" on public.wa_outbox;
create policy "wa_outbox_insert_client" on public.wa_outbox
  for insert with check (
    org_id is not null
    and scope = 'org'
    and kind in ('bill', 'coin_update', 'due_reminder')
    and (business_id is null or public.has_business_access(org_id, business_id))
    and exists (
      select 1 from public.customers c
      where c.org_id = wa_outbox.org_id
        and c.phone = wa_outbox.to_phone
        and c.whatsapp_ok = true
        and c.anonymized_at is null
    )
  );

-- wa_optouts: org members can read opt-outs
drop policy if exists "wa_optouts_select_member" on public.wa_optouts;
create policy "wa_optouts_select_member" on public.wa_optouts
  for select using (public.is_org_member(org_id));

-- wa_gateway_heartbeat: any authenticated user can read gateway liveness
drop policy if exists "wa_heartbeat_select_auth" on public.wa_gateway_heartbeat;
create policy "wa_heartbeat_select_auth" on public.wa_gateway_heartbeat
  for select using (auth.uid() is not null);

-- wa_message_log: org members can read metadata logs
drop policy if exists "wa_message_log_select_member" on public.wa_message_log;
create policy "wa_message_log_select_member" on public.wa_message_log
  for select using (org_id is not null and public.is_org_member(org_id));

-- wa_auth_state, wa_otps, wa_jid_cache intentionally have NO client policies (service role only).

-- RPC: safe session status for owner or manager (never exposes qr_data, pairing_code, or pairing_phone)
create or replace function public.get_wa_session_status(p_org_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_row public.wa_sessions%rowtype;
begin
  if not public.is_org_member(p_org_id) then
    raise exception 'Forbidden';
  end if;

  select * into v_row
  from public.wa_sessions
  where scope = 'org' and org_id = p_org_id
  limit 1;

  if not found then
    return jsonb_build_object(
      'status', 'unlinked',
      'phone_masked', null,
      'hourly_cap', 60,
      'daily_cap', 300,
      'kill_switch', false,
      'settings', '{"auto_bill":true,"coin_updates":true,"due_reminders":true,"owner_daily_summary":false,"marketing":false}'::jsonb
    );
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'status', v_row.status,
    'phone_masked', v_row.phone_masked,
    'last_connected_at', v_row.last_connected_at,
    'last_error', v_row.last_error,
    'hourly_cap', v_row.hourly_cap,
    'daily_cap', v_row.daily_cap,
    'consecutive_failures', v_row.consecutive_failures,
    'kill_switch', v_row.kill_switch,
    'settings', v_row.settings,
    'updated_at', v_row.updated_at
  );
end;
$$;

-- RPC: owner requests WhatsApp linking
create or replace function public.request_wa_link(p_org_id uuid, p_pairing_phone text)
returns public.wa_sessions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.wa_sessions%rowtype;
begin
  if not public.is_org_owner(p_org_id) then
    raise exception 'Forbidden: owner only';
  end if;

  insert into public.wa_sessions (scope, org_id, status, pairing_phone, pairing_code, qr_data, last_error, updated_at)
  values ('org', p_org_id, 'pairing', p_pairing_phone, null, null, null, now())
  on conflict (org_id) where scope = 'org'
  do update set
    status = 'pairing',
    pairing_phone = excluded.pairing_phone,
    pairing_code = null,
    qr_data = null,
    last_error = null,
    consecutive_failures = 0,
    updated_at = now()
  returning * into v_row;

  return v_row;
end;
$$;

-- RPC: owner unlinks WhatsApp session and wipes auth state
create or replace function public.unlink_wa_session(p_org_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session_id uuid;
begin
  if not public.is_org_owner(p_org_id) then
    raise exception 'Forbidden: owner only';
  end if;

  select id into v_session_id
  from public.wa_sessions
  where scope = 'org' and org_id = p_org_id;

  if v_session_id is not null then
    delete from public.wa_auth_state where session_id = v_session_id;
    update public.wa_sessions
    set status = 'unlinked',
        phone_masked = null,
        pairing_phone = null,
        pairing_code = null,
        qr_data = null,
        last_error = null,
        consecutive_failures = 0,
        updated_at = now()
    where id = v_session_id;
  end if;
end;
$$;

-- RPC: owner toggles kill switch / pause
create or replace function public.toggle_wa_kill_switch(p_org_id uuid, p_paused boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_org_owner(p_org_id) then
    raise exception 'Forbidden: owner only';
  end if;

  update public.wa_sessions
  set kill_switch = p_paused,
      status = case
        when p_paused and status = 'connected' then 'paused'
        when not p_paused and status = 'paused' then 'connected'
        else status
      end,
      consecutive_failures = case when not p_paused then 0 else consecutive_failures end,
      updated_at = now()
  where scope = 'org' and org_id = p_org_id;
end;
$$;

-- RPC: owner updates WhatsApp notification settings
create or replace function public.update_wa_session_settings(p_org_id uuid, p_settings jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_org_owner(p_org_id) then
    raise exception 'Forbidden: owner only';
  end if;

  update public.wa_sessions
  set settings = coalesce(settings, '{}'::jsonb) || coalesce(p_settings, '{}'::jsonb),
      updated_at = now()
  where scope = 'org' and org_id = p_org_id;
end;
$$;

-- RPC: gateway claims outbox jobs atomically using FOR UPDATE SKIP LOCKED
create or replace function public.claim_wa_outbox(p_gateway_id text, p_limit integer default 10)
returns setof public.wa_outbox
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  with picked as (
    select id
    from public.wa_outbox
    where status = 'queued'
      and next_attempt_at <= now()
    order by priority asc, created_at asc
    limit greatest(1, least(coalesce(p_limit, 10), 50))
    for update skip locked
  )
  update public.wa_outbox o
  set status = 'claimed',
      claimed_by = p_gateway_id,
      claimed_at = now(),
      updated_at = now()
  from picked
  where o.id = picked.id
  returning o.*;
end;
$$;

-- RPC: auto-delete message logs older than 30 days
create or replace function public.cleanup_old_wa_message_logs()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer;
begin
  delete from public.wa_message_log
  where created_at < now() - interval '30 days';
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.claim_wa_outbox(text, integer) from public;
revoke all on function public.cleanup_old_wa_message_logs() from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.claim_wa_outbox(text, integer) to service_role;
    grant execute on function public.cleanup_old_wa_message_logs() to service_role;
  end if;
end $$;

-- Part B: WebAuthn passkeys (platform authenticator) for owner & staff quick login

create table if not exists public.webauthn_credentials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  org_id uuid not null references public.organizations(id) on delete cascade,
  credential_id text not null unique,
  public_key text not null,
  sign_count bigint not null default 0,
  transports jsonb not null default '[]'::jsonb,
  device_label text not null default 'Phone',
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

create index if not exists idx_webauthn_creds_user on public.webauthn_credentials (user_id) where revoked_at is null;
create index if not exists idx_webauthn_creds_org on public.webauthn_credentials (org_id) where revoked_at is null;

alter table public.webauthn_credentials enable row level security;

drop policy if exists webauthn_creds_select on public.webauthn_credentials;
create policy webauthn_creds_select on public.webauthn_credentials
  for select to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.memberships m
      where m.user_id = auth.uid()
        and m.org_id = webauthn_credentials.org_id
        and m.role = 'owner'
        and m.active = true
    )
  );

grant select on public.webauthn_credentials to authenticated;

create table if not exists public.webauthn_challenges (
  id uuid primary key default gen_random_uuid(),
  challenge text not null unique,
  user_id uuid,
  org_id uuid,
  kind text not null check (kind in ('register', 'login')),
  expires_at timestamptz not null default (now() + interval '5 minutes'),
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_webauthn_challenges_exp on public.webauthn_challenges (expires_at);

alter table public.webauthn_challenges enable row level security;
-- No client policies on webauthn_challenges: Edge Functions access via service role only.


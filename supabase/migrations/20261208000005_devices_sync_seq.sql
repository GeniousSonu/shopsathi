-- Add sync_seq + bump trigger to public.devices so all 15 synced tables support keyset sync_pull
alter table public.devices
  add column if not exists sync_seq bigint default nextval('public.sync_seq_global');

update public.devices
  set sync_seq = nextval('public.sync_seq_global')
  where sync_seq is null;

alter table public.devices
  alter column sync_seq set not null;

create index if not exists idx_devices_sync_seq on public.devices (sync_seq);

drop trigger if exists trg_devices_sync_seq on public.devices;
create trigger trg_devices_sync_seq
  before insert or update on public.devices
  for each row execute function public.bump_sync_seq();


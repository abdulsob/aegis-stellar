create table if not exists public.aegis_webhooks (
  id bigint generated always as identity primary key,
  url text not null, target text not null default '*',
  created_at timestamptz not null default now(),
  unique(url,target));
alter table public.aegis_webhooks enable row level security;
grant select,insert,update,delete on public.aegis_webhooks to service_role;

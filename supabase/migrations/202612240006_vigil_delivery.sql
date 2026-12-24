create table if not exists public.aegis_delivery_subscriptions (
  id bigint generated always as identity primary key,
  sub_id text not null unique, channel text not null, target text not null,
  pool text not null default '*', min_severity text not null default 'medium',
  token_hash text not null, secret_enc text, active boolean not null default true,
  created_at timestamptz not null default now());
create table if not exists public.aegis_delivery_log (
  id bigint generated always as identity primary key,
  flag_id text not null, channel text not null, sub_id text,
  ok boolean not null, status int, note text,
  created_at timestamptz not null default now());
alter table public.aegis_delivery_subscriptions enable row level security;
alter table public.aegis_delivery_log enable row level security;
grant select,insert,update,delete on public.aegis_delivery_subscriptions to service_role;
grant select,insert,update,delete on public.aegis_delivery_log to service_role;

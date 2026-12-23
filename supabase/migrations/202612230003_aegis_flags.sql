-- Proactive flagging persistence (walletless watchlist + material-change flags).
create table if not exists aegis_watchlist(
  id uuid primary key default gen_random_uuid(), target text not null, label text,
  created_at timestamptz default now());
create table if not exists aegis_flags(
  id uuid primary key default gen_random_uuid(), flag_key text unique not null,
  target text not null, severity text not null, title text not null,
  what_changed text, evidence text, invalidation text, simulated boolean default false,
  created_at timestamptz default now());
create table if not exists aegis_snapshots(
  id uuid primary key default gen_random_uuid(), target text not null,
  snapshot jsonb not null, created_at timestamptz default now());
alter table aegis_watchlist enable row level security;
alter table aegis_flags enable row level security;
alter table aegis_snapshots enable row level security;
-- Public read of published flags; writes service-role only (no public policies).
create policy aegis_flags_public_read on aegis_flags for select using (true);

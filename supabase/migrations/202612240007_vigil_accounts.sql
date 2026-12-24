-- Vigil accounts (24 Dec 2026): email magic-link users save watchlist,
-- delivery subscriptions and flags; optional Stellar wallet link.
-- Apply to Vigil's OWN Supabase project only. Safe to re-run.
-- Also required in Supabase dashboard: Authentication -> URL Configuration
-- -> add redirect URLs https://vigil-stellar-abdulsobs-projects.vercel.app/**
-- and http://localhost:3000/** so magic links return to Vigil.
create table if not exists public.aegis_profiles (
  user_id uuid primary key, email text not null, wallet_address text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now());
create table if not exists public.aegis_account_items (
  id bigint generated always as identity primary key,
  user_id uuid not null, email text not null, kind text not null,
  target text not null, detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique(user_id, kind, target));
alter table public.aegis_delivery_subscriptions
  add column if not exists user_id uuid,
  add column if not exists user_email text;
alter table public.aegis_profiles enable row level security;
alter table public.aegis_account_items enable row level security;
grant select,insert,update,delete on public.aegis_profiles to service_role;
grant select,insert,update,delete on public.aegis_account_items to service_role;
create index if not exists idx_aegis_account_items_user
  on public.aegis_account_items(user_id, kind);

-- Flag persistence idempotency + auto-migration safety (23 Dec 2026).
-- Safe to apply whether or not 202612230003 was applied, and safe to re-run:
-- every statement is IF NOT EXISTS / guarded. Apply to Aegis's OWN Supabase
-- project only. Until applied, lib/flags.ts detects the missing
-- tables/columns/indexes, reports them in the persistence status field of
-- GET /api/flags, and falls back to the labelled in-memory feed.
create extension if not exists pgcrypto;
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
-- Idempotent upsert keys used by lib/flags.ts (on_conflict=target /
-- on_conflict=snapshot_key / on_conflict=flag_key).
alter table aegis_snapshots add column if not exists snapshot_key text;
create unique index if not exists aegis_watchlist_target_uidx on aegis_watchlist(target);
create unique index if not exists aegis_flags_flag_key_uidx on aegis_flags(flag_key);
-- Full (non-partial) unique index: PostgREST on_conflict needs it; NULL
-- snapshot_keys from pre-004 rows remain distinct and do not collide.
create unique index if not exists aegis_snapshots_snapshot_key_uidx
  on aegis_snapshots(snapshot_key);
create index if not exists idx_aegis_flags_created on aegis_flags(created_at desc);
create index if not exists idx_aegis_snapshots_target_created
  on aegis_snapshots(target, created_at desc);
alter table aegis_watchlist enable row level security;
alter table aegis_flags enable row level security;
alter table aegis_snapshots enable row level security;
-- Public read of published flags; writes service-role only (no public policies).
do $$ begin
  create policy aegis_flags_public_read on aegis_flags for select using (true);
exception when duplicate_object then null; end $$;

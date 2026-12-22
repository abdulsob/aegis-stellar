-- Aegis core storage. Apply to Aegis's OWN Supabase project (never Scout's).
create extension if not exists pgcrypto;
create table if not exists methodologies(
  id uuid primary key default gen_random_uuid(), version int not null unique,
  description text not null, created_at timestamptz not null default now());
create table if not exists protocols(
  id uuid primary key default gen_random_uuid(), name text not null unique,
  network text not null default 'Stellar Mainnet', created_at timestamptz not null default now());
create table if not exists pools(
  id uuid primary key default gen_random_uuid(),
  protocol_id uuid not null references protocols(id) on delete cascade,
  contract_id text not null unique, name text not null, status int, status_label text,
  oracle_id text, first_seen_at timestamptz not null default now(), last_seen_at timestamptz not null default now());
create table if not exists assessments(
  id uuid primary key default gen_random_uuid(), report_id text not null unique,
  report_hash text not null unique, mode text not null check(mode in ('live','replay','proposed')),
  verdict text not null check(verdict in ('PASS','WARN','FAIL')), policy_verdict text,
  methodology_id uuid references methodologies(id), focus_pool_id uuid references pools(id),
  published boolean not null default true, report jsonb not null,
  fetched_at timestamptz, created_at timestamptz not null default now());
create table if not exists observations(
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references assessments(id) on delete cascade,
  pool_id uuid references pools(id), asset text, kind text not null, data jsonb not null,
  observed_at timestamptz not null default now());
create table if not exists findings(
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references assessments(id) on delete cascade,
  finding_key text not null, severity text not null, classification text not null
    check(classification in ('observed','identified_exposure','simulated_consequence','verified_vulnerability')),
  text text not null, metrics jsonb);
create table if not exists scenarios(
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references assessments(id) on delete cascade,
  name text not null, assumptions jsonb not null, metrics jsonb not null);
create table if not exists safeguards(
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references assessments(id) on delete cascade,
  action text not null, revised_config jsonb, implemented boolean);
create table if not exists verifications(
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references assessments(id) on delete cascade,
  before_verdict text, after_verdict text, before_metrics jsonb, after_metrics jsonb,
  created_at timestamptz not null default now());
create table if not exists evidence(
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references assessments(id) on delete cascade,
  report_hash text not null, soroban_network text not null default 'testnet',
  contract_id text, tx_hash text, recorded_at timestamptz);
create index if not exists idx_pools_protocol on pools(protocol_id);
create index if not exists idx_assessments_created on assessments(created_at desc);
create index if not exists idx_assessments_pool on assessments(focus_pool_id,created_at desc);
create index if not exists idx_observations_assessment on observations(assessment_id);
create index if not exists idx_findings_assessment on findings(assessment_id,severity);
create index if not exists idx_evidence_hash on evidence(report_hash);
-- RLS: public read of published assessments + related rows; writes service-role only.
alter table methodologies enable row level security;
alter table protocols enable row level security;
alter table pools enable row level security;
alter table assessments enable row level security;
alter table observations enable row level security;
alter table findings enable row level security;
alter table scenarios enable row level security;
alter table safeguards enable row level security;
alter table verifications enable row level security;
alter table evidence enable row level security;
create policy "public read methodologies" on methodologies for select using (true);
create policy "public read protocols" on protocols for select using (true);
create policy "public read pools" on pools for select using (true);
create policy "public read published assessments" on assessments for select using (published);
create policy "public read observations of published" on observations for select
  using (exists(select 1 from assessments a where a.id=assessment_id and a.published));
create policy "public read findings of published" on findings for select
  using (exists(select 1 from assessments a where a.id=assessment_id and a.published));
create policy "public read scenarios of published" on scenarios for select
  using (exists(select 1 from assessments a where a.id=assessment_id and a.published));
create policy "public read safeguards of published" on safeguards for select
  using (exists(select 1 from assessments a where a.id=assessment_id and a.published));
create policy "public read verifications of published" on verifications for select
  using (exists(select 1 from assessments a where a.id=assessment_id and a.published));
create policy "public read evidence of published" on evidence for select
  using (exists(select 1 from assessments a where a.id=assessment_id and a.published));
-- No insert/update/delete policies for anon/authenticated: service role bypasses RLS.
insert into methodologies(version,description) values
 (1,'Aegis methodology v1: VWAP capture, extraction capped by borrowing liquidity, liquidation exit, deviation guard.')
 on conflict(version) do nothing;
insert into protocols(name) values ('Blend') on conflict(name) do nothing;

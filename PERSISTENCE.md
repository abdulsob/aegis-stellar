# Flag persistence — status and blocker

Code state (23 Dec 2026): flag/watchlist/snapshot persistence in
`lib/flags.ts` is migration-safe and idempotent.

- Writes are upserts (`on_conflict=flag_key` / `target` / `snapshot_key`,
  `resolution=merge-duplicates`). Before migration `202612230004` is applied,
  the code falls back to an existence-checked insert and drops the
  `snapshot_key` column on schema-mismatch, so re-running a recheck does not
  duplicate flags or watchlist entries.
- Reads (`GET /api/flags`, and at the start of every recheck) merge persisted
  flags, watchlist and the latest snapshot per target, so baselines survive
  restarts when the tables exist.
- Missing tables are detected from PostgREST/Postgres errors
  (`PGRST205`/`42P01` = table missing, `PGRST204`/`42703` = column missing,
  401/403 = unauthorized) and reported — never thrown into flagging. The
  status is exposed as the `persistence` field of `GET /api/flags` and of the
  recheck response: `{configured, backend, tables, lastError, migration,
  blocker}`. The labelled in-memory feed always works as fallback;
  calculations and flagging never depend on storage success.

## Blocker (cannot be cleared from this lane)

The migrations have **not been applied** by this change: this lane has no
Supabase credentials (no `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY`, no
database connection string, no Supabase CLI access), and secrets must not be
invented or pasted into code. Whether `202612230003` is already applied to
the production Aegis Supabase project is therefore **unverified from here** —
check the `persistence` field of the deployed `GET /api/flags`: `tables`
shows `ok`, `ok-pre-202612230004`, `missing`, or `unauthorized` per table.

## To apply (operator, Aegis's own Supabase project — never Scout's)

1. In the Supabase SQL editor (or `supabase db push` with the project
   linked), run, in order:
   - `supabase/migrations/202612230003_aegis_flags.sql`
   - `supabase/migrations/202612230004_aegis_flags_idempotent.sql`
   `202612230004` is re-runnable and also creates the tables if `003` was
   never applied, so applying `004` alone is sufficient for flags.
2. Ensure the deployment environment has `SUPABASE_URL` and
   `SUPABASE_SERVICE_ROLE_KEY` for the Aegis project (server-side only).
3. Verify: `GET /api/flags` → `persistence.tables` all `ok` and
   `persistence.blocker` null; then `POST /api/flags/recheck` twice and
   confirm no duplicate `flag_key`/`target` rows:

   ```sql
   select flag_key, count(*) from aegis_flags group by 1 having count(*) > 1;
   select target, count(*) from aegis_watchlist group by 1 having count(*) > 1;
   select target, max(created_at) from aegis_snapshots group by 1;
   ```

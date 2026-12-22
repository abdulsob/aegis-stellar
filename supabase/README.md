# Aegis Supabase storage
Aegis needs its OWN Supabase project (free tier, $0). Never use Scout (product)'s project.
Apply migrations in order in the SQL editor or Supabase CLI:
`supabase/migrations/202612220001_aegis_core.sql`, then `..._aegis_storage.sql`.
Set server env (never commit): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
Without them the app runs with a clearly labelled in-memory/JSON repository;
assessments still compute and persistence status is reported honestly.

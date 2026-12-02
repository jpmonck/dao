-- The minimum a stock Postgres needs in order to play the part Supabase plays.
--
-- Supabase projects arrive with these already in place: an `auth` schema, an
-- `auth.users` table that foreign keys point at, and `auth.uid()` reading the
-- caller's subject out of `request.jwt.claims`. A bare Postgres has none of it,
-- so the migration set fails at its first foreign key and the schema is never
-- actually exercised anywhere except a real project.
--
-- This shim is test scaffolding, not production: it is applied to a throwaway
-- database by scripts/db/schema-check.ts. It deliberately mirrors Supabase's
-- own definition — `current_setting('request.jwt.claims', true)` — so a policy
-- that works here works there, and the tests set claims the way PostgREST does.

CREATE SCHEMA IF NOT EXISTS auth;

CREATE TABLE IF NOT EXISTS auth.users (
  id                  UUID PRIMARY KEY,
  email               TEXT,
  raw_user_meta_data  JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION auth.uid()
RETURNS UUID
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(
    current_setting('request.jwt.claims', true)::json ->> 'sub',
    ''
  )::uuid;
$$;

CREATE OR REPLACE FUNCTION auth.role()
RETURNS TEXT
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(
    NULLIF(current_setting('request.jwt.claims', true)::json ->> 'role', ''),
    current_user
  );
$$;

-- The roles PostgREST connects as. `anon` is a request with no session;
-- `authenticated` has one. RLS is what separates them, so the tests must be
-- able to assume exactly these roles.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
  END IF;
END;
$$;

GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
GRANT SELECT ON auth.users TO authenticated, service_role;

-- Supabase hands these out in the `public` schema before the app's own
-- migrations run: PostgREST needs them to reach a table at all, and RLS — not a
-- missing GRANT — is what must decide who may read what. Without this the tests
-- would "pass" by permission error and prove nothing about the policies.
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;

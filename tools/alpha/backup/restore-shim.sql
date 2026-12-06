-- Le parti di Supabase che il dump degli schemi applicativi presuppone, ridotte all'essenziale per un PostgreSQL locale
-- isolato: ruoli, auth.uid()/role()/jwt(), le tabelle di Auth e Storage (colonne aggiunte dal CSV del backup),
-- pgcrypto in extensions e gli schemi cron/net. Nessun dato qui.
do $$ declare r text; begin
  foreach r in array array['anon','authenticated','service_role','authenticator','supabase_admin','supabase_auth_admin',
    'supabase_storage_admin','dashboard_user','pgbouncer','supabase_realtime_admin','supabase_replication_admin',
    'supabase_read_only_user','supabase_functions_admin','supabase_etl_admin','pgsodium_keyholder','pgsodium_keyiduser','pgsodium_keymaker'] loop
    if not exists (select 1 from pg_roles where rolname=r) then execute format('create role %I nologin', r); end if;
  end loop; end $$;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.role() returns text language sql stable as $$ select nullif(current_setting('request.jwt.claim.role', true), '') $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.email() returns text language sql stable as $$ select nullif(current_setting('request.jwt.claim.email', true), '') $$;
create table auth.users (id uuid primary key);
create table auth.identities (id uuid primary key, user_id uuid references auth.users(id));
create schema storage;
create table storage.buckets (id text primary key);
create table storage.objects (id uuid primary key, bucket_id text references storage.buckets(id));
create function storage.foldername(name text) returns text[] language sql as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
create function storage.filename(name text) returns text language sql as $$ select (string_to_array(name, '/'))[array_length(string_to_array(name, '/'), 1)] $$;
create function storage.extension(name text) returns text language sql as $$ select reverse(split_part(reverse(name), '.', 1)) $$;
create schema extensions;
create extension pgcrypto schema extensions;
create schema cron;
create table cron.job (jobid serial, jobname text, command text, schedule text);
create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ select 1::bigint $$;
create function cron.unschedule(a text) returns bool language sql as $$ select true $$;
create schema net;
create function net.http_post(url text, headers jsonb default '{}', body jsonb default '{}', timeout_milliseconds int default 5000)
  returns bigint language sql as $$ select 1::bigint $$;
grant usage on schema auth, storage, extensions to anon, authenticated, service_role;

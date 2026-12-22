# Da includere (source): un PostgreSQL usa e getta per le prove sugli account storici.
# - Cartella privata, nessuna porta di rete: solo un socket leggibile dal tuo utente. Cancellato alla fine.
# - Come su Supabase, «postgres» NON è superutente: se una migrazione chiede troppo, si vede qui.
# - Niente esce: cron e net sono finti. I programmi si registrano senza partire, le chiamate web si contano soltanto.
export LC_ALL=en_US.UTF-8; umask 077
PG=${PG_BIN:-/usr/local/opt/postgresql@17/bin}; [ -x "$PG/initdb" ] || PG=$(dirname "$(command -v initdb)")
die() { echo "STOP: $*" >&2; exit 1; }
WORK=$(mktemp -d "${TMPDIR:-/tmp}/quadriamo-storico.XXXXXX"); SOCK=$(mktemp -d /tmp/qst.XXXXXX)
cleanup() { "$PG/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$WORK" "$SOCK"; }
trap cleanup EXIT
start_server() {
  "$PG/initdb" -D "$WORK/data" -U supabase_admin --auth=trust -E UTF8 --locale=C >/dev/null
  # log_min_messages=panic: nemmeno un errore può scrivere dati nel registro del server
  "$PG/pg_ctl" -D "$WORK/data" -l "$WORK/server.log" -w -o "-c listen_addresses='' -c unix_socket_directories='$SOCK' -c log_min_messages=panic -c log_min_error_statement=panic" start >/dev/null || die "il PostgreSQL locale non parte"
  export PGHOST=$SOCK PGUSER=supabase_admin PGDATABASE=postgres PGPORT=5432
  unset PGPASSWORD PGSSLMODE PGSSLROOTCERT
  sql -c "create role postgres login createrole createdb bypassrls nosuperuser"
}
sql() { "$PG/psql" -X -q -At -v ON_ERROR_STOP=1 "$@"; }
owner() { PGUSER=postgres sql "$@"; }          # come lo esegue Carlo nell'SQL Editor
new_db() { "$PG/createdb" -O postgres "$1"; export PGDATABASE=$1; }
# Le parti di Supabase attorno ai nostri schemi, poi i permessi che «postgres» ha davvero su Supabase.
supabase_parts() {
  sql -f "$ROOT/tools/alpha/backup/restore-shim.sql" >/dev/null
  sql >/dev/null <<'SQL'
alter table cron.job add column if not exists active boolean default true;
create or replace function cron.schedule(a text, b text, c text) returns bigint language plpgsql as $$ declare n bigint; begin
  delete from cron.job where jobname = a; insert into cron.job(jobname, schedule, command) values (a, b, c) returning jobid into n; return n; end $$;
create or replace function cron.unschedule(a text) returns bool language sql as $$ delete from cron.job where jobname = a returning true $$;
create or replace function cron.unschedule(a bigint) returns bool language sql as $$ delete from cron.job where jobid = a returning true $$;
create or replace function cron.alter_job(job_id bigint, schedule text default null) returns void language sql as $$ select $$;
create table net.chiamate (at timestamptz default now());
create or replace function net.http_post(url text, headers jsonb default '{}', body jsonb default '{}', timeout_milliseconds int default 5000)
  returns bigint language sql as $$ insert into net.chiamate default values; select 1::bigint $$;
alter table storage.objects enable row level security;
-- i programmi veri non sono nella copia (contengono un segreto): questo ha solo la forma che serve a 0029 e 0030
select cron.schedule('quadriamo-morning-spend', '30 5 * * *', $c$ select net.http_post(url := 'https://locale.invalid/functions/v1/send-push',
  headers := '{"Content-Type":"application/json","x-cron-secret":"finto"}', body := '{"mode":"morning"}') $c$);
SQL
}
supabase_grants() {
  sql -c "grant usage, create on schema auth, storage to postgres; grant usage on schema cron, net, extensions to postgres;
    grant all on all tables in schema auth, storage, cron, net to postgres; grant usage on all sequences in schema cron, net to postgres;
    grant execute on all functions in schema auth, storage, cron, net to postgres" >/dev/null
}

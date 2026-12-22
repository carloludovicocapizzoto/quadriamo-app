#!/usr/bin/env bash
# Prova generale con dati SINTETICI: un «Alpha finto» locale (stesse migrazioni 001–006), poi backup.sh e
# restore-test.sh esattamente come sul cloud. Controlla anche che password e token finti NON finiscano nel backup.
# Tutto resta in una cartella temporanea privata e viene cancellato alla fine.
set -euo pipefail
umask 077
export LC_ALL=en_US.UTF-8   # macOS: PostgreSQL non parte senza una lingua valida
PG=${PG_BIN:-/usr/local/opt/postgresql@17/bin}
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/../../.." && pwd)
MIG="$ROOT/supabase/alpha-clean-start/supabase/migrations"
W=$(mktemp -d "${TMPDIR:-/tmp}/quadriamo-prova-backup.XXXXXX"); chmod 700 "$W"
S=$(mktemp -d /tmp/qpb.XXXXXX); chmod 700 "$S"   # socket: macOS accetta solo percorsi corti
trap '"$PG/pg_ctl" -D "$W/src" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$W" "$S"' EXIT
"$PG/initdb" -D "$W/src" -U postgres --auth=trust -E UTF8 --locale=C >/dev/null
"$PG/pg_ctl" -D "$W/src" -l "$W/src.log" -w -o "-c listen_addresses='' -c unix_socket_directories='$S' -p 55432" start >/dev/null || { tail -5 "$W/src.log" >&2; exit 1; }
export PGHOST="$S" PGPORT=55432 PGUSER=postgres PGDATABASE=postgres
q() { "$PG/psql" -X -q -At -v ON_ERROR_STOP=1 "$@"; }

# Supabase finto, come nelle prove del repository, più le colonne segrete vere di Auth (devono restare fuori dal backup)
q -f "$ROOT/tests/db/supabase.sql" >/dev/null
q -c "create role authenticator;
  alter table auth.users add column encrypted_password text, add column recovery_token text, add column phone text, add column aud text, add column role text;
  create table auth.identities (id uuid primary key, user_id uuid references auth.users(id), provider text, provider_id text, email text, identity_data jsonb, created_at timestamptz default now());
  alter table storage.objects drop column id, add column id uuid primary key default gen_random_uuid(), add column owner uuid, add column metadata jsonb;
  grant usage on schema storage to anon,authenticated; grant select on storage.buckets to anon,authenticated;
  grant select,insert,update,delete on storage.objects to anon,authenticated;
  create schema supabase_migrations; create table supabase_migrations.schema_migrations (version text primary key, statements text[], name text);" >/dev/null
for f in $(ls "$MIG" | grep -E '^2026102000.*\.sql$' | sort); do
  [ "${f:0:12}" = "202610200006" ] && q -c "alter table storage.buckets enable row level security" >/dev/null
  sed -E 's/^create extension if not exists pg_cron with schema extensions;[[:space:]]*$//' "$MIG/$f" | q -f - >/dev/null
  n=${f#*_}; q -c "insert into supabase_migrations.schema_migrations(version,name) values ('${f%%_*}','${n%.sql}')" >/dev/null
done
A=50000000-0000-4000-8000-00000000000a; B=50000000-0000-4000-8000-00000000000b
q -c "insert into auth.users(id,email,aud,role,encrypted_password,recovery_token,phone,raw_user_meta_data)
  values ('$A','a@synthetic.invalid','authenticated','authenticated','SEGRETO-PASSWORD-FINTA','SEGRETO-TOKEN-FINTO','+390000000','{\"nota\":\"SEGRETO-META\"}'),
         ('$B','b@synthetic.invalid','authenticated','authenticated','SEGRETO-PASSWORD-FINTA','SEGRETO-TOKEN-FINTO',null,'{}');
  insert into auth.identities values ('$A','$A','email','$A','a@synthetic.invalid','{\"sub\":\"SEGRETO-IDENTITY\"}',now());
  insert into storage.buckets(id,name,public) values ('avatars','avatars',false) on conflict (id) do nothing;
  insert into storage.objects(bucket_id,name,owner,metadata) values ('avatars','$A/avatar.webp','$A','{\"size\":1234}');" >/dev/null
doc='{"version":1,"settings":{"schema":5,"buckets":[],"categories":[],"events":[]},"transactions":[{"id":"t1","amount":12.5}]}'
for u in $A $B; do
  q -c "set role authenticated; set test.uid='$u'; set test.role='authenticated';
        select public.qsync_write_v2('0', gen_random_uuid(), '$doc');" >/dev/null
done

# chiave di prova (non quella vera) e backup/ripristino con gli script veri
age-keygen -o "$W/chiave-prova.txt" 2>/dev/null; age-keygen -y "$W/chiave-prova.txt" > "$W/chiave-prova.pub"
"$HERE/backup.sh" --ref aaaaaaaaaaaaaaaaaaaa --local "$S" --port 55432 --key-pub "$W/chiave-prova.pub" --out "$W/backup"
BK=$(ls -d "$W"/backup/alpha-*)
if grep -rqa "SEGRETO" "$BK"; then echo "STOP: testo in chiaro nei file del backup" >&2; exit 1; fi
for f in "$BK"/*.age; do if age -d -i "$W/chiave-prova.txt" "$f" | grep -qa "SEGRETO"; then echo "STOP: un segreto finto è finito in $(basename "$f")" >&2; exit 1; fi; done
echo "OK: nessuna password, token o metadato libero nel backup" >&2
grep -E '^rows\.' "$BK/MANIFEST.txt" >&2
"$HERE/restore-test.sh" "$BK" "$W/chiave-prova.txt"
# controprove: un manifest alterato e un file cifrato alterato devono essere RIFIUTATI
cp -R "$BK" "$W/manomesso1"; sed -i '' -E 's/^(rows\.auth\.users=)[0-9]+/\199/' "$W/manomesso1/MANIFEST.txt"
if "$HERE/restore-test.sh" "$W/manomesso1" "$W/chiave-prova.txt" >/dev/null 2>&1; then echo "STOP: un manifest alterato è passato" >&2; exit 1; fi
cp -R "$BK" "$W/manomesso2"; printf 'x' >> "$W/manomesso2/db.dump.age"
if "$HERE/restore-test.sh" "$W/manomesso2" "$W/chiave-prova.txt" >/dev/null 2>&1; then echo "STOP: un file cifrato alterato è passato" >&2; exit 1; fi
echo "OK: manifest e file alterati vengono rifiutati" >&2
echo "PROVA GENERALE OK" >&2

# Migrazione 007 sullo stesso Alpha finto, con lo script vero (se presente)
A7="$ROOT/tools/alpha/release/apply-007.sh"
if [ -x "$A7" ]; then
  q -c "create schema if not exists cron; create table if not exists cron.job (jobid serial, jobname text, command text, schedule text);
    insert into cron.job(jobname) select 'quadriamo_alpha_maintenance' where not exists (select 1 from cron.job where jobname='quadriamo_alpha_maintenance');
    insert into alpha_http.gateway_key(secret) select extensions.gen_random_bytes(32) where not exists (select 1 from alpha_http.gateway_key)" >/dev/null
  # tutto o niente: se la riga di storia non entra, la 007 non deve lasciare tracce
  q -c "insert into supabase_migrations.schema_migrations(version,name) values ('20261205000700','occupata')" >/dev/null
  if "$A7" --ref aaaaaaaaaaaaaaaaaaaa --local "$S" --port 55432 >/dev/null 2>&1; then echo "STOP: 007 partita con storia inattesa" >&2; exit 1; fi
  q -c "delete from supabase_migrations.schema_migrations where version='20261205000700'" >/dev/null
  { echo "\\set ON_ERROR_STOP 1"; sed '$d' "$ROOT/supabase/alpha-clean-start/supabase/migrations/20261205000700_portfolio_ledger_writer_compat.sql"
    echo "insert into supabase_migrations.schema_migrations(version,name) values ('20261020000100','duplicata');"; echo "commit;"; } | q -f - >/dev/null 2>&1 || true
  [ "$(q -c "select count(*) from pg_attribute where attrelid='qsync_private.heads'::regclass and attname='portfolio_schema'")" = 0 ] \
    || { echo "STOP: una 007 fallita ha lasciato modifiche" >&2; exit 1; }
  echo "OK: una 007 fallita non lascia tracce" >&2
  "$A7" --ref aaaaaaaaaaaaaaaaaaaa --local "$S" --port 55432
  echo "PROVA 007 OK" >&2
fi

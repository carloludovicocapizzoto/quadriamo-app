#!/usr/bin/env bash
# Prova con dati FINTI della copia automatica: database com'è oggi in produzione (0001–0034 senza 0032), copia, ripristino,
# conservazione, copia sospetta e copia fallita. Non tocca portachiavi, launchd, copie vere o rete.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/../.." && pwd); . "$HERE/server.sh"
start_server; sql -c "alter database postgres owner to postgres"
sql -f "$ROOT/tests/db/supabase.sql" >/dev/null
sql >/dev/null <<'SQL'
create role authenticator;
alter table auth.users add column aud text, add column role text, add column encrypted_password text;
create table auth.identities (id uuid primary key, user_id uuid references auth.users(id) on delete cascade, provider text, provider_id text, email text);
alter table storage.objects drop column id, add column id uuid primary key default gen_random_uuid(), add column owner uuid, add column metadata jsonb;
grant usage on schema public, auth, storage to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on functions to anon, authenticated, service_role;
drop function net.http_post(text, jsonb, jsonb, int);
create function net.http_post(url text, headers jsonb default '{}', body jsonb default '{}', timeout_milliseconds int default 5000) returns bigint language sql as $$ select 1::bigint $$;
SQL
supabase_grants; sql -c "grant create on schema public to postgres; alter table storage.objects owner to postgres; alter table storage.buckets owner to postgres; alter table auth.users owner to postgres; grant usage on schema auth,storage,cron,net to postgres"
for f in "$ROOT"/supabase/migrations/00*.sql; do case $f in */0032*) ;; *) owner -f "$f" >/dev/null 2>"$WORK/err" || { cat "$WORK/err" >&2; die "$f"; };; esac; done
sql -c "insert into auth.users(id,email,encrypted_password) values ('10000000-0000-4000-8000-000000000001','persona@synthetic.invalid','SEGRETO-FINTO')" >/dev/null
export QUADRIAMO_BACKUP=$WORK/cassaforte QUADRIAMO_FINTO=$SOCK; S=$QUADRIAMO_BACKUP; mkdir "$S"
age-keygen -o "$S/chiave-privata.txt" 2>/dev/null; age-keygen -y "$S/chiave-privata.txt" > "$S/chiave-pubblica.txt"
B="$HERE/backup-automatico.sh"; P="$S/programma/backup-automatico.sh"
n() { ls -d "$S"/automatiche/storico-*Z | wc -l | tr -d ' '; }
ok() { echo "  ✓ $1"; }
/bin/bash "$B" attiva >"$WORK/out" 2>&1 || { cat "$WORK/out"; die "attiva"; }
grep -q "esito=OK" "$S"/automatiche/*/RIPRISTINO-*.txt || die "ripristino"; ok "copia e ripristino identico"
! grep -rqa "synthetic.invalid\|SEGRETO" "$S/automatiche" || die "dati in chiaro"
for f in "$S"/automatiche/*/*.age; do ! age -d -i "$S/chiave-privata.txt" "$f" | grep -qa SEGRETO-FINTO || die "password nella copia"; done; ok "niente in chiaro, nessuna password dentro"
/bin/bash "$P" programmata; [ "$(n)" = 1 ] || die "doppione"; ok "una copia al giorno, non di più"
ONE=$(ls -d "$S"/automatiche/storico-*Z)
for i in 01 02 03 04 05 06 07 08 09; do cp -R "$ONE" "$S/automatiche/storico-202601${i}T100000Z"; touch -t "202601${i}1100" "$S/automatiche/storico-202601${i}T100000Z/MANIFEST.txt"; done
mkdir "$S/storico-20250101T000000Z"; touch -t 202501010000 "$S/storico-20250101T000000Z"
sleep 1; /bin/bash "$P" ora >/dev/null 2>&1; [ "$(n)" = 7 ] || die "conservazione: $(n)"; [ -d "$S/storico-20250101T000000Z" ] || die "toccata una copia manuale"
[ -d "$ONE" ] || die "tolta una copia recente"; ok "tolte solo le vecchie, restano le ultime 7 e quelle fatte a mano"
L=$(ls -d "$S"/automatiche/storico-*Z | tail -1); head -c 20000000 /dev/zero >> "$L/db.dump.age"; cp -R "$ONE" "$S/automatiche/storico-20260110T100000Z"; touch -t 202601101100 "$S/automatiche/storico-20260110T100000Z/MANIFEST.txt"
C=$(n); sleep 1; /bin/bash "$P" ora >/dev/null 2>&1; [ "$(n)" = $((C + 1)) ] || die "cancellato dopo una copia sospetta"; grep -q "molto più piccola" "$S/registro.txt" || die "nessun avviso"; ok "copia sospetta: avvisa e non cancella"
for d in "$S"/automatiche/*/MANIFEST.txt; do touch -t 202601010000 "$d"; done
C=$(n); "$PG/pg_ctl" -D "$WORK/data" -m fast stop >/dev/null
if /bin/bash "$P" programmata >/dev/null 2>&1; then die "una copia fallita sembra riuscita"; fi
[ "$(n)" = "$C" ] || die "la copia fallita ha cambiato le altre"; grep -q "non è riuscita" "$S/registro.txt" || die "nessun avviso"; ok "database spento: avvisa e tiene tutte le copie"
echo "Copia automatica: tutto a posto"

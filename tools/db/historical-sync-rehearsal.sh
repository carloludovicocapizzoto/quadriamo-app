#!/bin/bash
# Prova della 0033 su un Postgres vero e temporaneo (serve postgres 17 installato), senza rete e con dati finti:
# schema come in produzione il 22/12/2026 (senza 0029 e 0030), 40 account, app vecchia e nuova che salvano insieme.
# Uso, dalla cartella del progetto: bash tools/db/historical-sync-rehearsal.sh
set -e
S=$(mktemp -d /tmp/qsync.XXXX); mkdir $S/pg; D=$S/pg/data; P=55439; export PGHOST=$S/pg PGPORT=$P PGUSER=postgres PGDATABASE=postgres LC_ALL=C
initdb -D $D -U postgres -A trust --locale=C -E UTF8 >/dev/null
pg_ctl -D $D -o "-p $P -k $S/pg -c listen_addresses=''" -l $S/pg/log -w start >/dev/null
trap "pg_ctl -D $D -m immediate stop >/dev/null; rm -rf $S" EXIT
q(){ psql -XqAt -v ON_ERROR_STOP=1 "$@"; }
q -c 'select version()'
q -f tests/db/supabase.sql
q -c "grant usage on schema public,auth to anon,authenticated,service_role; alter default privileges in schema public grant all on tables to anon,authenticated,service_role; alter default privileges in schema public grant all on functions to anon,authenticated,service_role;"
for f in supabase/migrations/*.sql; do case $f in *0029*|*0030*|*0031*|*0032*|*0033*) ;; *) q -f $f >/dev/null 2>$S/pg/err || { echo "$f"; cat $S/pg/err; exit 1; };; esac; done
DOC="jsonb_build_object('version',1,'settings',jsonb_build_object('schema',5,'buckets','[]'::jsonb,'categories','[]'::jsonb,'events','[]'::jsonb),'transactions',jsonb_build_array(jsonb_build_object('id','x')))"
q -c "insert into auth.users(id,email) select ('00000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,i||'@synthetic.invalid' from generate_series(1,40) i"
q -c "insert into public.user_data(user_id,data) select id,$DOC from auth.users"
B=$(q -c "select md5(string_agg(user_id::text||data::text||updated_at::text,',' order by user_id)) from public.user_data")
q -f supabase/migrations/0031_revisioned_sync.sql; q -f supabase/checks/0033_historical_preflight.sql
q -f supabase/migrations/0033_historical_accounts_sync.sql; q -f supabase/checks/0033_historical_verify.sql
A=$(q -c "select md5(string_agg(user_id::text||data::text||updated_at::text,',' order by user_id)) from public.user_data")
[ "$A" = "$B" ] || { echo "DOCUMENTI CAMBIATI"; exit 1; }; echo "documenti identici prima e dopo"
# 40 account: la vecchia e la nuova app salvano nello stesso momento
one(){ U=$(printf '00000000-0000-4000-8000-%012d' $1)
 OP=$(python3 -c "import time,os;t=int(time.time()*1000);b=bytearray(t.to_bytes(6,'big')+os.urandom(10));b[6]=b[6]&15|112;b[8]=b[8]&63|128;import uuid;print(uuid.UUID(bytes=bytes(b)))")
 H="set role authenticated; set test.uid='$U'; set test.role='authenticated';"
 psql -XqAt -c "$H begin; insert into public.user_data(user_id,data) values('$U',jsonb_set($DOC,'{transactions,0,id}','\"vecchia\"')) on conflict(user_id) do update set data=excluded.data,user_id=excluded.user_id; select pg_sleep(0.05); commit;" >$S/pg/o$1 2>&1 &
 psql -XqAt -c "$H select public.qsync_write_v2('1','$OP',jsonb_set($DOC,'{transactions,0,id}','\"nuova\"')::text)->>'status'" >$S/pg/n$1 2>&1 & wait; }
for i in $(seq 1 40); do one $i & [ $((i%8)) = 0 ] && wait; done; wait
OK=0; OLD=0; NEW=0
for i in $(seq 1 40); do U=$(printf '00000000-0000-4000-8000-%012d' $i)
 V=$(q -c "select (data#>>'{transactions,0,id}')||'/'||h.protected||'/'||h.revision from public.user_data join qsync_private.heads h using(user_id) where user_id='$U'")
 if grep -q conflict $S/pg/n$i && [ "$V" = vecchia/false/2 ]; then OLD=$((OLD+1)); elif grep -q applied $S/pg/n$i && grep -q QSYNC_UPGRADE_REQUIRED $S/pg/o$i && [ "$V" = nuova/true/2 ]; then NEW=$((NEW+1)); else BAD=1; echo "ANOMALIA $i $V"; cat $S/pg/n$i $S/pg/o$i; fi; done
echo "simultanee: vince la vecchia $OLD, vince la nuova $NEW, su 40"
q -c "select count(*) from qsync_private.legacy_copies"
q -f supabase/checks/0033_historical_verify.sql
q -c "set role authenticated; set test.uid='00000000-0000-4000-8000-000000000001'; select public.delete_my_account()"
LEFT=$(q -c "select (select count(*) from public.user_data where user_id='00000000-0000-4000-8000-000000000001')+(select count(*) from qsync_private.heads where user_id='00000000-0000-4000-8000-000000000001')")
[ "$LEFT" = 0 ] || { echo "eliminazione incompleta"; exit 1; }
[ -z "$BAD" ] || exit 1
echo "TUTTO A POSTO"

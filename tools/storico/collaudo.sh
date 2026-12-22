#!/usr/bin/env bash
# Collaudo degli account storici su una copia ripristinata in locale. Il database vero non viene mai contattato.
#
#   tools/storico/collaudo.sh <cartella-della-copia> <chiave-privata-age>
#
# 1. ripristina la copia in un PostgreSQL usa e getta, senza rete, e controlla che sia identica all'originale;
# 2. esegue 0029 → 0030 → 0031 → controlli → 0033 → controlli, come farà Carlo, con «postgres» non superutente;
# 3. confronta ogni tabella e ogni documento prima e dopo;
# 4. prova app online oggi (codice di main) e app nuova sugli stessi account: sincronizzazione, offline, copie, investimenti;
# 5. prova il ritorno indietro: app vecchia, singolo account, migrazione che fallisce a metà, ripristino completo.
# A video e nel rapporto ci sono solo numeri ed esiti. Alla fine il database locale viene cancellato.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/../.." && pwd)
. "$HERE/server.sh"
BK=${1:?cartella della copia}; KEY=${2:?chiave privata age}; OLD_REF=${OLD_REF:-9ce3af1}   # il codice online il 22/12/2026
[ -f "$BK/MANIFEST.txt" ] || die "copia non trovata"
(cd "$BK" && shasum -a 256 -c SHA256SUMS >/dev/null) || die "un file della copia è stato alterato"
REPORT="$BK/COLLAUDO-$(date -u +%Y%m%dT%H%M%SZ).txt"; M=$ROOT/supabase/migrations C=$ROOT/supabase/checks
say() { echo "$*" | tee -a "$REPORT"; }
quiet() { "$@" >/dev/null 2>"$WORK/err" || { grep -oE 'QSYNC_[A-Z_]+|permission denied for [a-z ]+|(relation|function|column|schema|role) .{0,80} does not exist|must be [a-z ]+' "$WORK/err" | head -3 >&2; return 1; }; }
dec() { age -d -i "$KEY" "$BK/$1"; }
echo "# Collaudo account storici — solo numeri ed esiti, nessun dato personale" > "$REPORT"
say "codice nuovo: $(git -C "$ROOT" rev-parse --short HEAD)$(git -C "$ROOT" diff --quiet HEAD -- src supabase || echo ' + modifiche') · app online: $OLD_REF"

restore() {   # nuovo database dalla copia, tutto in memoria tranne i file di PostgreSQL nella cartella privata
  new_db "$1"; supabase_parts
  local t head c
  for t in auth.users auth.identities storage.buckets storage.objects; do
    head=$(dec "$t.csv.age" | sed -n 1p)
    for c in ${head//,/ }; do sql -c "alter table $t add column if not exists \"${c//\"/}\" text" >/dev/null 2>&1; done
    dec "$t.csv.age" | sql -c "copy $t ($head) from stdin with (format csv, header)" 2>/dev/null || die "$t non si ripristina"
  done
  sql -c "drop schema public cascade" 2>/dev/null
  dec db.dump.age | "$PG/pg_restore" -d "$1" --single-transaction --exit-on-error 2>"$WORK/err" || { quiet false || true; die "la copia non si ripristina"; }
  supabase_grants
}
catalog() { sql -f "$ROOT/tools/alpha/backup/catalog.sql" | grep -E '^(hash|rows)\.' | sort; }
# impronta delle righe di ogni tabella, sulle colonne che c'erano prima
snapshot() { sql >/dev/null <<'SQL'
create schema prova;
create table prova.prima as select user_id, data, updated_at from public.user_data;
create table prova.tabelle (t text, cols text, n bigint, h text);
do $$ declare r record; begin
  for r in select format('%I.%I', table_schema, table_name) t, string_agg(quote_ident(column_name), ',' order by ordinal_position) c
    from information_schema.columns join information_schema.tables using (table_schema, table_name)
    where table_schema = 'public' and table_type = 'BASE TABLE' group by 1 loop
    execute format('insert into prova.tabelle select %L, %L, count(*), md5(coalesce(string_agg(md5(row(%s)::text), '','' order by md5(row(%s)::text)), '''')) from %s', r.t, r.c, r.c, r.c, r.t);
  end loop; end $$;
SQL
}
changed() { sql <<'SQL'
create temp table dopo (t text, n bigint, h text);
do $$ declare r record; begin for r in select * from prova.tabelle loop
  execute format('insert into dopo select %L, count(*), md5(coalesce(string_agg(md5(row(%s)::text), '','' order by md5(row(%s)::text)), '''')) from %s', r.t, r.cols, r.cols, r.t); end loop; end $$;
select count(*) filter (where (a.n, a.h) is distinct from (b.n, b.h)) from prova.tabelle a left join dopo b using (t);
SQL
}

say ""; say "1. Ripristino"
start_server; restore prima
grep -E '^(hash|rows)\.' "$BK/MANIFEST.txt" | sort > "$WORK/origine"; catalog > "$WORK/copia"
diff "$WORK/origine" "$WORK/copia" >/dev/null || { diff "$WORK/origine" "$WORK/copia" | head -10 | tee -a "$REPORT"; die "la copia ripristinata è diversa dall'originale"; }
ACCOUNTS=$(sql -c "select count(*) from auth.users"); DOCS=$(sql -c "select count(*) from public.user_data"); FILES=$(sql -c "select count(*) from storage.objects")
say "  ✓ struttura, permessi e righe identici all'originale ($(wc -l < "$WORK/origine" | tr -d ' ') impronte)"
say "  ✓ account: $ACCOUNTS · documenti: $DOCS · senza documento: $(sql -c "select count(*) from auth.users u left join public.user_data d on d.user_id=u.id where d.user_id is null")"
[ "$DOCS" = "${EXPECT:-8}" ] || die "attesi ${EXPECT:-8} documenti, trovati $DOCS"
if [ "$FILES" = 0 ]; then say "  ✓ foto profilo e allegati: nessun file nell'archivio, niente da copiare a parte"
else say "  ! foto profilo e allegati: $FILES file NON sono in questa copia e vanno salvati a parte"; fi
BROKEN=$(sql -c "select count(*) from public.tester_reports where cardinality(attachments)>0")
[ "$BROKEN" = 0 ] || say "  ! segnalazioni che citano allegati: $BROKEN, con $FILES file nell'archivio"

say ""; say "2. Migrazioni, nell'ordine 0029 → 0030 → 0031 → 0033"
snapshot
# la 0033 prima della 0031 deve rifiutarsi
if quiet owner -f "$M/0033_historical_accounts_sync.sql" 2>/dev/null; then die "la 0033 è partita senza la 0031"; fi; say "  ✓ la 0033 si rifiuta se manca la 0031"
for f in 0029_reminders 0030_privacy_retention; do quiet owner -f "$M/$f.sql" || die "$f"; quiet owner -f "$M/$f.sql" || die "$f, seconda volta"; say "  ✓ $f (anche rieseguita)"; done
quiet owner -f "$M/0031_revisioned_sync.sql" || die "0031"; say "  ✓ 0031_revisioned_sync"
if quiet owner -f "$M/0032_alpha_clean_start_sync_limits.sql" 2>/dev/null; then die "la 0032 non doveva partire"; fi; say "  ✓ la 0032 (solo Alpha) si rifiuta"
quiet owner -f "$C/0033_historical_preflight.sql" || die "controllo prima della 0033"
T0=$(date +%s); quiet owner -f "$M/0033_historical_accounts_sync.sql" || die "0033"; say "  ✓ 0033_historical_accounts_sync ($(( $(date +%s) - T0 )) s)"
quiet owner -f "$C/0033_historical_verify.sql" || die "controllo dopo la 0033"; say "  ✓ controlli prima e dopo"
if quiet owner -f "$M/0033_historical_accounts_sync.sql" 2>/dev/null; then die "la 0033 è ripartita"; fi; say "  ✓ la 0033 si rifiuta la seconda volta"

say ""; say "3. Integrità"
[ "$(changed)" = 0 ] || die "una tabella è cambiata"; say "  ✓ $(sql -c "select count(*)||' tabelle e '||sum(n)||' righe' from prova.tabelle") identiche prima e dopo"
SAME=$(sql -c "select count(*) from prova.prima p join public.user_data u using(user_id) where p.data::text=u.data::text and p.updated_at=u.updated_at")
[ "$SAME" = "$DOCS" ] || die "documenti cambiati"; say "  ✓ $SAME documenti su $DOCS identici, carattere per carattere"
say "  ✓ programmi notturni registrati: $(sql -c "select string_agg(jobname, ', ' order by jobname) from cron.job")"

say ""; say "4. App online oggi e app nuova, sugli stessi account"
mkdir "$WORK/old"; git -C "$ROOT" archive "$OLD_REF" src | tar -x -C "$WORK/old"; mkdir -p "$WORK/old/tools/storico"; cp "$HERE/vecchia.ts" "$WORK/old/tools/storico/"
ln -s "$ROOT/node_modules" "$WORK/old/node_modules"
cat > "$WORK/rolldown.mjs" <<JS
import { rolldown } from '$ROOT/node_modules/rolldown/dist/index.mjs'
const go = async (input, file, alias = {}) => { const b = await rolldown({ input, platform: 'node', logLevel: 'silent', resolve: { alias } }); await b.write({ file, format: 'esm', codeSplitting: false }) }
await go('$WORK/old/tools/storico/vecchia.ts', '$WORK/vecchia.mjs', { 'idb-keyval': '$HERE/idb.ts' })
await go('$HERE/collaudo.ts', '$WORK/collaudo.mjs', { 'idb-keyval': '$HERE/idb.ts', 'vecchia-app': '$WORK/vecchia.mjs' })
JS
node "$WORK/rolldown.mjs" >"$WORK/build" 2>&1 || { tail -5 "$WORK/build" >&2; die "costruzione del collaudo"; }
export PSQL="$PG/psql"
fase() {   # tutti gli account insieme, ognuno nel suo processo
  local i pids=() bad=0
  for ((i = 0; i < DOCS; i++)); do FASE=$1 ACCOUNT=$i node "$WORK/collaudo.mjs" > "$WORK/fase$1-$i" 2>"$WORK/fase$1-$i.err" & pids+=($!); done
  for i in "${pids[@]}"; do wait "$i" || bad=1; done
  cat "$WORK"/fase$1-? | grep -v '^OK ' | tee -a "$REPORT" || true
  cat "$WORK"/fase$1-? | grep '^OK ' | sort | uniq -c | sed -E 's/^ *([0-9]+) OK (  )?(.*)/  ✓ \3: \1/' | tee -a "$REPORT"
  [ $bad = 0 ] || { [ -z "${DEBUG_FINTO:-}" ] || head -5 "$WORK"/fase$1-?.err; BAD=1; }
}
BAD=
fase 1; quiet owner -f "$C/0033_historical_reopen.sql" || die "riapertura"; fase 2; quiet owner -f "$C/0033_historical_reopen.sql" || die "riapertura"; fase 3
[ -z "$BAD" ] || die "il collaudo delle app ha trovato problemi"
quiet owner -f "$C/0033_historical_verify.sql" || die "controllo finale"; say "  ✓ controllo del database dopo tutte le prove"
[ "$(sql -c "select count(*) from net.chiamate")" = 0 ] || die "qualcosa ha provato a uscire"; say "  ✓ nessuna notifica, email o chiamata esterna"

say ""; say "5. Ritorno indietro"
ONE=$(sql -c "select user_id from prova.prima order by user_id limit 1")
sed "s/00000000-0000-0000-0000-000000000000/$ONE/" "$C/0033_historical_restore_one.sql" > "$WORK/one.sql"; REST="select md5(string_agg(user_id::text||data::text||updated_at::text, ',' order by user_id)) from public.user_data where user_id<>'$ONE'"
OTHERS=$(sql -c "$REST"); quiet owner -f "$WORK/one.sql" || die "ritorno di un singolo account"
[ "$(sql -c "select (u.data=l.document)::text from public.user_data u join qsync_private.legacy_copies l using(user_id) where user_id='$ONE'")" = true ] || die "il singolo account non è tornato com'era"
[ "$(sql -c "$REST")" = "$OTHERS" ] || die "il ritorno di un account ha toccato gli altri"
quiet owner -f "$C/0033_historical_verify.sql" || die "controllo dopo il ritorno di un account"; say "  ✓ un solo account riportato alla sua copia di prima, gli altri non toccati"
restore guasto; snapshot
owner -c "insert into auth.users(id) values ('00000000-0000-4000-8000-0000000000ff'); insert into public.user_data(user_id,data) values ('00000000-0000-4000-8000-0000000000ff','{\"version\":1,\"settings\":{},\"transactions\":[{\"id\":\"x\"},{\"id\":\"x\"}]}')" >/dev/null
quiet owner -f "$M/0031_revisioned_sync.sql" || die "0031 (guasto)"; catalog > "$WORK/a"
if quiet owner -f "$M/0033_historical_accounts_sync.sql" 2>/dev/null; then die "la 0033 ha accettato un documento rotto"; fi
catalog > "$WORK/b"; cmp -s "$WORK/a" "$WORK/b" || die "una 0033 fallita ha lasciato tracce"; say "  ✓ se un documento non va, la 0033 annulla tutto e non lascia tracce"
[ "$(sql -c "select count(*) from prova.prima p join public.user_data u using(user_id) where p.data::text=u.data::text")" = "$DOCS" ] || die "documenti toccati da una 0033 fallita"
restore ripristino; catalog > "$WORK/c"; diff "$WORK/origine" "$WORK/c" >/dev/null || die "il secondo ripristino è diverso"; snapshot
cat > "$WORK/confronta.sql" <<'SQL'
select string_agg(t||':'||n||':'||h, ',' order by t) from prova.tabelle
SQL
A=$(PGDATABASE=prima sql -f "$WORK/confronta.sql"); B=$(sql -f "$WORK/confronta.sql"); [ -n "$A" ] && [ "$A" = "$B" ] || die "il ripristino completo non riporta gli stessi dati"
say "  ✓ ripristino completo dalla copia cifrata: tutte le tabelle identiche al punto di partenza"
say ""; say "ESITO: TUTTO A POSTO"

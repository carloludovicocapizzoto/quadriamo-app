#!/usr/bin/env bash
# Prova di ripristino isolata di un backup (Alpha o storico) (HANDOFF_CARLO.md, «Backup e ripristino»).
#
#   tools/alpha/backup/restore-test.sh <cartella-del-backup> <file-chiave-privata-age>
#
# - PostgreSQL locale nuovo, in una cartella privata (solo il tuo utente), che NON ascolta in rete (solo socket locale).
# - Decifra in memoria e ripristina: il dump in chiaro non viene mai scritto su disco.
# - Confronta impronte del catalogo (colonne, funzioni, RLS, policy, permessi, trigger) e conteggi con il manifest.
# - Alla fine ferma il server e cancella il database ripristinato; resta solo l'esito (senza dati personali).
# - age chiede la passphrase della chiave, se ne ha una: la scrivi tu.
set -euo pipefail
umask 077
export LC_ALL=en_US.UTF-8   # macOS: PostgreSQL non parte senza una lingua valida
PG=${PG_BIN:-/usr/local/opt/postgresql@17/bin}
HERE=$(cd "$(dirname "$0")" && pwd)
BK=${1:?cartella del backup}; KEY=${2:?file della chiave privata age}
die() { echo "STOP: $*" >&2; exit 1; }
[ -f "$BK/MANIFEST.txt" ] && [ -f "$BK/SHA256SUMS" ] || die "manifest o impronte mancanti in $BK"
echo "1/5 Impronte dei file cifrati…" >&2
(cd "$BK" && shasum -a 256 -c SHA256SUMS >/dev/null) || die "un file del backup è stato alterato"

WORK=$(mktemp -d "${TMPDIR:-/tmp}/quadriamo-ripristino.XXXXXX"); chmod 700 "$WORK"
SOCK=$(mktemp -d /tmp/qrs.XXXXXX); chmod 700 "$SOCK"   # socket: macOS accetta solo percorsi corti
cleanup() { "$PG/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$WORK" "$SOCK"; }
trap cleanup EXIT
echo "2/5 PostgreSQL isolato (nessuna porta di rete)…" >&2
"$PG/initdb" -D "$WORK/data" -U postgres --auth=trust -E UTF8 --locale=C >/dev/null
"$PG/pg_ctl" -D "$WORK/data" -l "$WORK/server.log" -w \
  -o "-c listen_addresses='' -c unix_socket_directories='$SOCK' -c log_directory='$WORK' -c shared_preload_libraries=''" start >/dev/null || { tail -5 "$WORK/server.log" >&2; die "il PostgreSQL locale non parte"; }
export PGHOST=$SOCK PGUSER=postgres PGDATABASE=ripristino
"$PG/createdb" ripristino
psql_() { "$PG/psql" -X -q -At -v ON_ERROR_STOP=1 "$@"; }
psql_ -f "$HERE/restore-shim.sql" >/dev/null

echo "3/5 Auth e Storage dal backup…" >&2
dec() { age -d -i "$KEY" "$BK/$1"; }
for t in auth.users auth.identities storage.buckets storage.objects; do
  head=$(dec "$t.csv.age" | head -1)
  for c in $(echo "$head" | tr ',' ' '); do c=${c//\"/}
    psql_ -c "alter table $t add column if not exists \"$c\" text" >/dev/null; done
  dec "$t.csv.age" | psql_ -c "copy $t ($head) from stdin with (format csv, header)"
done

echo "4/5 Ripristino degli schemi applicativi (tutto o niente)…" >&2
psql_ -c "drop schema public cascade" >/dev/null
dec db.dump.age | "$PG/pg_restore" -d ripristino --single-transaction --exit-on-error --no-password \
  2> "$WORK/restore-errors.txt" || { sed -E 's/(DETAIL|CONTEXT):.*/\1: (omesso)/' "$WORK/restore-errors.txt" | head -20 >&2; die "ripristino non riuscito"; }

echo "5/5 Confronto con il manifest…" >&2
psql_ -f "$HERE/catalog.sql" > "$WORK/restored.txt"
src=$(grep -E '^(hash|rows)\.' "$BK/MANIFEST.txt" | sort); dst=$(grep -E '^(hash|rows)\.' "$WORK/restored.txt" | sort)
REPORT="$BK/RIPRISTINO-$(date -u +%Y%m%dT%H%M%SZ).txt"
{ echo "# Prova di ripristino isolata — nessun dato personale"; echo "postgres_locale=$("$PG/postgres" --version)"
  echo "server_in_rete=no (solo socket locale, rimosso a fine prova)"; echo "database_ripristinato=cancellato a fine prova"
  if [ "$src" = "$dst" ]; then echo "esito=OK: impronte del catalogo e conteggi identici"; else echo "esito=DIFFERENZE"; diff <(echo "$src") <(echo "$dst") || true; fi
} > "$REPORT"
cat "$REPORT" >&2
[ "$src" = "$dst" ] || die "il ripristino non coincide con il backup (dettagli in $REPORT)"

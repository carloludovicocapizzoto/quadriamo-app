#!/usr/bin/env bash
# Applica SOLO la migrazione 007 (definitiva, revisionata) a Supabase Alpha, con allowlist vuota.
#
#   tools/alpha/release/apply-007.sh --ref <ref-alpha> --host <host> --user <utente> --ca <certificato-radice> \
#       --backup <cartella-del-backup-con-ripristino-OK>
#
# Si ferma se:
# - il progetto è quello di produzione, o host/utente non appartengono al ref;
# - manca un backup dello stesso progetto con prova di ripristino «esito=OK»;
# - il file 007 non ha l'impronta revisionata (MIGRATION_SHA256.txt);
# - la storia delle migrazioni sul server non è esattamente 001–006 (o la 007 c'è già).
# La 007 e la riga nella storia delle migrazioni entrano in UNA transazione: o tutto o niente.
# Dopo: verify_ready.sql (sola lettura) deve dire ALPHA_READY_SQL e nessun account deve essere abilitato.
# Per la prova con dati finti: --local <cartella-socket> --port <porta> (niente password, TLS né backup).
set -euo pipefail
umask 077
export LC_ALL=en_US.UTF-8
PG=${PG_BIN:-/usr/local/opt/postgresql@17/bin}
PROD_REF=gnwwopzmyfjmbdwkvics
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/../../.." && pwd)
CS="$ROOT/supabase/alpha-clean-start"
MIG=supabase/migrations/20261205000700_portfolio_ledger_writer_compat.sql
REF= HOST= PORT=5432 USER_= CA= BACKUP= LOCAL=
while [ $# -gt 0 ]; do case $1 in
  --ref) REF=$2; shift 2;; --host) HOST=$2; shift 2;; --port) PORT=$2; shift 2;; --user) USER_=$2; shift 2;;
  --ca) CA=$2; shift 2;; --backup) BACKUP=$2; shift 2;; --local) LOCAL=$2; shift 2;;
  *) echo "Opzione sconosciuta: $1" >&2; exit 2;; esac; done
die() { echo "STOP: $*" >&2; exit 1; }
[ -n "$REF" ] || die "serve --ref"
[ "$REF" != "$PROD_REF" ] || die "questo è il progetto di PRODUZIONE: la 007 è solo per l'Alpha"
[[ "$REF" =~ ^[a-z0-9]{20}$ ]] || die "ref del progetto non valido"

# 1. il file è esattamente quello revisionato
want=$(grep -E " $MIG\$" "$CS/MIGRATION_SHA256.txt" | cut -d' ' -f1)
have=$(cd "$CS" && shasum -a 256 "$MIG" | cut -d' ' -f1)
[ -n "$want" ] && [ "$want" = "$have" ] || die "la migrazione 007 non coincide con l'impronta revisionata"
[ "$(tail -n 1 "$CS/$MIG")" = "commit;" ] || die "la 007 non termina con commit: formato inatteso"

export PGDATABASE=postgres PGAPPNAME=quadriamo-alpha-007 PGCONNECT_TIMEOUT=15
if [ -n "$LOCAL" ]; then
  export PGHOST=$LOCAL PGPORT=$PORT PGUSER=${USER_:-postgres}
else
  # 2. prima di toccare il cloud: un backup di QUESTO progetto con ripristino riuscito
  [ -n "$BACKUP" ] && [ -f "$BACKUP/MANIFEST.txt" ] || die "serve --backup con la cartella del backup Alpha"
  grep -qx "project_ref=$REF" "$BACKUP/MANIFEST.txt" || die "il backup indicato non è del progetto $REF"
  grep -qx "esito=OK: impronte del catalogo e conteggi identici" "$BACKUP"/RIPRISTINO-*.txt 2>/dev/null \
    || die "nel backup manca una prova di ripristino riuscita"
  [ -n "$HOST" ] && [ -n "$USER_" ] && [ -n "$CA" ] || die "servono --host, --user e --ca"
  [ -f "$CA" ] || die "certificato radice non trovato: $CA"
  [[ "$HOST" == *"$REF"* || "$USER_" == *".$REF" ]] || die "host e utente non appartengono al progetto $REF"
  export PGHOST=$HOST PGPORT=$PORT PGUSER=$USER_ PGSSLMODE=verify-full PGSSLROOTCERT=$CA
  printf 'Password del database Alpha (non viene mostrata): ' >&2
  IFS= read -rs PGPASSWORD; echo >&2
  [ -n "$PGPASSWORD" ] || die "password vuota"
  export PGPASSWORD
fi
trap 'unset PGPASSWORD' EXIT
q() { "$PG/psql" -X -q -At -v ON_ERROR_STOP=1 "$@"; }

echo "1/4 Storia delle migrazioni (sola lettura)…" >&2
hist=$(q -c "begin read only; select string_agg(version, ',' order by version) from supabase_migrations.schema_migrations; commit;" | grep -v -e '^BEGIN' -e '^COMMIT' | tr -d '[:space:]')
expected=20261020000100,20261020000200,20261020000300,20261020000400,20261020000500,20261020000600
[ "$hist" = "$expected" ] || die "storia migrazioni inattesa sul server (attese 001–006): $hist"

echo "2/4 Migrazione 007 + storia, in una sola transazione…" >&2
{ sed '$d' "$CS/$MIG"
  echo "insert into supabase_migrations.schema_migrations(version, name) values ('20261205000700', 'portfolio_ledger_writer_compat');"
  echo "commit;"; } | q -f - >/dev/null

echo "3/4 Controllo di prontezza (sola lettura)…" >&2
ready=$(q -f "$CS/verify_ready.sql" | grep -x 'ALPHA_READY_SQL' || true)
[ "$ready" = "ALPHA_READY_SQL" ] || die "verify_ready non ha dato ALPHA_READY_SQL: fermarsi e indagare (la 007 resta applicata, nessun account abilitato)"

echo "4/4 Allowlist vuota e nessun account promosso…" >&2
counts=$(q -c "begin read only;
  select (select count(*) from qsync_private.portfolio_accounts where enabled)||','||
         (select count(*) from qsync_private.heads where portfolio_schema<>0); commit;" | grep -v -e '^BEGIN' -e '^COMMIT')
[ "$counts" = "0,0" ] || die "attesi 0 account abilitati e 0 promossi, trovato: $counts"
echo "007 applicata: ALPHA_READY_SQL, allowlist vuota, nessun account promosso." >&2

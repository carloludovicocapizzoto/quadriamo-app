#!/usr/bin/env bash
# Controlli in SOLA LETTURA sull'Alpha dopo la 007: storia migrazioni, allowlist, account promossi,
# abbonamenti (solo stato e tipo, mai chi). Nessun dato personale in uscita.
#   tools/alpha/release/check-alpha.sh --ref <ref> --host <host> --user <utente> --ca <certificato>
set -euo pipefail
umask 077
export LC_ALL=en_US.UTF-8
PG=${PG_BIN:-/usr/local/opt/postgresql@17/bin}
REF= HOST= PORT=5432 USER_= CA=
while [ $# -gt 0 ]; do case $1 in
  --ref) REF=$2; shift 2;; --host) HOST=$2; shift 2;; --port) PORT=$2; shift 2;; --user) USER_=$2; shift 2;;
  --ca) CA=$2; shift 2;; *) echo "Opzione sconosciuta: $1" >&2; exit 2;; esac; done
die() { echo "STOP: $*" >&2; exit 1; }
[ "$REF" != gnwwopzmyfjmbdwkvics ] || die "questo è il progetto di PRODUZIONE"
[[ "$REF" =~ ^[a-z0-9]{20}$ ]] && [ -f "$CA" ] || die "servono --ref valido e --ca"
[[ "$HOST" == *"$REF"* || "$USER_" == *".$REF" ]] || die "host e utente non appartengono al progetto $REF"
export PGDATABASE=postgres PGAPPNAME=quadriamo-alpha-check PGCONNECT_TIMEOUT=15
export PGHOST=$HOST PGPORT=$PORT PGUSER=$USER_ PGSSLMODE=verify-full PGSSLROOTCERT=$CA
printf 'Password del database Alpha (non viene mostrata): ' >&2
IFS= read -rs PGPASSWORD; echo >&2; [ -n "$PGPASSWORD" ] || die "password vuota"; export PGPASSWORD
trap 'unset PGPASSWORD' EXIT
"$PG/psql" -X -q -At -v ON_ERROR_STOP=1 <<'SQL'
begin read only;
select 'migrazioni='||string_agg(version, ',' order by version) from supabase_migrations.schema_migrations;
select 'account_abilitati_portafoglio='||count(*) from qsync_private.portfolio_accounts where enabled;
select 'righe_allowlist='||count(*) from qsync_private.portfolio_accounts;
select 'account_promossi='||count(*) from qsync_private.heads where portfolio_schema<>0;
select 'account_in_pausa='||count(*) from qsync_private.heads where paused;
select 'abbonamento: stato='||status||' periodo='||coalesce(interval,'-')||' livemode='||livemode
       ||' scade='||coalesce(to_char(current_period_end,'YYYY-MM-DD'),'-')||' aggiornato='||to_char(updated_at,'YYYY-MM-DD')
  from public.subscriptions order by updated_at;
commit;
SQL

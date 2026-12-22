#!/usr/bin/env bash
# Abilita (--on) o revoca (--off) gli investimenti SOLO per un account di prova dell'Alpha (email con «+alpha@»),
# tramite qsync_private.set_portfolio_access della 007. Stampa solo conteggi, mai id o email.
#   tools/alpha/release/portfolio-access.sh --on|--off --email <account-di-prova> --ref <ref> --host <host> --user <utente> --ca <cert>
set -euo pipefail
umask 077
export LC_ALL=en_US.UTF-8
PG=${PG_BIN:-/usr/local/opt/postgresql@17/bin}
REF= HOST= PORT=5432 USER_= CA= EMAIL= MODE=
while [ $# -gt 0 ]; do case $1 in
  --on) MODE=true; shift;; --off) MODE=false; shift;; --email) EMAIL=$2; shift 2;;
  --ref) REF=$2; shift 2;; --host) HOST=$2; shift 2;; --port) PORT=$2; shift 2;; --user) USER_=$2; shift 2;;
  --ca) CA=$2; shift 2;; *) echo "Opzione sconosciuta: $1" >&2; exit 2;; esac; done
die() { echo "STOP: $*" >&2; exit 1; }
[ -n "$MODE" ] || die "serve --on o --off"
[[ "$EMAIL" =~ ^[a-z0-9._-]+\+alpha@[a-z0-9.-]+$ ]] || die "solo account di prova con «+alpha@» nell'email"
[ "$REF" != gnwwopzmyfjmbdwkvics ] || die "questo è il progetto di PRODUZIONE"
[[ "$REF" =~ ^[a-z0-9]{20}$ ]] && [ -f "$CA" ] || die "servono --ref valido e --ca"
[[ "$HOST" == *"$REF"* || "$USER_" == *".$REF" ]] || die "host e utente non appartengono al progetto $REF"
export PGDATABASE=postgres PGAPPNAME=quadriamo-alpha-portfolio-access PGCONNECT_TIMEOUT=15
export PGHOST=$HOST PGPORT=$PORT PGUSER=$USER_ PGSSLMODE=verify-full PGSSLROOTCERT=$CA
printf 'Password del database Alpha (non viene mostrata): ' >&2
IFS= read -rs PGPASSWORD; echo >&2; [ -n "$PGPASSWORD" ] || die "password vuota"; export PGPASSWORD
trap 'unset PGPASSWORD' EXIT
"$PG/psql" -X -q -At -v ON_ERROR_STOP=1 -v email="$EMAIL" -v enabled="$MODE" <<'SQL'
begin;
select count(*)=1 as one from auth.users where lower(email)=lower(:'email') \gset
\if :one
\else
  \echo 'STOP: account di prova non trovato (o non unico): nessuna modifica'
  rollback;
  \quit
\endif
select qsync_private.set_portfolio_access((select id from auth.users where lower(email)=lower(:'email')), :'enabled'::boolean);
select 'account_di_prova_abilitato='||exists(select 1 from qsync_private.portfolio_accounts a join auth.users u on u.id=a.user_id
        where lower(u.email)=lower(:'email') and a.enabled);
select 'account_abilitati_totali='||count(*) from qsync_private.portfolio_accounts where enabled;
select 'account_promossi='||count(*) from qsync_private.heads where portfolio_schema<>0;
commit;
SQL

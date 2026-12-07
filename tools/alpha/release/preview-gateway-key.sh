#!/usr/bin/env bash
# Copia la chiave del gateway Alpha (quella che il database usa per controllare le firme) nel Secret
# ALPHA_GATEWAY_KEY_HEX dell'ambiente PREVIEW di Cloudflare Pages `quadriamo-alpha`.
# La chiave passa solo da psql a wrangler attraverso una pipe: mai a schermo, mai su disco.
#   tools/alpha/release/preview-gateway-key.sh --ref <ref> --host <host> --user <utente> --ca <certificato>
# Serve wrangler già collegato all'account Cloudflare dell'Alpha (CLOUDFLARE_ACCOUNT_ID).
set -euo pipefail
umask 077
export LC_ALL=en_US.UTF-8
PG=${PG_BIN:-/usr/local/opt/postgresql@17/bin}
PROJECT=quadriamo-alpha
REF= HOST= PORT=5432 USER_= CA=
while [ $# -gt 0 ]; do case $1 in
  --ref) REF=$2; shift 2;; --host) HOST=$2; shift 2;; --port) PORT=$2; shift 2;; --user) USER_=$2; shift 2;;
  --ca) CA=$2; shift 2;; *) echo "Opzione sconosciuta: $1" >&2; exit 2;; esac; done
die() { echo "STOP: $*" >&2; exit 1; }
[ "$REF" != gnwwopzmyfjmbdwkvics ] || die "questo è il progetto di PRODUZIONE"
[[ "$REF" =~ ^[a-z0-9]{20}$ ]] && [ -f "$CA" ] || die "servono --ref valido e --ca"
[[ "$HOST" == *"$REF"* || "$USER_" == *".$REF" ]] || die "host e utente non appartengono al progetto $REF"
[ -n "${CLOUDFLARE_ACCOUNT_ID:-}" ] || die "manca CLOUDFLARE_ACCOUNT_ID"
export PGDATABASE=postgres PGAPPNAME=quadriamo-alpha-preview-key PGCONNECT_TIMEOUT=15
export PGHOST=$HOST PGPORT=$PORT PGUSER=$USER_ PGSSLMODE=verify-full PGSSLROOTCERT=$CA
printf 'Password del database Alpha (non viene mostrata): ' >&2
IFS= read -rs PGPASSWORD; echo >&2; [ -n "$PGPASSWORD" ] || die "password vuota"; export PGPASSWORD
trap 'unset PGPASSWORD KEY' EXIT

echo "1/2 Lettura della chiave (sola lettura, non viene mostrata)…" >&2
KEY=$("$PG/psql" -X -q -At -v ON_ERROR_STOP=1 -c "begin read only;
  select encode(secret,'hex') from alpha_http.gateway_key where id; commit;" | grep -E '^[0-9a-f]{64}$' || true)
[ ${#KEY} -eq 64 ] || die "chiave non trovata o formato inatteso (non è stato cambiato nulla)"
unset PGPASSWORD

echo "2/2 Secret ALPHA_GATEWAY_KEY_HEX nella Preview di ${PROJECT}…" >&2
printf '%s' "$KEY" | npx wrangler pages secret put ALPHA_GATEWAY_KEY_HEX --project-name "$PROJECT" --env preview >/dev/null
unset KEY
npx wrangler pages secret list --project-name "$PROJECT" --env preview 2>/dev/null | grep -q 'ALPHA_GATEWAY_KEY_HEX' \
  || die "il Secret non risulta nella Preview"
echo "Fatto: ALPHA_GATEWAY_KEY_HEX è nella Preview. Ora va ridistribuito il candidato." >&2

#!/usr/bin/env bash
# Backup logico cifrato di Supabase Alpha (procedura in HANDOFF_CARLO.md, «Backup e ripristino").
#
#   tools/alpha/backup/backup.sh --ref <ref-alpha> --host <host> --user <utente> --ca <certificato-radice> \
#       --key-pub <file-chiave-pubblica-age> --out <cartella>
#
# - Chiede la password UNA volta, senza mostrarla; resta solo in memoria per questo comando.
# - Solo letture, in transazioni READ ONLY; TLS verify-full verso Supabase.
# - Il dump va direttamente in age (cifrato con la sola chiave PUBBLICA): mai un file in chiaro su disco.
# - Perimetro: schemi public, qsync_private, alpha_http (struttura e dati); di Auth e Storage solo colonne
#   in elenco (niente password, token, sessioni, OTP, MFA; di Storage i metadati, non i file).
# - Si rifiuta di partire sul progetto di produzione, a meno di --storico (sola lettura come sempre; vale solo per
#   quel progetto): lo usa tools/storico/prova.sh per la copia degli account storici.
# Per la prova con dati finti: --local <cartella-socket> --port <porta> (niente password né TLS).
set -euo pipefail
umask 077
export LC_ALL=en_US.UTF-8   # macOS: PostgreSQL non parte senza una lingua valida
PG=${PG_BIN:-/usr/local/opt/postgresql@17/bin}
PROD_REF=gnwwopzmyfjmbdwkvics
HERE=$(cd "$(dirname "$0")" && pwd)
REF= HOST= PORT=5432 USER_= CA= KEYPUB= OUT= LOCAL= NAME=alpha
while [ $# -gt 0 ]; do case $1 in
  --ref) REF=$2; shift 2;; --host) HOST=$2; shift 2;; --port) PORT=$2; shift 2;; --user) USER_=$2; shift 2;;
  --ca) CA=$2; shift 2;; --key-pub) KEYPUB=$2; shift 2;; --out) OUT=$2; shift 2;; --local) LOCAL=$2; shift 2;;
  --storico) NAME=storico; shift;;
  *) echo "Opzione sconosciuta: $1" >&2; exit 2;; esac; done
die() { echo "STOP: $*" >&2; exit 1; }
[ -n "$REF" ] && [ -n "$KEYPUB" ] && [ -n "$OUT" ] || die "servono --ref, --key-pub e --out"
if [ $NAME = storico ]; then [ "$REF" = "$PROD_REF" ] || die "--storico vale solo per il progetto storico"
else [ "$REF" != "$PROD_REF" ] || die "questo è il progetto di PRODUZIONE: il backup Alpha non parte qui"; fi
[[ "$REF" =~ ^[a-z0-9]{20}$ ]] || die "ref del progetto non valido"
# age ≥1.3 crea chiavi post-quantistiche «age1pq1…» (lunghe ~2000 caratteri); le classiche sono «age1…» da 62
RECIPIENT=$(grep -m1 -E '^age1(pq1[02-9ac-hj-np-z]+|[02-9ac-hj-np-z]{58})$' "$KEYPUB") || die "nel file della chiave pubblica non c'è una chiave age valida"

export PGDATABASE=postgres PGAPPNAME=quadriamo-$NAME-backup PGCONNECT_TIMEOUT=15
if [ -n "$LOCAL" ]; then
  export PGHOST=$LOCAL PGPORT=$PORT PGUSER=${USER_:-postgres}
else
  [ -n "$HOST" ] && [ -n "$USER_" ] && [ -n "$CA" ] || die "servono --host, --user e --ca"
  [ -f "$CA" ] || die "certificato radice non trovato: $CA"
  [[ "$HOST" == *"$REF"* || "$USER_" == *".$REF" ]] || die "host e utente non appartengono al progetto $REF"
  export PGHOST=$HOST PGPORT=$PORT PGUSER=$USER_ PGSSLMODE=verify-full PGSSLROOTCERT=$CA
  printf 'Password del database %s (non viene mostrata): ' "$NAME" >&2
  IFS= read -rs PGPASSWORD; echo >&2
  # incollando possono arrivare segni invisibili del terminale o spazi ai lati: si tolgono, senza mostrare niente
  RAW=$PGPASSWORD; for m in $'\e[200~' $'\e[201~' $'\r'; do PGPASSWORD=${PGPASSWORD//"$m"/}; done
  PGPASSWORD=${PGPASSWORD#"${PGPASSWORD%%[![:space:]]*}"}; PGPASSWORD=${PGPASSWORD%"${PGPASSWORD##*[![:space:]]}"}
  [ "$RAW" = "$PGPASSWORD" ] && echo "Password ricevuta, senza spazi o segni invisibili ai lati." >&2 || echo "Tolti spazi o segni invisibili aggiunti dall'incolla." >&2
  unset RAW
  [ -n "$PGPASSWORD" ] || die "password vuota"
  export PGPASSWORD
fi
trap 'unset PGPASSWORD' EXIT

DIR="$OUT/$NAME-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$OUT"; chmod 700 "$OUT"; mkdir -m 700 "$DIR"
DONE=
trap 'unset PGPASSWORD; [ -n "$DONE" ] || rm -rf "$DIR"' EXIT   # un tentativo fallito non lascia cartelle a metà
psql_ro() { "$PG/psql" -X -q -At -v ON_ERROR_STOP=1 "$@"; }
enc() { "$(command -v age)" -r "$RECIPIENT" -o "$DIR/$1"; }

echo "1/4 Controlli in sola lettura…" >&2
{
  echo "begin isolation level repeatable read read only;"
  echo "select 'server_version='||current_setting('server_version');"
  echo "select 'database='||current_database();"
  # il progetto storico non ha questa tabella: le sue migrazioni sono state eseguite a mano dall'SQL Editor
  echo "select to_regclass('supabase_migrations.schema_migrations') is not null as storia \\gset"
  echo "\\if :storia"
  echo "select 'migrations='||coalesce((select string_agg(version, ',' order by version) from supabase_migrations.schema_migrations), 'n/d');"
  echo "\\endif"
  cat "$HERE/catalog.sql"
  echo "commit;"
} | psql_ro -f - > "$DIR/source-catalog.txt"
grep -q '^hash.all=' "$DIR/source-catalog.txt" || die "impronta del catalogo non calcolata"

echo "2/4 Auth e Storage (solo colonne in elenco), cifrati…" >&2
# colonne ammesse: tutto ciò che non è qui NON esce (password, token, telefono, metadati liberi, sessioni, MFA)
allow() { case $1 in
  auth.users) echo "id aud role email email_confirmed_at invited_at confirmation_sent_at last_sign_in_at created_at updated_at banned_until deleted_at is_sso_user is_anonymous raw_app_meta_data";;
  auth.identities) echo "id provider_id user_id provider email created_at updated_at last_sign_in_at";;
  storage.buckets) echo "id name owner public file_size_limit allowed_mime_types created_at updated_at";;
  storage.objects) echo "id bucket_id name owner owner_id created_at updated_at last_accessed_at metadata version";;
esac; }
for t in auth.users auth.identities storage.buckets storage.objects; do
  s=${t%%.*} n=${t#*.}
  want=$(printf "'%s'," $(allow "$t")); want=${want%,}
  cols=$(psql_ro -c "select string_agg(quote_ident(column_name), ',' order by ordinal_position) from information_schema.columns
                     where table_schema='$s' and table_name='$n' and column_name in ($want)")
  [ -n "$cols" ] || die "nessuna colonna ammessa trovata in $t"
  order=$(echo "$cols" | grep -qw id && echo "order by id" || true)
  { echo "begin isolation level repeatable read read only;"
    echo "copy (select $cols from $t $order) to stdout with (format csv, header);"
    echo "commit;"; } | psql_ro -f - | enc "$t.csv.age"
  echo "$t: $cols" >> "$DIR/perimeter.txt"
done

echo "3/4 Dump degli schemi applicativi, cifrato…" >&2
"$PG/pg_dump" --format=custom --no-password --schema=public --schema=qsync_private --schema=alpha_http \
  --serializable-deferrable | enc db.dump.age
[ -s "$DIR/db.dump.age" ] || die "dump vuoto"

echo "4/4 Impronte e manifest…" >&2
(cd "$DIR" && shasum -a 256 ./*.age > SHA256SUMS)
{
  echo "# Backup $NAME — nessun dato personale in questo file"
  echo "created_utc=$(basename "$DIR" | sed "s/^$NAME-//")"
  echo "project_ref=$REF"
  echo "keep_until=$(date -u -v+30d +%Y-%m-%d 2>/dev/null || date -u -d '+30 days' +%Y-%m-%d) (30 giorni dopo il collaudo, nessuna cancellazione automatica)"
  echo "pg_dump=$("$PG/pg_dump" --version)"
  echo "age_recipient=$RECIPIENT"
  echo "plaintext_on_disk=none"
  echo "not_included=password e token di Auth, sessioni, OTP, MFA, byte dei file di Storage, policy di Storage e cron (si rigenerano dalle migrazioni nel repository), segreti, impostazioni di Supabase e Cloudflare"
  cat "$DIR/source-catalog.txt"
  echo "--- files"; (cd "$DIR" && ls -l ./*.age | awk '{print $9" bytes="$5}')
} > "$DIR/MANIFEST.txt"
rm "$DIR/source-catalog.txt"
DONE=1
echo "Backup completato: $DIR" >&2

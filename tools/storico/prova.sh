#!/usr/bin/env bash
# Copia cifrata del database storico e collaudo completo su quella copia, con un solo comando. La esegue Carlo.
#
#   bash tools/storico/prova.sh                 copia + collaudo (chiede la password del database, che resta solo in memoria)
#   bash tools/storico/prova.sh <cartella>      solo il collaudo, su una copia già fatta (nessuna password)
#
# Il database vero viene solo letto. La copia finisce cifrata in ~/QuadriamoBackup; il collaudo lavora su un PostgreSQL
# senza rete che viene cancellato alla fine. A video ci sono solo numeri ed esiti.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/../.." && pwd)
SAFE=${QUADRIAMO_BACKUP:-$HOME/QuadriamoBackup}; REF=gnwwopzmyfjmbdwkvics
for f in chiave-pubblica.txt chiave-privata.txt prod-ca-2021.crt; do [ -f "$SAFE/$f" ] || { echo "STOP: manca $SAFE/$f" >&2; exit 1; }; done
if [ $# -gt 0 ]; then BK=$1; else
  echo "Serve la password del database (Supabase → Project Settings → Database). Mentre la scrivi non si vede niente: è normale."
  "$ROOT/tools/alpha/backup/backup.sh" --storico --ref $REF --host aws-0-eu-west-1.pooler.supabase.com --user postgres.$REF \
    --ca "$SAFE/prod-ca-2021.crt" --key-pub "$SAFE/chiave-pubblica.txt" --out "$SAFE"
  BK=$(ls -dt "$SAFE"/storico-*/ | sed -n 1p); BK=${BK%/}
fi
"$HERE/collaudo.sh" "$BK" "$SAFE/chiave-privata.txt"
echo; echo "Copia cifrata e rapporto: $BK"

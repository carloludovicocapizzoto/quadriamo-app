#!/bin/bash
# Copia di sicurezza quotidiana e cifrata del database pubblico, sul Mac di Carlo. Il database viene solo letto.
#
#   bash tools/storico/backup-automatico.sh attiva    la prima volta: chiede la password, fa una copia, la prova, poi la ripete ogni giorno
#   bash tools/storico/backup-automatico.sh stato     quando è stata fatta l'ultima copia
#   bash tools/storico/backup-automatico.sh ora       fa subito una copia
#   bash tools/storico/backup-automatico.sh prova     ripristina l'ultima copia in un database locale isolato e la confronta
#   bash tools/storico/backup-automatico.sh spegni    ferma la copia e toglie la password dal portachiavi (le copie restano)
#
# - La password la scrive Carlo e sta solo nel Portachiavi del Mac. Attenzione: ogni programma avviato dal suo utente può leggerla.
# - Le copie sono cifrate con la chiave pubblica, in ~/QuadriamoBackup/automatiche. Si tengono 30 giorni, mai meno delle ultime 7.
#   Le copie fatte a mano, nella cartella sopra, non si toccano.
# - Gira una copia dei programmi in ~/QuadriamoBackup/programma: una modifica al progetto non cambia cosa usa la password.
# - Se una copia non riesce o è molto più piccola della precedente arriva un avviso sul Mac e non si cancella niente.
# Prova con dati finti: tools/storico/prova-backup.sh (QUADRIAMO_FINTO = cartella del socket: niente portachiavi, launchd e avvisi).
set -euo pipefail
umask 077
export LC_ALL=en_US.UTF-8 PATH=/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin
SAFE=${QUADRIAMO_BACKUP:-$HOME/QuadriamoBackup}; COPIE=$SAFE/automatiche; PROG=$SAFE/programma; LOG=$SAFE/registro.txt
REF=gnwwopzmyfjmbdwkvics; HOST=aws-0-eu-west-1.pooler.supabase.com; VOCE=quadriamo-backup-database; FINTO=${QUADRIAMO_FINTO:-}
LABEL=app.quadriamo.backup; PLIST=$HOME/Library/LaunchAgents/$LABEL.plist
HERE=$(cd "$(dirname "$0")" && pwd)
die() { echo "STOP: $*" >&2; exit 1; }
# le copie finite, dalla più vecchia; una cartella senza manifest è un tentativo interrotto
complete() { local d; for d in "$COPIE"/storico-*Z; do if [ -s "$d/MANIFEST.txt" ] && [ -s "$d/SHA256SUMS" ]; then echo "$d"; fi; done; }
last() { complete | tail -1; }
size() { stat -f %z "$1/db.dump.age"; }
hours() { echo $(( ($(date +%s) - $(stat -f %m "$1/MANIFEST.txt")) / 3600 )); }
avviso() { echo "$(date '+%F %T') $1" >> "$LOG"; [ -n "$FINTO" ] || osascript -e 'on run a' -e 'display notification (item 1 of a) with title "Backup di Quadriamo"' -e 'end run' "$1" >/dev/null 2>&1 || true; }

copia() {
  local before old new b
  before=$(last)
  if [ -n "$FINTO" ]; then "$PROG/backup.sh" --storico --ref $REF --local "$FINTO" --user supabase_admin --key-pub "$SAFE/chiave-pubblica.txt" --out "$COPIE"
  else
    security find-generic-password -a "$USER" -s $VOCE >/dev/null 2>&1 || die "manca la password nel portachiavi: esegui «attiva»"
    # il Mac appena sveglio può non avere ancora la rete
    for b in $(seq 1 20); do ! nc -z -G 5 $HOST 5432 >/dev/null 2>&1 || break; [ "$b" != 20 ] || die "il database non risponde"; sleep 15; done
    security find-generic-password -a "$USER" -s $VOCE -w | "$PROG/backup.sh" --storico --ref $REF --host $HOST --user postgres.$REF \
      --ca "$SAFE/prod-ca-2021.crt" --key-pub "$SAFE/chiave-pubblica.txt" --out "$COPIE"
  fi
  new=$(last); [ -n "$new" ] && [ "$new" != "$before" ] || die "la copia non risulta finita"
  (cd "$new" && shasum -a 256 -c SHA256SUMS >/dev/null) || die "la copia appena scritta non è integra"
  echo "$(date '+%F %T') copia riuscita: $(basename "$new"), $(size "$new") byte" >> "$LOG"
  if [ -n "$before" ] && [ $(( $(size "$new") * 2 )) -lt "$(size "$before")" ]; then
    avviso "La copia di oggi è molto più piccola della precedente. Non ho cancellato niente: va controllata."; return 0; fi
  old=$(( $(complete | wc -l) - 7 )); [ "$old" -gt 0 ] || return 0
  complete | head -n "$old" | while read -r b; do
    if [ "$(hours "$b")" -ge 720 ]; then rm -r "$b"; echo "$(date '+%F %T') tolta la copia vecchia $(basename "$b")" >> "$LOG"; fi; done
}
prova() { local l; l=$(last); [ -n "$l" ] || die "nessuna copia da provare"; "$PROG/restore-test.sh" "$l" "$SAFE/chiave-privata.txt"; }
# in un processo a parte: dentro «if» la shell ignorerebbe set -e, e una copia fallita sembrerebbe riuscita
tenta() { /bin/bash "$0" ora; }

case ${1:-} in
  ora) copia; echo "Copia fatta: $(last)";;
  programmata)   # la chiama il Mac ogni giorno e a ogni accesso: se ce n'è già una di oggi non fa niente
    l=$(last); if [ -n "$l" ] && [ "$(hours "$l")" -lt 20 ]; then exit 0; fi
    tenta || { avviso "La copia di oggi non è riuscita. Riprova da sola domani; se l'avviso si ripete, va controllata."; exit 1; };;
  prova) prova;;
  stato)
    l=$(last); if [ -n "$l" ]; then echo "Ultima copia: $(hours "$l") ore fa, $(complete | wc -l | tr -d ' ') in tutto, in $COPIE"; else echo "Nessuna copia automatica."; fi
    launchctl print "gui/$(id -u)/$LABEL" >/dev/null 2>&1 && echo "Copia quotidiana: attiva" || echo "Copia quotidiana: spenta"
    [ ! -f "$LOG" ] || tail -3 "$LOG";;
  attiva)
    for f in chiave-pubblica.txt chiave-privata.txt $([ -n "$FINTO" ] || echo prod-ca-2021.crt); do [ -f "$SAFE/$f" ] || die "manca $SAFE/$f"; done
    mkdir -p "$COPIE" "$PROG"
    if [ "$HERE" != "$PROG" ]; then cp "$HERE"/../alpha/backup/{backup.sh,restore-test.sh,catalog.sql,restore-shim.sql} "$HERE/backup-automatico.sh" "$PROG/"; fi
    chmod 700 "$PROG"/*.sh
    if [ -z "$FINTO" ]; then
      echo "Scrivi la password del database (Supabase → Project Settings → Database), due volte."
      echo "Mentre scrivi non si vede niente: è normale. Resta solo nel Portachiavi di questo Mac."
      security add-generic-password -U -a "$USER" -s $VOCE -l "Quadriamo: copia del database" -w
    fi
    if ! /bin/bash "$PROG/backup-automatico.sh" ora; then
      [ -n "$FINTO" ] || security delete-generic-password -a "$USER" -s $VOCE >/dev/null 2>&1 || true
      die "la prima copia non è riuscita: ho tolto la password dal portachiavi e non ho attivato niente"; fi
    echo; echo "Provo a ripristinarla in un database locale isolato…"
    prova
    [ -n "$FINTO" ] && exit 0
    mkdir -p "$(dirname "$PLIST")"
    cat > "$PLIST" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$PROG/backup-automatico.sh</string><string>programmata</string></array>
  <key>StartCalendarInterval</key><dict><key>Hour</key><integer>13</integer><key>Minute</key><integer>0</integer></dict>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>$SAFE/ultima-esecuzione.txt</string>
  <key>StandardErrorPath</key><string>$SAFE/ultima-esecuzione.txt</string>
</dict></plist>
P
    launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
    launchctl bootstrap "gui/$(id -u)" "$PLIST" || die "la copia è riuscita, ma il Mac non ha accettato l'orario quotidiano"
    echo; echo "FATTO: copia riuscita, ripristino riuscito, copia quotidiana attiva alle 13 (o appena il Mac si risveglia).";;
  spegni)
    launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true; rm -f "$PLIST"
    security delete-generic-password -a "$USER" -s $VOCE >/dev/null 2>&1 || true
    echo "Copia quotidiana spenta e password tolta dal portachiavi. Le copie restano in $COPIE";;
  *) sed -n '4,8p' "$0" | sed 's/^# *//'; exit 2;;
esac

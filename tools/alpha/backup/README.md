# Backup e ripristino di Supabase Alpha

Procedura semplice, senza nuovi servizi: `pg_dump` (PostgreSQL 17) e `age` sul Mac di Carlo.

| File | A cosa serve |
| --- | --- |
| `backup.sh` | Backup logico cifrato dell'Alpha (solo letture, TLS verify-full, si rifiuta sulla produzione) |
| `restore-test.sh` | Ripristino in un PostgreSQL locale isolato (niente rete), confronto con il manifest, poi cancella tutto |
| `catalog.sql` | Impronta di struttura, permessi, policy e conteggi: si calcola uguale prima e dopo |
| `restore-shim.sql` | I pezzi minimi di Supabase (ruoli, `auth`, `storage`) che servono al ripristino locale |
| `rehearsal.sh` | Prova generale con dati finti: backup, ripristino, controllo segreti, controprove di manomissione |

## Cosa contiene il backup
- Schemi `public`, `qsync_private`, `alpha_http`: struttura e dati.
- Da Auth e Storage solo le colonne in elenco in `backup.sh` (`allow()`): niente password, token, sessioni,
  telefono, metadati liberi, MFA; di Storage i metadati, non i file.
- Tutto esce già cifrato con la chiave **pubblica** age: su disco non c'è mai un file in chiaro.
- `MANIFEST.txt` e `SHA256SUMS` non contengono dati personali.

## Prima volta (una sola)
1. Chiave age, creata da Carlo in una cartella privata **fuori dal repository** (la privata non si mostra a nessuno):
   `mkdir -m 700 ~/QuadriamoBackup && age-keygen -o ~/QuadriamoBackup/chiave-privata.txt && age-keygen -y ~/QuadriamoBackup/chiave-privata.txt > ~/QuadriamoBackup/chiave-pubblica.txt`
2. Dal pannello Supabase Alpha → Connect → Session pooler: host e utente (la password no).
3. Dal pannello → Database → SSL: scaricare il certificato radice in `~/QuadriamoBackup/`.

## Backup (Carlo digita la password nel Terminale)
```
tools/alpha/backup/backup.sh --ref <ref-alpha> --host <host-pooler> --user <utente-pooler> \
  --ca ~/QuadriamoBackup/<certificato>.crt --key-pub ~/QuadriamoBackup/chiave-pubblica.txt --out ~/QuadriamoBackup
```

## Prova di ripristino
```
tools/alpha/backup/restore-test.sh ~/QuadriamoBackup/alpha-<data> ~/QuadriamoBackup/chiave-privata.txt
```
Esito in `RIPRISTINO-<data>.txt` nella cartella del backup: `esito=OK` solo se impronte e conteggi coincidono.
Conservazione: almeno 30 giorni dopo il collaudo (`keep_until` nel manifest), nessuna cancellazione automatica.

## Limiti
- Non salva: segreti, impostazioni di Supabase e Cloudflare, file di Storage, job di cron (si rigenerano dalle migrazioni).
- La prova generale usa dati finti: dimostra gli script, non sostituisce il backup reale.

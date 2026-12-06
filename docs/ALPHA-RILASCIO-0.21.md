# Alpha 0.21 — rilascio backend (gateway + migrazione 007)

Segue l'«Ordine di rilascio» di `HANDOFF_CARLO.md`. Ogni passo sul cloud parte solo con l'autorizzazione di Carlo.

## Stato verificato il 6 dicembre 2026
- **Backup reale** dell'Alpha (`djkoxecmobafenfazcum`) fatto con `tools/alpha/backup/backup.sh`, cifrato con la chiave di Carlo;
  **ripristino isolato OK** (impronte del catalogo e conteggi identici). Il backup resta sul Mac di Carlo, fuori dal repository.
- Sul server ci sono le migrazioni 001–006. Il piano Supabase dell'Alpha non ha backup automatici.
- **L'Alpha online è il commit `4701c88` (build 326)**, con le opzioni `monthly-plan` e `cloud:news`. Ricostruito da qui:
  **106 file su 106 identici** a quelli pubblicati.
- Il gateway candidato differisce da quello di `4701c88` in 6 righe: la nuova strada `rpc/qsync_write_portfolio_v1`
  (chiusa a chi non è nell'allowlist, risposta `QSYNC_UPGRADE_REQUIRED`) e lo stesso controllo «app aggiornata» delle
  scritture normali. Non servono impostazioni nuove su Cloudflare.

## Passi
1. **Gateway ponte.** Pubblicare su Pages `quadriamo-alpha` l'app *identica* a quella online (`4701c88`, ricostruita)
   con il solo gateway candidato. Prima della 007 la nuova strada è comunque rifiutata dal database.
   Controlli: sito e app rispondono come prima; senza accesso la nuova strada è rifiutata; le app attuali sincronizzano.
2. **Migrazione 007**, con `tools/alpha/release/apply-007.sh` (Carlo digita la password). Lo script si ferma se manca un
   backup con ripristino OK, se il file non è quello revisionato o se la storia sul server non è 001–006. La 007 e la
   riga di storia entrano in una sola transazione. Dopo: `verify_ready.sql` → `ALPHA_READY_SQL`, 0 account abilitati,
   0 promossi.
3. **Collaudo sul servizio vero** con un account di prova (da creare con l'OK di Carlo): app attuali, account non
   abilitato, abilitazione del solo account di prova, revoca, due dispositivi, offline/riprova, coda in uscita.
4. **Frontend nuovo** solo dopo il collaudo e l'approvazione finale di Carlo.

## Tornare indietro
- **Gateway:** Cloudflare → Pages → `quadriamo-alpha` → Deployments → «Rollback» alla pubblicazione precedente
  (stessa app, gateway di prima). Con la 007 già applicata il vecchio gateway rifiuta solo la nuova strada.
- **007:** nessuna «down». Finché nessun account è abilitato non cambia nulla per gli utenti; per fermare le scritture
  dei portafogli basta togliere gli account dall'allowlist (`qsync_private.set_portfolio_access(<id>, false)`).
  Dopo una promozione non si riapre il vecchio scrittore e non si cancellano i marcatori.
- **Dati:** il backup cifrato del 6 dicembre con la prova di ripristino riuscita.

## Prove locali
- `tools/alpha/backup/rehearsal.sh`: backup, ripristino, segreti esclusi, manomissioni rifiutate, 007 «tutto o niente»
  e 007 applicata con `ALPHA_READY_SQL` su un Alpha finto.
- `tests/portfolio-ledger-db.test.ts`, `tests/alpha-gateway.test.ts`, `src/sync/remote.test.ts`: 33/33.
Le prove locali non dimostrano la sicurezza del cloud: per quello serve il passo 3.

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

## Eseguito il 6 dicembre 2026
- **Gateway ponte pubblicato**: Pages `92f0c616` (sorgente `93e3777`). Cloudflare: 0 file nuovi su 106, cambia solo il
  gateway. Senza accesso: la strada portafoglio passa da 404 a 401 come le altre; tutto il resto invariato.
  Pubblicazione precedente per tornare indietro: `7c1b21a2` (`4701c88`).
- **007 applicata** con `apply-007.sh`: storia 001–007. `verify_ready.sql` passa tutti i controlli tranne l'ultimo,
  `ALPHA_VERIFY_PRO_NOT_EMPTY`: c'è 1 riga in `public.subscriptions`, già presente nel backup prima della 007
  (stato `canceled`, mensile, `livemode=false`, scaduta il 6 dicembre). Federico conferma: è sua, per provare il
  passaggio Pro → Free con l'account QA D. **Si tiene**: per questo collaudo `ALPHA_VERIFY_PRO_NOT_EMPTY` è un'eccezione nota.
- `check-alpha.sh` (sola lettura): 0 account abilitati, allowlist vuota, 0 promossi, 0 in pausa.
- Il rilancio di `apply-007.sh` si ferma da solo («storia inattesa»): la 007 non può entrare due volte.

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

## Collaudo del 7 dicembre 2026 (anteprima `candidato`, protetta da Cloudflare Access)
- Preview: Secret `ALPHA_GATEWAY_KEY_HEX` copiato dal database con `preview-gateway-key.sh` (mai in chiaro); candidato
  `0.21.0+366` ripubblicato. Redirect URL di Supabase: aggiunto `https://candidato.quadriamo-alpha.pages.dev/app/*`.
- Account di prova ricreato confermato; prima dell'abilitazione: head `protected`, protocollo 2, portafoglio → 403.
- `portfolio-access.sh --on` (solo email «+alpha@»): 1 account abilitato. Prove: acquisto salvato e riletto, due schede
  senza duplicati, offline → un solo invio alla riconnessione, coda sopravvissuta a update+reload, server e app coerenti
  (4 operazioni, 17 quote, totale 85). Non provato: swap reale del service worker con una versione nuova in attesa.
- `--off`: 0 abilitati, 1 promosso (l'account di prova). Nuove scritture portafoglio → 403; l'app sospende la
  sincronizzazione, conserva copia locale e coda e lo spiega all'utente.
- **Da decidere prima della pubblicazione:** in Alpha gli account sono Free e la sezione Investimenti è solo Pro
  (`src/billing/plan.ts:10`), quindi nessuno la vede. Da verificare: valuta proposta in $ nell'onboarding.

## Pubblicazione del 7 dicembre 2026
- Decisione di Federico, approvata da Carlo: Investimenti visibili con la distinzione Free/Pro, prezzi manuali,
  abilitazione progressiva (allowlist vuota); chi non è abilitato consulta gli investimenti salvati ma non può
  aggiungere o cancellare operazioni (`HoldingSheet.tsx`).
- **0.21.0+366 (`32403a4`) pubblicata in produzione**: Pages `132e59fe`; `quadriamo-alpha.pages.dev/app/` serve
  `env-C2_aJTXF.js`. Gateway senza accesso invariato (401). Per tornare indietro: Rollback a `92f0c616`.
- Anteprima `candidato` cancellata (3 pubblicazioni). Restano da togliere, se non servono più: la policy Access della
  Preview e il Redirect URL `candidato` su Supabase.

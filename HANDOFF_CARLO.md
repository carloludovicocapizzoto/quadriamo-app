# Handoff — integrazione Carlo 0.21.0 con Alpha

## Integrazione con main del 22 dicembre 2026

Ramo `claude/integrazione-alpha-main`: unisce `codex/alpha-finitura` (`144e37e`) e `main` (`9ce3af1`).

**Unito in `main` il 23 dicembre 2026** (PR 22, `109ef11`), dopo aver eseguito sul database storico 0029, 0030, 0031 e 0033, in quest'ordine. La 0032 vale solo per l'Alpha: sul database storico non va mai eseguita. Dopo le migrazioni: 8 documenti invariati, impronte corrette, permessi controllati, app vecchia ancora in grado di salvare. Pubblicazione riuscita e controllata in Chrome con un profilo vuoto: nessun errore, `sw.js` e `sw-account-v2.js` online e uguali, app che si apre anche senza rete. **Da fare:** la prova con un account vero su due dispositivi.

- **Migrazioni.** Resta `0030_privacy_retention.sql` di `main`. Le copie della sincronizzazione sono ora `0031_revisioned_sync.sql` e `0032_alpha_clean_start_sync_limits.sql`, identiche alle `20261020000200` e `20261020000300` già eseguite sull'Alpha, che non sono state toccate.
- **Account storici.** Eseguita il 23 dicembre 2026: `0033_historical_accounts_sync.sql`: porta gli account esistenti al protocollo 2 senza modificare i documenti e lascia funzionare l’app vecchia fino al primo salvataggio dalla nuova. Va eseguita dopo la 0031 e al posto della 0032. Ordine, limiti e uscita di emergenza in `docs/SYNC_RELEASE.md`.
- **Accesso.** Il codice via email vale solo per chi ha già un account, in ogni ambiente (`SessionProvider.tsx`).
- **Eliminazione dell'account.** `closeSubscription.ts` chiude prima l'abbonamento Pro. Se la lettura o la chiusura falliscono, l'account non viene eliminato. Nell'Alpha l'eliminazione resta bloccata come prima.
- **Cookie policy.** Aggiunte le chiavi dell'Alpha, i nomi composti (`q.v2/…`, `q.auth.v1/…`, `quadriamo.data.v2/…`) e `q.importColumns.v1`, che il test non intercettava. Il BroadcastChannel e il blocco tra schede sono esclusi perché non salvano niente.
- **Copia e collaudo.** `bash tools/storico/prova.sh` fa la copia cifrata del database storico (la password la scrive Carlo) e collauda tutto su quella copia: migrazioni in ordine, integrità, app online oggi e nuova, offline, investimenti, ritorno indietro. Il 22 dicembre 2026 il collaudo sulla copia dei dati veri è passato tutto: 8 account su 8, 21 tabelle e 19.649 righe identiche prima e dopo, ritorno indietro compreso. Degli 8 documenti, 4 sono in un formato precedente: quegli account passano al nuovo sistema appena si apre la nuova app, senza bisogno di una modifica.
- **Notifiche.** Riattivate il 23 dicembre 2026. Ogni iscrizione appartiene a un account (`quadriamo.push` sul telefono, `user_id` sul server) e ogni invio porta il destinatario (`u`): il telefono mostra solo quelle dell'account collegato (`public/push-account-v3.js`, `src/beta/push.ts`). Uscendo o cambiando account l'iscrizione si annulla; rientrando si riattiva. Chi le aveva con la vecchia app le riaccende una volta da Profilo → Notifiche. Nell'Alpha restano sospese.
- **iPhone in Safari.** La versione pubblicata il 23 dicembre bloccava l'app dalla seconda apertura dove le notifiche non esistono (scheda di Safari su iPhone). Corretto lo stesso giorno (`f2a3b17`).
- **App già installate.** Cercano gli aggiornamenti in `sw.js`, che la nuova build non pubblicava più: sarebbero rimaste sulla versione vecchia. Corretto e provato in Chrome con `npm run e2e:storico`. Per tornare indietro serve lo stesso accorgimento: `docs/SYNC_RELEASE.md`.
- **Programmi per computer.** La segnalazione su `plist` (GHSA-rwwr-mcmf-whxp) riguarda il lettore binario, assente nella 3.1.0 che usavamo. Portato comunque alla 5.2.2. Compilazione Windows e firma non provate.
- **Home e Notizie.** «Tutto sotto controllo» non compare più se una parte è sotto zero o il piano non è coperto. Chi parte da un giorno diverso dal 1 legge «fine del periodo» nel numero grande. Senza notizie la scheda lo dice.
- **Iscrizione.** Dal 24 dicembre 2026 chi chiude l'app prima di scrivere il codice e poi prova ad accedere torna alla pagina del codice, con uno nuovo; prima leggeva «Email o password non corretti». L'iscrizione da zero è ora in `npm run e2e:storico` (30 passi). Le email partono già da un Gmail configurato in Supabase; manca una prova recente con una persona vera. Guida e messaggio per i tester: `docs/PRIMI-TESTER.md`.
- **Permessi del database.** Eseguita il 24 dicembre 2026 sul database pubblico: `0034_least_privilege.sql` toglie ad anon e utenti i permessi che non usano (svuotare tabelle, scrivere in quelle del server). Oggi non c'è una falla: le regole per riga bloccano già. Provata in locale con l'app vecchia e nuova; annullamento in `supabase/checks/0034_undo.sql`. Dopo: 8 account e 8 documenti come prima, nessun permesso negato nei log. Non riguarda l'Alpha.
- **Copia quotidiana.** Attiva dal 24 dicembre 2026 sul Mac di Carlo (`bash tools/storico/backup-automatico.sh attiva`, password scritta da lui): copia cifrata del database pubblico ogni giorno alle 13, 30 giorni di storico, prova di ripristino, avviso se fallisce. Provata con dati finti (`tools/storico/prova-backup.sh`); `… stato` dice se è attiva. Non contiene password degli utenti (dopo un ripristino totale andrebbero reimpostate) né i file caricati. L'informativa privacy la cita dalla versione 2.2; se si spegne, va tolta anche da lì.
- **Titolare.** Pagine legali complete dal 23 dicembre 2026: Carlo Ludovico Capizzoto, Messina, quadriamo@gmail.com (`public/owner.js`).
- **Prove precedenti.** Lint e TypeScript, 1.201 test, 100 passi web, 53 passi Alpha, piano mensile con Notizie e barra di navigazione. I passi web sono 100 anche su `144e37e` nello stesso Mac: il 101º è condizionale.

## Ripresa del 21 dicembre 2026

Il riferimento da integrare è `origin/codex/alpha-finitura`. Comprende `7ccc0ff` di Carlo, il pacchetto Android Alpha di `b854316` e la correzione del passo 45 in [`601e271`](https://github.com/carloludovicocapizzoto/quadriamo-app/commit/601e2716e4ef70790d4fd2168c51094e68ae22f3). La correzione Sheet `176a62d` è già inclusa. Le note di consegna precedenti sono conservate in fondo come storico.

### Ripartire senza perdere il lavoro locale

Dalla radice del progetto, controllare lo stato del ramo di Carlo prima di integrare.

```sh
git status --short --branch
git fetch origin
git log --oneline --left-right HEAD...origin/codex/alpha-finitura
git diff --stat HEAD...origin/codex/alpha-finitura
```

- Per una copia indipendente, usare `git worktree add -b carlo/ripresa-alpha ../quadriamo-ripresa-alpha origin/codex/alpha-finitura` e lavorare nella nuova cartella. Le modifiche locali nella cartella originale restano lì.
- Per proseguire su un ramo di sviluppo già attivo, salvare prima il lavoro locale. Verificare con `git merge-base --is-ancestor 601e271 HEAD`. Se il comando esce con 0, la correzione è già presente. Altrimenti integrare `origin/codex/alpha-finitura` sul ramo di sviluppo conservando anche gli aggiornamenti di Carlo. Evitare reset e push forzati.

### Collaudo ripetibile su Mac o Linux

Servono Node 24, npm e Chrome. Se Chrome è fuori dai percorsi standard, impostare `CHROME` con il percorso dell’eseguibile. Dalla copia pulita, con i comandi in sequenza e senza file di configurazione cloud, eseguire

```sh
npm ci
npm run lint -- --deny-warnings
npx tsc -b
npm test -- --maxWorkers=3
npm run e2e
npm run e2e:alpha
```

Esito locale di `601e271` su Windows con Node 24 e Chrome — lint e TypeScript superati, 1.192 test in 123 file, 101 passi web e 53 passi Alpha. Su Windows la prova web usa le tre variabili Supabase vuote del comando npm, poi `node node_modules/vite/bin/vite.js build --outDir dist-e2e` e `node tests/e2e.mjs`. I tre processi Vitest limitano il carico senza alzare il timeout. Il simulatore Alpha usa account sintetici e gira su loopback.

- **Passo 45.** Il PC crea il budget di B al passo 32. Sul telefono si attende `accesso 1, riapertura 1, scritture 0`. La vecchia aspettativa di due letture dopo ogni download è superata. In `src/store/reducer.ts` il comando `setFx` conserva lo stato quando data e tassi ricevuti sono già presenti. Un cambio effettivo può richiedere un’altra lettura prima del salvataggio. Il passo 45 isola il servizio esterno sul telefono e rileva anche un doppione presente in entrambe le fasi. Per le regressioni mirate usare `npx vitest run src/store/state.test.ts src/sync/reg.test.ts src/sync/runSync.test.ts`.
- **Se la suite si ferma.** Controllare `lsof -nP -iTCP:4192 -sTCP:LISTEN` e `ps -ax -o pid,command | grep '[q]shot-'`. Terminare soltanto l’eventuale simulatore rimasto aperto e i Chrome di prova con profilo `qshot-` sulle porte 9461–9464. Lasciare terminare le verifiche di scadenza della sessione, che possono richiedere oltre un minuto. Per escludere la rete esterna usare `E2E_DENY_EGRESS=1 npm run e2e:alpha`. Lasciare `E2E_NO_BUILD` disattivata dopo ogni modifica.
- **Prova manuale.** Dopo `e2e:alpha`, `npm run alpha:local` serve la build su `http://127.0.0.1:4192/app/` e stampa gli account sintetici. Usare due profili browser separati e interrompere il simulatore con Ctrl+C prima del prossimo E2E. Questa build ha i flag disattivati. Per piano mensile e Notizie attive usare `node tests/e2e-alpha-plan.mjs`. Per la barra di navigazione con Notizie accese e spente usare `node tests/e2e-tabbar.mjs`.

Sono passati anche il collaudo del piano e delle Notizie con articoli sintetici e le 64 combinazioni di navigazione (32 per ciascuna configurazione di Notizie). La procedura sotto è stata verificata fino all’accesso sintetico e alla risposta HTTP 200 con elenco vuoto.

### Riprodurre la scheda Notizie senza articoli

Dopo la conclusione di `node tests/e2e-alpha-plan.mjs`, si può riutilizzare la sua build locale con entrambi i flag attivi e una risposta vuota del feed. Dalla radice del progetto, su Mac o Linux, avviare

```sh
node --input-type=module <<'JS'
import { resolve } from 'node:path'
import { startFakeAlpha } from './tests/fake-alpha.mjs'
const server = await startFakeAlpha({ port: 4199, fixtures: { v1: resolve('dist/alpha-plan-e2e') }, news: true })
console.log(server.origin + '/app/')
JS
```

Aprire l’indirizzo stampato in un profilo browser di prova. Usare l’account sintetico A definito in `USERS` in [tests/fake-alpha.mjs](tests/fake-alpha.mjs), concludere la configurazione e aprire Notizie. Confrontare lo stato vuoto e il pulsante di aggiornamento con la prova automatica che usa articoli sintetici. Chiudere con Ctrl+C. Usare una build nuova per qualsiasi pubblicazione, tenendo fuori `dist/alpha-plan-e2e`.

### Prossimi controlli indipendenti

1. **Home e piano mensile.** Ricostruire con dati sintetici il caso di un piano scoperto con disponibile positivo e «Tutto sotto controllo» in Adesso. Confrontare `src/engine/planContract.ts`, `src/ui/home/HomeScreen.tsx` e `src/ui/home/Now.tsx`. Verificare data di chiusura del periodo, giorno corrente incluso, fondi, entrate già ricevute e impegni futuri. Se il periodo è personalizzato, controllare la dicitura «fine del mese». Documentare i calcoli e aggiungere un test prima di cambiare le formule.
2. **Notizie.** La scheda interna vuota con il solo avviso sulle fonti passa da `src/ui/screens/NewsScreen.tsx`. La pagina pubblica è separata. Provare caricamento, risposta vuota, dati validi, errore, modalità offline e riprova. Controllare il flag `cloud:news` e i filtri. Mantenere separata la revisione delle fonti e dei diritti.
3. **Mobile e sincronizzazione.** Controllare tutorial, importi e barra inferiore su schermi stretti nelle quattro lingue. Per il test fisico usare un account di prova proprio, confermare la stessa revisione sui due dispositivi, creare una spesa diversa su ciascuno col telefono offline, riaprirlo offline e poi ricollegarlo. Verificare le due righe una sola volta su entrambi, la revisione finale e la pulizia delle sole prove. La verifica con telefono fisico resta aperta. Altri casi in [Verifica Alpha](docs/ALPHA-0.21-VERIFICA.md).

### Ambienti e consegna

L’ultima [Alpha online](https://quadriamo-alpha.pages.dev/app/) verificata è la web app `0.21.0+373` da `bab9865`, con `monthly-plan` e `cloud:news`. Il deploy Pages `dec34598` da `b854316` ha aggiunto l’associazione con `com.quadriamo.alpha`. La correzione `601e271` è sul ramo di sviluppo, in attesa del prossimo rilascio Alpha. Verificare il deploy effettivo prima di pubblicare.

- Il lavoro locale e la revisione del codice possono procedere senza account reali, chiavi private o accesso al PC di Federico. Salvare i progressi sul ramo di sviluppo e annotare le sole verifiche che richiedono un ambiente esterno.
- La TWA già installata riceve gli aggiornamenti web del sito Alpha. Per provare un nuovo frontend non serve firmare un nuovo APK. Per una nuova versione del pacchetto Android seguire [la guida Android](tools/android/README.md) e preservare firma e identificativo. Il workflow Android storico e il deploy su `main` riguardano il canale stabile.
- Per le decisioni di prodotto e legali, distinguere i fatti riscontrati nel codice dalle decisioni del titolare. Prima di operare sul cloud confrontare lo [storico del rilascio](docs/ALPHA-RILASCIO-0.21.md) con lo stato effettivo. Backup, gateway e migrazioni già documentati vanno verificati prima di ripetere operazioni.

---

## Archivio della consegna precedente

Stato: ramo GitHub di revisione, non release.

## Priorità per Carlo — correzione CI/Sheet

Integrare subito, a discrezione di Carlo, il commit [176a62dcc1eec0915315e86f334294c01f602a59](https://github.com/carloludovicocapizzoto/quadriamo-app/commit/176a62dcc1eec0915315e86f334294c01f602a59): corregge il lint bloccante in `Sheet` e mantiene focus all’apertura asincrona, alla chiusura e alla riapertura, con test di focus; nessuna soppressione lint.

Il candidato di protezione è il ramo separato [security/alpha-0.21.0-protection](https://github.com/carloludovicocapizzoto/quadriamo-app/tree/security/alpha-0.21.0-protection), basato sul handoff `2ee759b5e9f747796f22a379948b7e1a21c43f0c`. I riferimenti verificati di `main` Carlo (`fb8eb5ab2b6a77a2f7fe81942dc68d516fdc7337`) e `claude/alpha-0.21-merge` (`6d846dae13f392481ad99e20f53844fc6e0d9e7f`) sono distinti: questo ramo non integra né aggiorna quei riferimenti.

## Sintesi sicurezza e consegna

- Correzioni nel candidato: diagnostica automatica limitata a campi tecnici canonici (senza testo/stack arbitrario o query di data); export CSV dell’app/admin con protezione dei valori interpretati come formule; Vite aggiornato a una release corretta; Sheet mantiene il focus. I test sintetici verificano l’assenza del testo di fixture dai report.
- Verifica sul codice `86ee42749c374b2fd91b424bebd487292260222f`: lint con warning negati PASS; Vitest 1.076/1.076 in 112 file; TypeScript PASS; controlli statici 13/13; build standard e Alpha PASS; E2E standard 94/94 e Alpha 53/53 con backend finto e blocco dell’egress esterno. Sono risultati locali/sintetici, non prove di comportamento live. La prova PostgreSQL nativo a due sessioni resta quella documentata più sotto; i file SQL/runtime interessati sono invariati.
- Gate di rilascio ancora aperti: backup e restore reali da verificare; migrazione 007 e gateway sul servizio effettivo con autorizzazione per-account e compatibilità old/new writer; QA richiesta, inclusi outbox e dispositivi; stato operativo News/egress se si intende abilitarla; decisioni legali e di prodotto basate sui fatti dell’owner. Il controllo prezzi resta manuale: verifica licenza/attribuzione soltanto prima di riattivare quotazioni automatiche. Nessun gate qui attesta una release.
- La configurazione GitHub verificata esegue il deploy su push a `main` (e dispatch manuale); nel workflow candidato anche il job è limitato a `main`. I controlli automatici candidati sono su PR verso `main` o avvio manuale; Android è manuale. Questa push del solo branch di protezione non corrisponde a un trigger di deploy. La configurazione GitHub Pages non è esposta dal connector; la verifica autenticata Cloudflare del 5 dicembre mostrava il progetto Pages Alpha senza repository GitHub collegato.
- Migliorie successive: completare verifica di contrasto e markup, tastiera e tecnologie assistive; la prova automatizzata axe su sei pagine è solo un campione e ha rilevato nodi di contrasto sulla landing e finding di markup in Home. Nessuna certificazione WCAG o prova su dispositivo fisico. Il Control Center resta futuro e separato.

## Provenienza

- `main` Carlo: `fb8eb5ab2b6a77a2f7fe81942dc68d516fdc7337`.
- `claude/alpha-0.21-merge`: `6d846dae13f392481ad99e20f53844fc6e0d9e7f`, merge della baseline Alpha `4701c884a76540ea01b5a243ddfa9542b5c4f2d2` e di `main` Carlo. Il ramo review discende da questo merge senza divergenza da `main` Carlo. La linea funzionale aggiunge 15 commit e 56 file rispetto al merge.
- È un’integrazione con la storia e i contratti Alpha, non la sostituzione di Alpha con l’albero Carlo. Il delta funzionale reintroduce viste e semantiche Alpha e corregge flussi di investimenti, Quadrino, prezzi e sync.

## Contratti Alpha da preservare

- Gateway, auth su invito, RLS, sync CAS/revisioni, isolamento per account, outbox persistente, import e funzionamento offline restano la base. Nessuna route o capability client-side sostituisce l’autorizzazione server.
- Home e Quadrino distinguono residuo lordo, disponibilità dopo riserve, valore giornaliero effettivo e piano futuro; l’entrata prevista non è cassa. Calendario mantiene gli stati Alpha di pagamenti, scadenze ed entrate. Le quattro parti e i calcoli finanziari restano sotto il motore Alpha.
- Il ledger trade è la fonte delle posizioni dopo la promozione. L’apertura legacy senza data resta distinta dalla storia datata; retry/ACK sono idempotenti e vendite concorrenti eccedenti non vengono cancellate o clampate in silenzio. Nuovi writer richiedono riconciliazione per trade e protezione separata dai vecchi writer incompatibili.
- La migrazione candidata `supabase/alpha-clean-start/supabase/migrations/20261205000700_portfolio_ledger_writer_compat.sql` è additiva e default-closed per account. Admission e RPC di scrittura applicano lo stesso allowlist server-side; la revoca è serializzata. Il diniego gateway conserva draft/outbox e restituisce `QSYNC_UPGRADE_REQUIRED`. Schema-5 legacy senza campi ledger nuovi mantiene gli aggiornamenti compatibili; per account promossi il downgrade del ledger resta bloccato. Migrazione e route non sono state applicate ad Alpha remoto.
- Le quotazioni automatiche restano manual-only finché licenza e attribuzione commerciale non sono verificate; prezzi inseriti, storico, ledger e calcoli persistiti si conservano. Il Control Center è una fase futura separata.

## Prove e limiti

- Sul checkpoint di codice `340ab4ed25aab8f69880598a6efa93d4f0ba60cc`: 72/72 test mirati PGlite/gateway/sync, TypeScript e `git diff --check` PASS. Il test locale PostgreSQL 17.12 a due sessioni ha verificato revoca concorrente, retry/CAS e ACK replay; round-trip sintetico `pg_dump → age → pg_restore` PASS solo su loopback, senza dati reali né dump in chiaro su disco.
- Sul commit storico di consegna `7815eb1f78c607724382d24ffe039a9e34f8447c`: suite Vitest completa 1067/1067 (109 file), `tsc -b`, build standard e build Alpha sintetica PASS; E2E standard 92/92 e Alpha 53/53 con fixture/backend finto e blocco egress esterno. In quella specifica consegna, i test nativi PostgreSQL 17.12 eseguiti su `340ab4e` furono riutilizzati perché i file SQL/runtime erano byte-identici e il delta relativo a quei test era documentale. Questa nota riguarda solo la consegna storica, non il ramo di sicurezza.
- Queste prove sono locali e non attestano Cloudflare, Supabase live, canary, QA autenticata, dispositivi iOS/Android, News/Eurostat o licenza CoinGecko. Nessun backup Alpha remoto è stato effettuato o attestato in questo passaggio.
- Il commit finale di consegna aggiunge soltanto questa documentazione al codice verificato su `86ee427`; la suite non viene ripetuta per il solo delta documentale. Un PASS locale non attesta configurazione live e non autorizza da solo migrazioni o rilascio.

## Backup e ripristino

- Prima di qualunque migrazione o scrittura remota, l’owner acquisisce un backup logico coerente con `pg_dump` in formato custom, usando TLS `verify-full` e controlli catalogo in transazione `READ ONLY`. Il flusso va direttamente all’archivio cifrato `age`, usando il destinatario pubblico; la chiave privata e la passphrase restano custodite dall’owner. Calcolare SHA-256 del ciphertext e conservare un manifest con versione PostgreSQL, migrazioni e hash di schema. Non creare dump in chiaro su disco.
- Ripristinare il ciphertext soltanto in PostgreSQL locale isolato, in area privata owner-only; `PGDATA`, temporanei e log devono restare nella stessa area protetta. Disconnettere rete/egress e tenere spenti scheduler, webhook e funzioni operative. Verificare restore, schema, ACL/RLS, marker e conteggi aggregati prima di autorizzare il passo successivo. Retention approvata: 30 giorni dopo il collaudo, senza cancellazione automatica.
- Il perimetro Auth previsto comprende solo metadati allowlisted di utenti e identity: sessioni, password/token, OTP e MFA sono esclusi; il recupero può richiedere nuovo accesso, reset e re-enrollment. Per Storage si coprono i metadati, non i byte degli oggetti. Configurazioni e segreti, job/scheduler e deployment di funzioni non sono inclusi nel dump e richiedono un inventario e un piano separati; non esportarli nel handoff.
- La prova `pg_dump → age → decrypt in memoria → pg_restore` con fixture sintetiche su PostgreSQL locale 17.12 è PASS. È una prova di laboratorio, non un backup o restore dei dati Alpha. Backup e restore reali non sono stati effettuati né attestati; finché entrambi non passano, il rilascio resta fermo.

## Ordine di rilascio, stop e rollback

1. Prima di ogni modifica remota: completare e attestare backup logico cifrato e restore isolato dei dati Alpha; confermare hash, perimetro e limiti. Nessuna versione precedente della 007 va applicata.
2. Sul progetto Alpha esistente, rilasciare prima il bridge gateway retrocompatibile: mantenere le route legacy e gestire la nuova RPC senza abilitarla lato client. Poi applicare atomicamente soltanto la 007 candidata, additiva e default-closed, con allowlist vuota. Nessun account ottiene capability per effetto della sola migrazione.
3. Prima del frontend, verificare sul servizio che gli account fuori allowlist non ricevano capability né possano usare la nuova RPC, mentre i writer schema-5 legacy e i normali sync continuano a funzionare. Verificare anche la guardia sui ledger promossi, inclusi revoca, downgrade, CAS/ACK, retry e outbox pendente.
4. Rilasciare il frontend compatibile solo dopo quei controlli. Provare inizialmente un solo account sintetico esplicitamente approvato nell’allowlist server-side, con due dispositivi, rete offline/online e retry. Il gate per account protegge il canary nell’Alpha condivisa; una preview Pages da sola non crea isolamento. Se il gate o l’isolamento per account non sono verificabili, stop e non abilitare account.
5. Ampliare gradualmente soltanto dopo esito QA, PWA/outbox e test old/new client. Prima di abilitare percorsi che comportano consumo o costo, verificare quote e overage effettivi, i meccanismi di stop e i limiti per singola operazione, distinguendoli dagli avvisi. Un account sintetico non sostituisce la verifica dei contratti o la QA richiesta.
6. Rollback applicativo verso frontend compatibile o pausa sicura delle nuove scritture. Dopo una promozione mantenere il gateway capace della RPC compatibile o sospendere le scritture; non fare down della 007, non rimuovere marker e non riaprire un writer legacy che possa sovrascrivere ledger/outbox.

## Control Center — futuro separato

Non fa parte di questa integrazione. Prima di progettarlo occorre censire flussi admin/QA, consensi, telemetria e feedback, separare i dati finanziari dai dati operativi, definire ruoli e audit e validare il disegno con fixture sintetiche. Nessuna implementazione o migrazione Control Center è inclusa qui.

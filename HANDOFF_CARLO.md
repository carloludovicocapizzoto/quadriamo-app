# Handoff — integrazione Carlo 0.21.0 con Alpha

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

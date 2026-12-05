# Handoff — integrazione Carlo 0.21.0 con Alpha

Stato: ramo GitHub di revisione, non release. Il collaudo del commit documentale finale è riepilogato nella consegna di revisione.

## Provenienza

- `main` Carlo: `fb8eb5ab2b6a77a2f7fe81942dc68d516fdc7337`.
- `claude/alpha-0.21-merge`: `6d846dae13f392481ad99e20f53844fc6e0d9e7f`, merge della baseline Alpha `4701c884a76540ea01b5a243ddfa9542b5c4f2d2` e di `main` Carlo. Il ramo review discende da questo merge; la linea funzionale aggiunge 15 commit e 56 file rispetto al merge. Al precedente commit documentale `7815eb1f78c607724382d24ffe039a9e34f8447c` il ramo era 146 commit avanti e 0 indietro rispetto a `main`; il handoff è un avanzamento documentale fast-forward.
- È un’integrazione con la storia e i contratti Alpha, non la sostituzione di Alpha con l’albero Carlo. Il delta funzionale reintroduce viste e semantiche Alpha e corregge flussi di investimenti, Quadrino, prezzi e sync.

## Contratti Alpha da preservare

- Gateway, auth su invito, RLS, sync CAS/revisioni, isolamento per account, outbox persistente, import e funzionamento offline restano la base. Nessuna route o capability client-side sostituisce l’autorizzazione server.
- Home e Quadrino distinguono residuo lordo, disponibilità dopo riserve, valore giornaliero effettivo e piano futuro; l’entrata prevista non è cassa. Calendario mantiene gli stati Alpha di pagamenti, scadenze ed entrate. Le quattro parti e i calcoli finanziari restano sotto il motore Alpha.
- Il ledger trade è la fonte delle posizioni dopo la promozione. L’apertura legacy senza data resta distinta dalla storia datata; retry/ACK sono idempotenti e vendite concorrenti eccedenti non vengono cancellate o clampate in silenzio. Nuovi writer richiedono riconciliazione per trade e protezione separata dai vecchi writer incompatibili.
- La migrazione candidata `supabase/alpha-clean-start/supabase/migrations/20261205000700_portfolio_ledger_writer_compat.sql` è additiva e default-closed per account. Admission e RPC di scrittura applicano lo stesso allowlist server-side; la revoca è serializzata. Il diniego gateway conserva draft/outbox e restituisce `QSYNC_UPGRADE_REQUIRED`. Schema-5 legacy senza campi ledger nuovi mantiene gli aggiornamenti compatibili; per account promossi il downgrade del ledger resta bloccato. Migrazione e route non sono state applicate ad Alpha remoto.
- Le quotazioni automatiche restano manual-only finché licenza e attribuzione commerciale non sono verificate; prezzi inseriti, storico, ledger e calcoli persistiti si conservano. Il Control Center è una fase futura separata.

## Prove e limiti

- Sul checkpoint di codice `340ab4ed25aab8f69880598a6efa93d4f0ba60cc`: 72/72 test mirati PGlite/gateway/sync, TypeScript e `git diff --check` PASS. Il test locale PostgreSQL 17.12 a due sessioni ha verificato revoca concorrente, retry/CAS e ACK replay; round-trip sintetico `pg_dump → age → pg_restore` PASS solo su loopback, senza dati reali né dump in chiaro su disco.
- Sul commit precedente `7815eb1f78c607724382d24ffe039a9e34f8447c`: suite Vitest completa 1067/1067 (109 file), `tsc -b`, build standard e build Alpha sintetica PASS; E2E standard 92/92 e Alpha 53/53 con fixture/backend finto e blocco egress esterno. La suite include il contratto PGlite. I test nativi PostgreSQL 17.12 sono riutilizzati perché il solo delta dopo `340ab4e` è documentale e i file SQL/runtime sono byte-identici.
- Queste prove sono locali e non attestano Cloudflare, Supabase live, canary, QA autenticata, dispositivi iOS/Android, News/Eurostat o licenza CoinGecko. Nessun backup Alpha remoto è stato effettuato o attestato in questo passaggio.
- Il solo aggiornamento successivo del branch è documentale; il report di consegna conferma il nuovo SHA e la ripetizione della suite su tale SHA. Un PASS locale non autorizza migrazioni o rilascio.

## Ordine di rilascio, stop e rollback

1. Prima di ogni modifica remota: backup logico cifrato dell’owner e restore isolato verificato; conferma del backend di test e del costo/quota. Oggi il canary Supabase Free nella stessa organizzazione non è disponibile. Una preview Pages sul backend Alpha condiviso non isola gli account.
2. Solo su ambiente isolato autorizzato: gateway compatibile, installazione della migrazione additiva 007 con allowlist vuota, verifica di schema/ACL/marker, poi test sintetici old/new writer, revoca, concorrenza, receipt, outbox e aggiornamento PWA. Abilitare un account canary solo dopo i test e la verifica delle barriere server-side.
3. Fermarsi se backend isolato, backup/restore, instradamento, gate server-side o QA richiesti non sono attestabili. Espansione solo dopo revisione e via libera umani.
4. Rollback applicativo verso frontend compatibile o pausa sicura delle nuove scritture. Dopo una promozione mantenere gateway capace della RPC compatibile o sospendere le scritture; non fare down della 007, non rimuovere marker e non riaprire un writer legacy che possa sovrascrivere il ledger/outbox.

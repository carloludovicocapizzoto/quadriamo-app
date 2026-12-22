# Quadriamo Alpha 0.21 · Verifica della revisione

Base di confronto `7ccc0ff`, sul ramo di Carlo `claude/alpha-protection-control-center`. Il ramo di revisione mantiene le funzionalità dell’Alpha su invito, i prezzi manuali e la distinzione tra Free e Pro. Il rilascio riguarda il client e il sito. Il gateway, il database e le opzioni del servizio rimangono invariati.

## Controlli di sicurezza del 21 dicembre 2026

| Progetto | Pacchetti segnalati da npm prima | Dopo | Ambito residuo |
| --- | ---: | ---: | --- |
| Web e Alpha | 9 | 0 | Nessuna segnalazione nel registro npm al momento della verifica |
| Desktop | 18 | 0 | Verificati anche la creazione dell’archivio ASAR e l’installer NSIS per Windows x64 |
| Desktop Admin | 17 | 0 | Stesse verifiche del desktop |
| Strumenti Android | 12 | 0 | Verificata la generazione del progetto TWA senza chiavi reali |

Per ripetere il controllo, eseguire `npm audit --package-lock-only --ignore-scripts` nella radice, in `desktop`, `desktop-admin` e `tools/android`. Il conteggio include i pacchetti che dipendono da quello interessato. Con `--omit=dev` il risultato è zero sia nella radice sia nei due progetti desktop. SheetJS proviene dal CDN del produttore. La versione fissata è 0.20.3, successiva alle correzioni di [CVE-2023-30533](https://github.com/advisories/GHSA-4r6h-8v6p-xvw6) e [CVE-2024-22363](https://github.com/advisories/GHSA-5pgg-2g8v-p4x9).

- La build web usa `glob` 15.0.9 per Workbox 7.4.1. Dopo aggiornamenti di Workbox, riesaminare l’override e verificare che la cache includa l’app, i caratteri e gli script per l’avvio offline.
- I due progetti desktop usano Electron 44.13.3. Per il packaging con node-gyp 13 occorre Node `^22.22.2 || ^24.15.0 || >=26`. L’adattatore condiviso mantiene le callback di asar e rimraf usando glob 15. Il test copre [le esclusioni nei percorsi con parentesi graffe](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g). Eseguire `npm ci` e `npm test` in entrambe le cartelle.
- La [build Android](../tools/android/README.md) richiede JDK e SDK già installati. Gli estrattori [tar](https://github.com/advisories/GHSA-mhqm-9wj8-w7r4) e [extract-zip](https://github.com/advisories/GHSA-7pqw-9j4j-h8q3) sono stati rimossi. Le richieste di estrazione falliscono esplicitamente. Per le icone è sufficiente riconoscere PNG senza il [parser multimediale](https://github.com/advisories/GHSA-5v7r-6r5c-r473). Riesaminare gli adattatori a ogni aggiornamento delle librerie che li usano.
- Su Pages, `public/_headers` protegge le risorse statiche. Verificare le intestazioni effettive sull’origine, il rifiuto della lettura anonima del budget e l’avvio offline dopo l’aggiornamento. Il deploy precedente dell’Alpha è `132e59fe` (build 366, commit `32403a4`).

## Comportamenti da preservare

- La Home mostra subito il residuo della categoria selezionata. Il disponibile giornaliero deriva dai fondi registrati. Il riquadro Oggi confronta le spese variabili con la disponibilità di inizio giornata.
- Il saldo iniziale comprende quanto la persona dichiara di avere già ricevuto. Un reddito previsto non crea movimenti. Cambiare l’inizio del periodo mantiene la data originale del saldo e le revisioni di reddito.
- Una scadenza già pagata a cavallo di due periodi vale una volta sola. Calendario, bilancio, grafici e ricevuta usano il collegamento alla scadenza.
- Cambiare valuta richiede conferma quando esiste un budget. Le cifre in valuta base mantengono il valore numerico. I tassi generali vanno aggiornati. Il campo facoltativo `fxHistory` conserva i tassi storici del movimento per un eventuale ritorno alla valuta precedente.
- Le modifiche in attesa restano disponibili offline. Un aggiornamento dell’app rinvia il ricaricamento mentre sono aperti moduli o ci sono salvataggi incompleti.
- Per verificare due dispositivi, scollegarli entrambi e aggiungere su ciascuno un movimento sintetico diverso. Chiudere e riaprire offline. Ricollegare prima uno e poi l’altro a pochi secondi di distanza. Controllare che il primo riceva la seconda modifica senza ricarica. Confrontare le revisioni e i due backup, ripetere a ruoli invertiti e rimuovere soltanto le righe create per il test.
- La prima lettura al ritorno della rete è immediata. Un controllo dopo 12 secondi intercetta le modifiche arrivate poco dopo. A pagina visibile seguono controlli al massimo ogni minuto durante l’uso, sospesi dopo due minuti di inattività. Le letture aggiuntive rispettano moduli aperti, modifiche pendenti, conflitti e richieste di attesa del server.
- Una bozza aperta prima di un cambio valuta o della modifica dello stesso movimento da un’altra scheda resta consultabile. Salvataggio ed eliminazione vengono bloccati finché non viene riaperto il modulo.
- Il ripristino di un archivio verifica anche scadenze ricorrenti, capitale, storico e obiettivi dopo la migrazione. Un archivio incoerente viene respinto prima della sostituzione del budget.
- Due schede con la stessa generazione della sessione coordinano il rinnovo automatico. I comandi espliciti, compresa l’uscita, conservano il controllo di appartenenza della sessione e possono procedere mentre una vecchia richiesta è sospesa.
- Al passo 45 di `npm run e2e:alpha` il telefono B con budget invariato deve fare **1 lettura all’accesso, 1 alla riapertura e 0 scritture**. Il test esclude il servizio cambi esterno. Data e tassi identici non avviano un’altra sincronizzazione, mentre un aggiornamento effettivo richiede una lettura prima del salvataggio.

## Collaudo locale

Sono stati usati Chrome, account sintetici e il simulatore del progetto. Per le prove Alpha con piano mensile e notizie sono attivi `monthly-plan` e `cloud:news`.

| Area | Prove |
| --- | --- |
| Motore e applicazione | Vitest, TypeScript, lint con avvisi bloccanti, test statici di accessibilità e asset |
| Primo avvio e uso quotidiano | `tests/e2e.mjs`, inclusi affitto, input non valido, tastiera, importazione CSV ed Excel |
| Sincronizzazione e PWA | `tests/e2e-alpha.mjs`, inclusi perdita di rete, conflitti, sessioni scadute e aggiornamento con una modifica in attesa |
| Account | `tests/browser/run.mjs` a 390 e 1280 px, due schede, risposta tardiva, riavvio del browser offline e protezione delle notifiche |
| Piano, notizie e navigazione | `tests/e2e-alpha-plan.mjs` e `tests/e2e-tabbar.mjs`, temi chiaro e scuro, italiano, inglese, francese e spagnolo |
| Schermate | 17 viste a 320×568, 390×844, 768×1024, 844×390 e 1440×900. Verifica automatica con axe su un campione di pagine e pannelli |

Con due o tre schede aperte insieme e il rinnovo rallentato, otto prove consecutive hanno prodotto otto rinnovi e zero rifiuti. In una prova separata il client in attesa non ha richiesto ulteriori sincronizzazioni per 10 secondi dopo il salvataggio e per 7,5 secondi dopo il riavvio.

### Peso della build

Confronto locale con le stesse dipendenze, la stessa configurazione Alpha e una destinazione simulata. Il peso iniziale è la somma dei singoli file JavaScript referenziati direttamente da `app/index.html`, inclusi i precaricamenti, compressi separatamente con `gzipSync`. La cache completa comprende anche ciò che serve dopo l’avvio.

| Misura | Base | Revisione |
| --- | ---: | ---: |
| JavaScript iniziale | 818.543 byte | 796.056 byte |
| JavaScript iniziale gzip | 243.592 byte | 239.250 byte |
| Cache offline stimata da Workbox | 2.497,32 KiB | 2.518,13 KiB |

## Limiti

Le prove coprono il comportamento locale con dati simulati. Restano da verificare Safari e dispositivi fisici, la configurazione dei servizi reali e il ripristino di un archivio di produzione. Le scansioni automatiche di accessibilità coprono solo le schermate e le regole esaminate.

L’SDK Supabase 2.117.3 segnala come deprecata l’opzione `lock`. Prima di passare alla versione 3 occorrerà verificare di nuovo il rinnovo a due schede, la revoca e l’uscita durante un rinnovo sospeso. I test del simulatore e del browser coprono questi casi.

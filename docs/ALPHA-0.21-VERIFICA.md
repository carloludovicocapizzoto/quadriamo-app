# Quadriamo Alpha 0.21 · Verifica della revisione

Base di confronto `7ccc0ff`, sul ramo di Carlo `claude/alpha-protection-control-center`. Il ramo di revisione mantiene le funzionalità dell’Alpha su invito, i prezzi manuali e la distinzione tra Free e Pro. Il lavoro riguarda il client e il sito. Database, configurazione dei servizi e pubblicazione restano invariati.

## Comportamenti da preservare

- La Home mostra subito il residuo della categoria selezionata. Il disponibile giornaliero deriva dai fondi registrati. Il riquadro Oggi confronta le spese variabili con la disponibilità di inizio giornata.
- Il saldo iniziale comprende quanto la persona dichiara di avere già ricevuto. Un reddito previsto non crea movimenti. Cambiare l’inizio del periodo mantiene la data originale del saldo e le revisioni di reddito.
- Una scadenza già pagata a cavallo di due periodi vale una volta sola. Calendario, bilancio, grafici e ricevuta usano il collegamento alla scadenza.
- Cambiare valuta richiede conferma quando esiste un budget. Le cifre in valuta base mantengono il valore numerico. I tassi generali vanno aggiornati. Il campo facoltativo `fxHistory` conserva i tassi storici del movimento per un eventuale ritorno alla valuta precedente.
- Le modifiche in attesa restano disponibili offline. Un aggiornamento dell’app rinvia il ricaricamento mentre sono aperti moduli o ci sono salvataggi incompleti.
- Due schede con la stessa generazione della sessione coordinano il rinnovo automatico. I comandi espliciti, compresa l’uscita, conservano il controllo di appartenenza della sessione e possono procedere mentre una vecchia richiesta è sospesa.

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

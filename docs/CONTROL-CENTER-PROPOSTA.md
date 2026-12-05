# Control Center dell'Alpha — proposta (da approvare)

Stato: solo progetto su carta. Nessun codice, nessuna modifica al database.

## Perché

Oggi l'Alpha non ha un'area admin: la build Alpha la esclude, e il database Alpha non ha le tabelle di feedback e
statistiche. Ogni operazione di routine passa dall'SQL Editor di Supabase. Per esempio: chi è stato invitato, chi è
bloccato da una versione vecchia, quale account entra nel nuovo portafoglio.

Il Control Center serve a Carlo e Federico per gestire l'Alpha chiusa senza scrivere SQL e **senza mai vedere i soldi
di nessuno**.

## Regole

- **Mai dati finanziari:** niente importi, movimenti, categorie, nomi degli abbonamenti, documenti JSON degli utenti.
  Solo stati tecnici e conteggi.
- **Due ruoli:** Carlo (proprietario) e Federico (tecnico). Nessun altro.
- **Le azioni che cambiano qualcosa** (es. abilitare un account) chiedono conferma e finiscono in un registro: chi, cosa,
  quando, perché.
- **Sta fuori dall'app:** pagina separata per computer, mai nel menu dei tester.
- **Server:** l'autorizzazione la decide il server (RLS e funzioni con ruolo admin). Il pannello non apre permessi da
  solo.

## Cosa contiene (5 schede)

| Scheda | Cosa mostra | Cosa si può fare |
|---|---|---|
| **Rilascio** | I passi di Federico (HANDOFF §Ordine di rilascio): backup, restore, ponte del gateway, migrazione 007, frontend, account di prova. Ognuno è *fatto / da fare*, con data e firma. | Segnare un passo come fatto, con una nota. Non esegue nulla. |
| **Tester** | Per ogni invitato: email, ultimo accesso, versione dell'app, stato della sincronizzazione (ok / da aggiornare / bloccato). | Solo lettura. Gli inviti restano su Supabase. |
| **Portafoglio** | L'elenco degli account abilitati al nuovo registro degli investimenti (la lista della 007, vuota di serie). | Abilitare o revocare un account, con conferma e registro. |
| **Salute** | Conteggi del giorno: richieste rifiutate dal gateway, «aggiornamento richiesto», account vicini ai limiti giornalieri. | Solo lettura. |
| **Registro** | Tutte le azioni fatte dal pannello. | Solo lettura. Non si cancella. |

Le **segnalazioni** dei tester restano come oggi: un messaggio a chi li ha invitati. Un modulo dentro l'app sarebbe una
funzione nuova: se ne parla dopo.

## Cosa non fa

Non vede importi, non entra nell'account di un tester, non manda notifiche, non cambia prezzi o notizie, non crea
account e non tocca password.

## Ordine di lavoro

1. Carlo e Federico approvano o tagliano le schede.
2. **Interfaccia con dati inventati** (Claude): riusa il kit dell'admin attuale (`src/admin`) e il design system, senza
   collegarsi al server. Si guarda e si corregge.
3. **Parte server** (Federico, dopo backup, restore e 007): ruolo admin, funzioni in sola lettura per conteggi e stati,
   tabella del registro, funzione per l'elenco del portafoglio che riusa quella della 007.
4. Prove con dati inventati, poi in Alpha con un solo account di prova.

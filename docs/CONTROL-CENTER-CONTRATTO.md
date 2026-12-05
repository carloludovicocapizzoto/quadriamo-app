# Control Center Alpha — contratto con il server

Per Federico. La pagina c'è già (`src/admin/control/`). Qui sta cosa chiede al server: otto funzioni RPC. Finché ne manca
anche una sola (`PGRST202`), la pagina dice «non ancora attivo» e non mostra nulla. Nessuna di queste funzioni esiste:
le crei tu, dopo backup, restore e 007, con migrazione e gateway come preferisci.

Anteprima con dati inventati: `/admin/?centro=1&demo=1`. Collegata: `/admin/?centro=1`, solo con login email; il
codice amministratore non vale qui.

## Regole comuni

- **Ruolo:** tutte le funzioni sono `security definer` e verificano un ruolo Control Center lato server: solo Carlo e
  Federico. Chi non lo ha riceve `42501` (o un messaggio con `CC_FORBIDDEN`) e la pagina mostra «non hai i permessi».
- **Mai dati finanziari:** nessuna funzione legge `user_data` o `qsync_private.history` per restituire contenuti.
  Escono solo stati e conteggi.
- **Chi agisce:** lo stabilisce il server da `auth.uid()`. La pagina non lo manda mai.
- **Le scritture** (le 3 azioni) scrivono la voce del registro nella stessa transazione. Il registro è solo in
  aggiunta: niente update e niente delete, nemmeno per l'admin.
- **Gateway Alpha:** le 8 route vanno nell'allowlist solo per il ruolo Control Center.

## Letture (senza argomenti)

| RPC | Restituisce |
|---|---|
| `cc_release()` | `[{ id, done_at, done_by, note }]` solo per i passi fatti. `id` ∈ `backup, restore, gateway, migration, service, frontend`. L'elenco e l'ordine li decide l'app; passi fatti fuori ordine vengono rifiutati. |
| `cc_testers()` | `[{ email, last_seen, app_version, sync }]` con `sync` ∈ `ok, upgrade, blocked`. `last_seen` e `app_version` possono essere `null`. |
| `cc_portfolio()` | `["email", …]`: lo stesso elenco default-closed della 007 (`qsync_private.portfolio_accounts`). |
| `cc_health()` | `{ day: 'YYYY-MM-DD', rejected, upgrade_required, near_limit, reasons: { "motivo leggibile": n } }`, solo per oggi. Valori non numerici o negativi diventano 0. |
| `cc_audit()` | `[{ at, who, action, target, reason }]`, dalla più recente, con `action` ∈ `step, grant, revoke`. |

Le date sono ISO 8601 (`timestamptz` va bene). La pagina rifiuta email, stati, azioni e date non validi con «Risposta
del server non valida».

## Azioni

| RPC | Argomenti | Controlli lato server (gli stessi che la pagina fa prima) |
|---|---|---|
| `cc_mark_step(p_step text, p_note text)` | id del passo, nota ≥ 5 caratteri | Solo il prossimo passo non fatto; mai due volte. |
| `cc_portfolio_grant(p_email text, p_reason text)` | email minuscola, motivo ≥ 5 | I passi da `backup` a `service` devono essere fatti; solo tester già invitati; mai due volte. Riusa la stessa scrittura serializzata della 007. |
| `cc_portfolio_revoke(p_email text, p_reason text)` | email minuscola, motivo ≥ 5 | Solo se abilitato. Revoca serializzata come nella 007: nessun downgrade del ledger già promosso. |

Un errore torna con `message` leggibile in italiano, e la pagina lo mostra così com'è. Dopo ogni azione riuscita la
pagina rilegge tutto.

## Dove sta il codice

- `src/admin/control/model.ts`: le regole, uguali sulla pagina e sul server.
- `src/admin/control/api.ts`: i nomi delle RPC (`CC_RPC`) e i controlli sulle risposte.
- Prove: `model.test.ts` e `api.test.ts`. Usano un server finto, per vedere la pagina come si comporta con risposte
  corrette, funzioni mancanti, permessi negati e risposte strane.
- **Da decidere:** la build Alpha oggi esclude `/admin/`. Si può includere solo questa pagina, oppure aprirla in locale
  puntando a Supabase Alpha.

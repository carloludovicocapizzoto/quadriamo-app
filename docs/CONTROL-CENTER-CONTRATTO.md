# Control Center Alpha — architettura e contratto con il server

Per Federico. Oggi il Control Center è **solo locale e solo con dati sintetici** (`/centro/` in `npm run dev`, fuori da ogni
build). Nessuna di queste funzioni esiste, nessun dato reale viene letto o raccolto.

## Architettura definitiva

- **Portale web separato** dall'Alpha: un deploy a sé, con un proprio dominio e una propria CSP. Si collega allo stesso
  Supabase solo attraverso le funzioni `cc_*` qui sotto. Il codice sta già tutto in `src/control-center/` e si sposta
  così com'è.
- **Accesso:** solo account in una tabella di ruoli (`cc_admins(user_id, role)`), controllata lato server. Ogni
  funzione `cc_*` richiede anche **MFA attivo** (`auth.jwt()->>'aal' = 'aal2'`, TOTP di Supabase Auth, gratuito).
  Senza MFA si riceve `CC_FORBIDDEN`.
- **Niente codice amministratore**, niente `service_role` nel frontend. L'admin attuale ha il codice condiviso
  (`admin_keys`, header `x-admin-key`): qui non si riusa, perché è un segreto senza MFA.
- **Mai dati finanziari:** le funzioni non leggono `public.user_data`, `qsync_private.history`,
  `qsync_private.receipts.document`/`response`, né `public.profiles` (contiene `monthly_income`, `shares`, …). Escono
  solo stati e conteggi.
- **Registro:** `cc_audit_log`, solo in aggiunta (né update né delete, nemmeno per l'admin), scritto nella stessa
  transazione dell'azione.
- **Contro gli errori involontari:** ogni azione vuole un motivo; i passi si fanno solo in ordine; il portafoglio si
  apre solo dopo i passi da `backup` a `service`. Le stesse regole sono nella pagina (`model.ts`) e vanno ripetute sul
  server.

## Funzioni server: da dove prendono i dati

| RPC | Fonte | Note |
|---|---|---|
| `cc_release()` | nuova tabella `cc_release_steps` | Solo i passi fatti: `[{ id, done_at, done_by, note }]`; `id` ∈ `backup, restore, gateway, migration, service, frontend`. |
| `cc_testers()` | `auth.users` (email, `last_sign_in_at`) + `qsync_private.heads` (`paused`, `minimum_protocol`) | `[{ email, last_seen, app_version, sync }]`, con `sync` ∈ `ok, upgrade, blocked`. **Oggi il server non conosce la versione dell'app:** `app_version` resta `null` finché non decidiamo di registrarla (sarebbe una raccolta nuova). |
| `cc_portfolio()` | `qsync_private.portfolio_accounts` (007) | Email degli account con `enabled`. |
| `cc_health()` | `alpha_http.requests`, `qsync_private.daily_usage` + `policy` | `near_limit` si calcola già dai dati attuali. **I rifiuti del gateway e gli «aggiornamento richiesto» oggi non si contano:** finché non si aggiunge un contatore (raccolta nuova, da approvare), valgono 0. |
| `cc_audit()` | `cc_audit_log` | Dalla voce più recente: `[{ at, who, action, target, reason }]`. |
| `cc_mark_step(p_step, p_note)` | `cc_release_steps` + registro | Solo il prossimo passo; nota ≥ 5 caratteri. |
| `cc_portfolio_grant(p_email, p_reason)` | **riusa `qsync_private.set_portfolio_access(uid, true)` della 007** | Passi fino a `service` fatti; account invitato, `protected` e non in pausa; mai due volte. |
| `cc_portfolio_revoke(p_email, p_reason)` | **riusa `set_portfolio_access(uid, false)`** | Stessa serializzazione della 007: nessun downgrade del ledger promosso. |

Le date sono ISO 8601. La pagina rifiuta con «Risposta del server non valida» email, stati, azioni e date sbagliati, e
anche i passi fatti fuori ordine. Se manca anche una sola funzione (`PGRST202`) dice «non ancora attivo»; con `42501`
o `CC_FORBIDDEN` dice «non hai i permessi».

## Cosa si riusa dell'admin attuale (senza duplicare)

- **Interfaccia:** stile `az-*` (`src/admin/admin.css`), `Stat`, `Bars`, i formati delle date. L'export CSV con
  protezione dalle formule si riusa quando servirà.
- **Pannelli già fatti** per il database di produzione: Feedback, Segnalazioni, Errori, Uso, Dispositivi, Ricerca.
  Diventeranno i moduli futuri del Control Center leggendo funzioni `cc_*`, non le tabelle di oggi. Nell'Alpha queste
  raccolte sono spente e restano spente.
- **Da non riusare:** `is_admin()` con il codice condiviso, e `admin_*` che leggono tabelle di produzione.

## Moduli futuri (nessuno attivo, nessuna raccolta nuova)

| Modulo | Cosa serve prima |
|---|---|
| Servizi e sincronizzazione | Contatori di rifiuti ed errori nel gateway (aggregati per giorno, senza contenuti). |
| Quote, consumi, costi, avvisi | Lettura dei limiti del piano Supabase/Cloudflare; soglie decise da voi; nessun servizio a pagamento. |
| Sicurezza e incidenti | Registro degli accessi admin, scheda incidente (aperto/chiuso, azioni) nel registro. |
| Feedback e diagnostica dei tester | Riuso dei pannelli Feedback/Segnalazioni, con il consenso del tester. |
| Uso e adozione delle funzioni | Riuso del pannello Uso, solo con consenso e soglia minima di persone. |
| Consensi | Elenco dei consensi dati per tipo, con data; revoca dal tester. |
| Stato dei backup | Passi Rilascio `backup`/`restore` più data e impronta dell'ultimo backup, inseriti a mano. |
| Feature flags e builder visuale | Flag lato server per account (come la lista della 007), con registro; il builder viene dopo. |

## Dove sta il codice

- `src/control-center/model.ts`: le regole (uguali a quelle del server).
- `src/control-center/api.ts`: i nomi delle RPC (`CC_RPC`) e i controlli sulle risposte.
- Prove con server finto: `model.test.ts` e `api.test.ts`.
- Pagina: `centro/index.html` → `src/control-center/main.tsx`, servita solo da `npm run dev` e fuori dalle build.

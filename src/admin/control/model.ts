// Control Center dell'Alpha: regole pure e controllate. Nessun importo e nessun documento degli utenti passa di qui,
// solo stati tecnici. Ogni azione che cambia qualcosa vuole un motivo e finisce nel registro; un input non valido
// non viene corretto in silenzio: si ferma con un errore leggibile.

export type SyncState = 'ok' | 'upgrade' | 'blocked'
export interface ReleaseStep { id: string; title: string; detail: string; done_at: string | null; done_by: string | null; note: string | null }
export interface Tester { email: string; last_seen: string | null; app_version: string | null; sync: SyncState }
export interface Health { day: string; rejected: number; upgrade_required: number; near_limit: number; reasons: Record<string, number> }
export type AuditAction = 'step' | 'grant' | 'revoke'
export interface AuditEntry { at: string; who: string; action: AuditAction; target: string; reason: string }
export interface ControlState { steps: ReleaseStep[]; testers: Tester[]; portfolio: string[]; audit: AuditEntry[] }

/** I passi del rilascio, nell'ordine del file di consegna di Federico (HANDOFF_CARLO.md). */
export const RELEASE_STEPS: readonly Pick<ReleaseStep, 'id' | 'title' | 'detail'>[] = [
  { id: 'backup', title: 'Backup cifrato del database Alpha', detail: 'pg_dump cifrato con age, impronta SHA-256 e manifest. Lo fa il proprietario.' },
  { id: 'restore', title: 'Prova di ripristino isolata', detail: 'Ripristino su un PostgreSQL locale senza rete; controllo di schema, permessi e conteggi.' },
  { id: 'gateway', title: 'Ponte del gateway', detail: 'Le vecchie strade restano, la nuova funzione c’è ma nessun account la usa.' },
  { id: 'migration', title: 'Migrazione 007 con elenco vuoto', detail: 'Solo aggiunte, chiusa di serie: nessun account abilitato.' },
  { id: 'service', title: 'Verifica sul servizio', detail: 'Chi non è nell’elenco non ottiene nulla; le vecchie versioni continuano a sincronizzare.' },
  { id: 'frontend', title: 'Nuova app e un account di prova', detail: 'Un solo account inventato, due dispositivi, rete accesa e spenta.' },
]
/** Si abilita il portafoglio solo dopo questi passi. */
export const PORTFOLIO_GATE = ['backup', 'restore', 'gateway', 'migration', 'service'] as const

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const isIsoTime = (s: string) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s) && Number.isFinite(Date.parse(s))
const norm = (email: string) => email.trim().toLowerCase()

function need(ok: unknown, message: string): asserts ok { if (!ok) throw new Error(message) }
function check(who: string, reason: string, now: string) {
  need(who.trim(), 'Manca chi fa l’azione.')
  need(reason.trim().length >= 5, 'Scrivi il motivo (almeno 5 caratteri).')
  need(isIsoTime(now), 'Data dell’azione non valida.')
}
const log = (s: ControlState, e: AuditEntry): AuditEntry[] => [{ ...e, who: e.who.trim(), reason: e.reason.trim() }, ...s.audit]

export const stepDone = (s: ControlState, id: string) => s.steps.some(x => x.id === id && x.done_at)
/** Il primo passo non ancora fatto (null quando sono tutti fatti). */
export const nextStep = (s: ControlState) => s.steps.find(x => !x.done_at) ?? null
export const portfolioOpen = (s: ControlState) => PORTFOLIO_GATE.every(id => stepDone(s, id))

/** Segna un passo come fatto: solo il prossimo dell'elenco, mai saltando quelli prima. */
export function markStep(s: ControlState, id: string, who: string, note: string, now: string): ControlState {
  check(who, note, now)
  const step = s.steps.find(x => x.id === id)
  need(step, 'Passo sconosciuto.')
  need(!step.done_at, 'Questo passo è già fatto.')
  need(nextStep(s)?.id === id, 'Prima vanno fatti i passi precedenti.')
  return { ...s, steps: s.steps.map(x => x.id === id ? { ...x, done_at: now, done_by: who.trim(), note: note.trim() } : x),
    audit: log(s, { at: now, who, action: 'step', target: step.title, reason: note }) }
}

/** Abilita un tester al nuovo registro del portafoglio. Nell'Alpha vera lo decide il server: qui è l'anteprima. */
export function grantPortfolio(s: ControlState, email: string, who: string, reason: string, now: string): ControlState {
  check(who, reason, now)
  const e = norm(email)
  need(EMAIL.test(e), 'Email non valida.')
  need(portfolioOpen(s), 'Il portafoglio si apre solo dopo backup, ripristino, ponte, migrazione e verifica.')
  need(s.testers.some(t => norm(t.email) === e), 'Si abilitano solo tester già invitati.')
  need(!s.portfolio.includes(e), 'Questo account è già abilitato.')
  return { ...s, portfolio: [...s.portfolio, e], audit: log(s, { at: now, who, action: 'grant', target: e, reason }) }
}

export function revokePortfolio(s: ControlState, email: string, who: string, reason: string, now: string): ControlState {
  check(who, reason, now)
  const e = norm(email)
  need(s.portfolio.includes(e), 'Questo account non è abilitato.')
  return { ...s, portfolio: s.portfolio.filter(x => x !== e), audit: log(s, { at: now, who, action: 'revoke', target: e, reason }) }
}

/** Conteggi della salute: mai negativi, mai NaN (un dato rotto vale zero, non un numero inventato). */
export function cleanHealth(h: Health): Health {
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0)
  return { day: h.day, rejected: n(h.rejected), upgrade_required: n(h.upgrade_required), near_limit: n(h.near_limit),
    reasons: Object.fromEntries(Object.entries(h.reasons ?? {}).map(([k, v]) => [k, n(v)]).filter(([, v]) => (v as number) > 0)) }
}

/** Prova un'azione: se non è valida lo stato resta com'era e torna il messaggio da mostrare (mai un'eccezione alla pagina). */
export function attempt(s: ControlState, f: (s: ControlState, now: string) => ControlState, now: string): { state: ControlState; error: string } {
  try { return { state: f(s, now), error: '' } } catch (e) { return { state: s, error: e instanceof Error ? e.message : 'Azione non riuscita.' } }
}

export const SYNC_LABEL: Record<SyncState, string> = { ok: 'Sincronizza', upgrade: 'Da aggiornare', blocked: 'Bloccato' }
export const ACTION_LABEL: Record<AuditAction, string> = { step: 'Passo del rilascio', grant: 'Portafoglio abilitato', revoke: 'Portafoglio revocato' }

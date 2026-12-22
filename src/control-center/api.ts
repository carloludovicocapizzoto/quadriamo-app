// Control Center: cosa la pagina chiede al server (contratto in docs/CONTROL-CENTER-CONTRATTO.md).
// Le funzioni server le crea Federico; finché mancano, la pagina dice «non ancora attivo» e non mostra nulla di inventato.
// Le risposte sono controllate campo per campo: una risposta strana si ferma qui, non arriva allo schermo.
import { RELEASE_STEPS, cleanHealth, type AuditAction, type AuditEntry, type ControlState, type Health, type SyncState, type Tester } from './model'

export interface RpcResult { data: unknown; error: { code?: string; message: string } | null }
export type Rpc = (name: string, args?: Record<string, unknown>) => PromiseLike<RpcResult>

/** I nomi delle funzioni server: un solo posto, uguale al contratto. */
export const CC_RPC = {
  release: 'cc_release', testers: 'cc_testers', portfolio: 'cc_portfolio', health: 'cc_health', audit: 'cc_audit',
  markStep: 'cc_mark_step', grant: 'cc_portfolio_grant', revoke: 'cc_portfolio_revoke',
} as const

export type Load = { status: 'ready'; state: ControlState; health: Health } | { status: 'not-ready' } | { status: 'denied' } | { status: 'error'; message: string }

const MISSING = (e: RpcResult['error']) => !!e && (e.code === 'PGRST202' || /could not find the function/i.test(e.message))
const DENIED = (e: RpcResult['error']) => !!e && (e.code === '42501' || /CC_FORBIDDEN|permission denied/i.test(`${e.code} ${e.message}`))

class Bad extends Error {}
const bad = (what: string): never => { throw new Bad(`Risposta del server non valida (${what}).`) }
const obj = (v: unknown, what: string) => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : bad(what))
const arr = (v: unknown, what: string) => (Array.isArray(v) ? v : bad(what))
const str = (v: unknown, what: string) => (typeof v === 'string' && v.trim() ? v : bad(what))
const optStr = (v: unknown, what: string) => (v == null ? null : str(v, what))
const time = (v: unknown, what: string) => { const s = optStr(v, what); return s == null || Number.isFinite(Date.parse(s)) ? s : bad(what) }
const SYNC: readonly SyncState[] = ['ok', 'upgrade', 'blocked']
const ACTIONS: readonly AuditAction[] = ['step', 'grant', 'revoke']
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const email = (v: unknown, what: string) => { const e = str(v, what).trim().toLowerCase(); return EMAIL.test(e) ? e : bad(what) }

/** Passi del rilascio: l'elenco e l'ordine li decide l'app; il server dice solo quali sono fatti. */
export function parseRelease(v: unknown): ControlState['steps'] {
  const done = new Map(arr(v, 'rilascio').map(r => { const o = obj(r, 'passo'); return [str(o.id, 'passo'), o] as const }))
  for (const id of done.keys()) if (!RELEASE_STEPS.some(s => s.id === id)) bad(`passo sconosciuto ${id}`)
  let open = false
  return RELEASE_STEPS.map(s => {
    const o = done.get(s.id)
    const at = o ? time(o.done_at, 'data del passo') : null
    if (at && open) bad('passi fatti fuori ordine')
    if (!at) open = true
    return { ...s, done_at: at, done_by: at ? str(o!.done_by, 'autore del passo') : null, note: at ? str(o!.note, 'nota del passo') : null }
  })
}
export const parseTesters = (v: unknown): Tester[] => arr(v, 'tester').map(r => {
  const o = obj(r, 'tester')
  const sync = SYNC.find(x => x === o.sync) ?? bad('stato della sincronizzazione')
  return { email: email(o.email, 'email del tester'), last_seen: time(o.last_seen, 'ultimo accesso'), app_version: optStr(o.app_version, 'versione'), sync }
})
export const parsePortfolio = (v: unknown): string[] => [...new Set(arr(v, 'portafoglio').map(e => email(e, 'email del portafoglio')))]
export const parseAudit = (v: unknown): AuditEntry[] => arr(v, 'registro').map(r => {
  const o = obj(r, 'voce del registro')
  const action = ACTIONS.find(x => x === o.action) ?? bad('azione del registro')
  return { at: time(o.at, 'data del registro') ?? bad('data del registro'), who: str(o.who, 'autore'), action, target: str(o.target, 'oggetto'), reason: str(o.reason, 'motivo') }
})
export function parseHealth(v: unknown): Health {
  const o = obj(v, 'salute')
  const reasons = o.reasons == null ? {} : obj(o.reasons, 'motivi')
  return cleanHealth({ day: str(o.day, 'giorno'), rejected: o.rejected as number, upgrade_required: o.upgrade_required as number,
    near_limit: o.near_limit as number, reasons: reasons as Record<string, number> })
}

/** Legge tutte le schede insieme. Se manca anche una sola funzione server: «non ancora attivo», mai metà pagina. */
export async function loadControl(rpc: Rpc): Promise<Load> {
  const names = [CC_RPC.release, CC_RPC.testers, CC_RPC.portfolio, CC_RPC.health, CC_RPC.audit]
  try {
    const res = await Promise.all(names.map(n => rpc(n)))
    if (res.some(r => MISSING(r.error))) return { status: 'not-ready' }
    if (res.some(r => DENIED(r.error))) return { status: 'denied' }
    const failed = res.find(r => r.error)
    if (failed) return { status: 'error', message: failed.error!.message }
    const [release, testers, portfolio, health, audit] = res.map(r => r.data)
    return { status: 'ready', health: parseHealth(health),
      state: { steps: parseRelease(release), testers: parseTesters(testers), portfolio: parsePortfolio(portfolio), audit: parseAudit(audit) } }
  } catch (e) {
    return { status: 'error', message: e instanceof Bad ? e.message : 'Server non raggiungibile.' }
  }
}

/** Un'azione: chi la fa lo decide il server dalla sessione, mai la pagina. Torna l'errore da mostrare, o ''. */
export async function sendAction(rpc: Rpc, name: typeof CC_RPC.markStep | typeof CC_RPC.grant | typeof CC_RPC.revoke, args: Record<string, string>): Promise<string> {
  try {
    const { error } = await rpc(name, args)
    if (!error) return ''
    if (MISSING(error)) return 'Il Control Center non è ancora attivo sul server.'
    if (DENIED(error)) return 'Non hai i permessi per questa azione.'
    return error.message
  } catch { return 'Server non raggiungibile.' }
}

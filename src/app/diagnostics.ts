// Diario tecnico dell'app: gli ultimi passi (schermate, azioni, rallentamenti, rete, errori) restano in memoria
// sul dispositivo e partono solo dentro una segnalazione d'errore o una segnalazione del tester, così un problema
// si può ricostruire. Niente importi, testi o nomi: solo percorsi e tipi di azione.
import { currentScope, onScopeChange, personalKey } from '../store/scope'
import { ENV } from '../env'
import { isStandalone, osName, platform } from '../beta/device'
import { format, parse } from './router'
import type { Action } from '../store/types'

export type TrailKind = 'nav' | 'action' | 'slow' | 'net' | 'error'
/** `s`: secondi dall'apertura dell'app. */
export interface TrailEntry { s: number; kind: TrailKind; what: string }

const MAX = 40
const MAX_AGE_SECONDS = 24 * 60 * 60
const ACTIONS = new Set<Action['type']>([
  'load', 'addTx', 'updateTx', 'deleteTx', 'setSettings', 'deleteCategory', 'setFx', 'setInvestments',
  'addInbox', 'updateInbox', 'confirmInbox', 'ignoreInbox', 'togglePayday', 'setProfile', 'saveGoal',
  'deleteGoal', 'goalMoney', 'replace',
])
/** Gli unici nomi d'errore che possono uscire dal dispositivo: quelli standard del linguaggio e del browser. */
export const ERROR_CLASSES = new Set(['Error', 'EvalError', 'RangeError', 'ReferenceError', 'SyntaxError', 'TypeError', 'URIError',
  'AbortError', 'ConstraintError', 'DataCloneError', 'EncodingError', 'InvalidAccessError', 'InvalidStateError', 'NotAllowedError',
  'NotFoundError', 'NotReadableError', 'NotSupportedError', 'OperationError', 'QuotaExceededError', 'SecurityError', 'TimeoutError',
  'TransactionInactiveError', 'UnknownError', 'VersionError'])
const opened = performance.now()
// se la pagina è stata appena ricaricata (es. "Ricarica" dopo un errore), i passi di prima continuano qui:
// restano solo in questa scheda (sessionStorage) e si leggono una volta
const SAVED = 'q.trail'
const trail: TrailEntry[] = []

function safeRoute(value: string) {
  try { return format(parse(value.split('?')[0] || '#/')) } catch { return '#/' }
}

function safeWhat(kind: TrailKind, value: unknown): string | null {
  const text = typeof value === 'string' ? value : ''
  if (kind === 'nav') return safeRoute(text)
  if (kind === 'action') return ACTIONS.has(text as Action['type']) ? text : 'other'
  if (kind === 'net') return text === 'online' || text === 'offline' ? text : null
  if (kind === 'slow') return 'slow'
  if (kind === 'error') return ERROR_CLASSES.has(text) ? text : 'Error'
  return null
}

function cleanEntry(value: unknown): TrailEntry | null {
  if (!value || typeof value !== 'object') return null
  const entry = value as Partial<TrailEntry>
  if (!Number.isFinite(entry.s) || typeof entry.kind !== 'string') return null
  const what = safeWhat(entry.kind as TrailKind, entry.what)
  if (what === null) return null
  return { s: Math.max(0, Math.min(MAX_AGE_SECONDS, entry.s as number)), kind: entry.kind as TrailKind, what }
}

onScopeChange(() => {
  trail.length = 0
  try {
    const prev = JSON.parse(sessionStorage.getItem(personalKey(SAVED)) ?? '[]') as TrailEntry[]
    if (Array.isArray(prev)) {
      for (const raw of prev.slice(-MAX)) {
        const entry = cleanEntry(raw)
        if (entry) trail.push(entry)
      }
    }
  } catch { /* diario non disponibile */ }
})

const listeners = new Set<(e: TrailEntry) => void>()

export function note(kind: TrailKind, what: string) {
  const safe = safeWhat(kind, what)
  if (safe === null) return
  const e = cleanEntry({ s: Math.round((performance.now() - opened) / 100) / 10, kind, what: safe })
  if (!e) return
  trail.push(e)
  if (trail.length > MAX) trail.shift()
  for (const l of listeners) l({ ...e })
}
/** Chi vuole seguire il diario mentre si scrive (le statistiche di sessione). */
export const onNote = (fn: (e: TrailEntry) => void) => { listeners.add(fn) }
export const trailNow = (): TrailEntry[] => trail.map(e => ({ ...e }))
export const route = () => safeRoute(location.hash || '#/')

/** Il dispositivo e la build, per capire dove è successo. */
export function deviceInfo() {
  return {
    platform: platform(), os: osName(), installed: isStandalone(), lang: document.documentElement.lang || navigator.language,
    screen: `${screen.width}x${screen.height}@${devicePixelRatio}`, online: navigator.onLine,
    env: ENV.name, release: ENV.release, commit: ENV.commit,
  }
}

/** Ascolta schermate, rallentamenti (attese oltre 200 ms) e rete (una volta, all'avvio). */
export function watchDiagnostics() {
  note('nav', route())
  addEventListener('hashchange', () => note('nav', route()))
  addEventListener('pagehide', () => { try { sessionStorage.setItem(personalKey(SAVED, currentScope().scope), JSON.stringify(trail)) } catch { /* niente */ } })
  addEventListener('online', () => note('net', 'online'))
  addEventListener('offline', () => note('net', 'offline'))
  try {
    new PerformanceObserver(list => {
      for (const e of list.getEntries()) if (e.duration >= 200) note('slow', `${Math.round(e.duration)} ms su ${route()}`)
    }).observe({ type: 'longtask', buffered: true })
  } catch { /* Safari non conosce longtask */ }
}

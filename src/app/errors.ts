// Errori dell'app: se qualcosa si rompe, il report usa soltanto una classe standard, la route canonica,
// la build e il diario a valori finiti. Stack e messaggi arbitrari non vengono inviati o persistiti.
// Al massimo 5 combinazioni classe/schermata per apertura dell'app.
import { ENV } from '../env'
import { cloudFeature } from '../features'
import { scopedClient } from '../sync/scopedClient'
import { currentScope } from '../store/scope'
import { ERROR_CLASSES, deviceInfo, note, route, trailNow } from './diagnostics'

const sent = new Set<string>()
// rumore che non dice niente: estensioni del browser, script di terzi, sezioni non scaricate perché offline
const NOISE = /ResizeObserver loop|Script error\.?$|dynamically imported module|module script failed|Load failed|NetworkError|Failed to fetch/i

function safeErrorClass(value: unknown) {
  if (!(value instanceof Error)) return 'Error'
  return ERROR_CLASSES.has(value.name) ? value.name : 'Error'
}

export function reportError(e: unknown) {
  // Safari manda alcuni avvisi come testo, senza un oggetto Error
  const text = e instanceof Error ? e.message : typeof e === 'string' ? e : ''
  if (NOISE.test(text)) return
  const message = safeErrorClass(e)
  const page = route()
  const signature = `${message}|${page}`
  note('error', message)
  const lease = currentScope(), supabase = scopedClient(lease, true)
  if (!supabase || !navigator.onLine || sent.size >= 5 || sent.has(signature) || !cloudFeature('errorReports')) return
  sent.add(signature)
  const d = deviceInfo()
  const base = { message, stack: '', route: page, version: ENV.release,
    platform: `${d.os} ${d.installed ? 'app' : 'browser'}`.slice(0, 40) }
  const db = supabase
  // env, commit e diario arrivano con la migrazione 0024: prima di allora si manda l'errore senza
  void db.from('client_errors').insert({ ...base, env: ENV.name, commit: ENV.commit, trail: trailNow() })
    .then(({ error }) => error && lease.current() ? db.from('client_errors').insert(base) : null)
    .then(() => undefined, () => undefined)
}

/** Ascolta gli errori non gestiti (una volta, all'avvio). */
export function watchErrors() {
  addEventListener('error', e => reportError(e.error ?? e.message))
  addEventListener('unhandledrejection', e => reportError(e.reason))
}

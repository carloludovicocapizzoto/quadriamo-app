// Identità anonima del dispositivo e preferenze della beta (solo nel browser; niente dati del budget).
import { local } from '../storage'
// stats: v3 dal 22/12/2026. Le statistiche hanno un codice tutto loro (statsId): quello del dispositivo sta anche nelle
// notifiche e nelle segnalazioni, vicino all'account, e le renderebbe collegabili a una persona. Il testo della richiesta
// è cambiato, quindi a chi aveva detto sì si chiede di nuovo una volta; chi aveva detto no resta no.
const K = { device: 'quadriamo.device', stats: 'quadriamo.stats.v3', statsBefore: 'quadriamo.stats.v2', statsId: 'quadriamo.statsId', firstUse: 'quadriamo.firstUse',
            feedbackAt: 'quadriamo.feedbackAt', lastOpen: 'quadriamo.lastOpen' } as const

/** Un codice casuale; anche sui browser che non hanno randomUUID (iOS prima della 15.4). */
export const uuid = () => globalThis.crypto?.randomUUID?.() ??
  '00000000-0000-4000-8000-' + (Date.now().toString(16) + Math.random().toString(16).slice(2)).slice(-12).padStart(12, '0')

export function deviceId(): string {
  let id = local.get(K.device)
  if (!id) { id = uuid(); local.set(K.device, id) }
  return id
}

/** Consenso alle statistiche d'uso: 'yes' | 'no' | null (non ancora chiesto). */
export function statsConsent(): 'yes' | 'no' | null {
  const answer = local.json<{ answer?: unknown } | null>(K.stats, null)?.answer
  if (answer === 'yes' || answer === 'no') return answer
  return local.get(K.statsBefore) === 'no' ? 'no' : null
}
const consentListeners = new Set<() => void>()
/** Avvisa quando la risposta cambia: quello che è successo prima di un sì non si invia. */
export const onStatsConsent = (f: () => void) => { consentListeners.add(f) }
/** Salva la risposta con data e ora. Un no cancella anche il codice delle statistiche. */
export function setStatsConsent(answer: 'yes' | 'no') {
  local.setJson(K.stats, { answer, at: new Date().toISOString() })
  local.set(K.statsBefore, null)
  if (answer === 'no') { local.set(K.statsId, null); local.set(K.lastOpen, null) }
  consentListeners.forEach(f => f())
}
/** Il codice casuale delle sole statistiche: nasce al primo invio dopo il sì e non compare in nessun altro dato. */
export function statsId(): string {
  let id = local.get(K.statsId)
  if (!id) { id = uuid(); local.set(K.statsId, id) }
  return id
}

export function platform(): string {
  const ua = navigator.userAgent
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios'
  if (/Android/.test(ua)) return 'android'
  return 'desktop'
}
/** Sistema e versione, quando il browser li dice (iOS 18.1, Android 15, macOS, Windows). */
export function osName(): string {
  const ua = navigator.userAgent
  const ios = /OS (\d+)[_.](\d+)/.exec(ua)
  if (platform() === 'ios') return ios ? `iOS ${ios[1]}.${ios[2]}` : 'iOS'
  const android = /Android (\d+(?:\.\d+)?)/.exec(ua)
  if (android) return `Android ${android[1]}`
  return /Mac/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'altro'
}

/** App installata: dalla Home/Dock, oppure l'app per computer (Mac/Windows) che si presenta come "QuadriamoDesktop". */
export const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true ||
  /QuadriamoDesktop\//.test(navigator.userAgent) || 'quadriamoDesktop' in window

/** Il "ping" giornaliero parte una volta al giorno. */
export function firstOpenToday(today: string): boolean {
  if (local.get(K.lastOpen) === today) return false
  local.set(K.lastOpen, today)
  return true
}

/** Promemoria per il feedback: dopo 10 giorni dal primo uso, poi ogni 10 giorni dall'ultima richiesta. */
const FEEDBACK_EVERY_DAYS = 10
export function feedbackDue(now = Date.now()): boolean {
  const first = Number(local.get(K.firstUse) ?? 0)
  if (!first) { local.set(K.firstUse, String(now)); return false }
  const last = Number(local.get(K.feedbackAt) ?? 0) || first
  return now - last >= FEEDBACK_EVERY_DAYS * 864e5
}
export const markFeedbackAsked = (now = Date.now()) => local.set(K.feedbackAt, String(now))

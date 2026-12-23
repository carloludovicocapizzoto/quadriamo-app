// Notifiche push. Ogni iscrizione appartiene a un account: sul telefono lo dice "quadriamo.push" (IndexedDB), sul server
// user_id, scritto con l'accesso verificato. Il service worker (public/push-account-v3.js) mostra solo quelle che
// combaciano. Se l'account collegato cambia, l'iscrizione si annulla. Su iPhone funzionano solo con l'app nella Home.
import { del, get, set } from 'idb-keyval'
import { useSyncExternalStore } from 'react'
import { ENV } from '../env'
import { ISOLATION_WORKER } from '../pushProtocol'
import { personal, personalFor } from '../storage'
import { currentScope, onScopeChange, personalKey, type ScopeLease } from '../store/scope'
import { AUTH_KEY, AUTH_NAMESPACE } from '../sync/client'
import { storedAuthSession } from '../sync/offlineSession'
import { scopedClient } from '../sync/scopedClient'
import { deviceId } from './device'
import { track } from './telemetry'

const OWNER = 'quadriamo.push', WANTED = 'q.push', TOUCHED = 'q.touched'
interface PushOwner { owner: string; prefix: string; endpoint: string }

/** Nell'Alpha, e dove manca la chiave pubblica, le notifiche non ci sono. */
export const pushPaused = () => ENV.name === 'alpha' || !ENV.vapidKey
export const pushSupported = () => !pushPaused() && !!ENV.supabase && currentScope().scope.kind === 'account'
  && typeof navigator !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in globalThis && 'Notification' in globalThis

/** Chi ha la sessione salvata su questo dispositivo: vale anche all'avvio, prima che l'app l'abbia aperta. */
function signedIn(): string | null {
  if (!ENV.supabase) return null
  try { return storedAuthSession(AUTH_KEY, AUTH_NAMESPACE, ENV.supabase.url)?.user.id ?? null } catch { return null }
}
async function ownerFor(lease: ScopeLease): Promise<PushOwner | null> {
  const saved = await get<PushOwner>(OWNER).catch(() => undefined)
  if (pushPaused() || !saved?.owner || saved.owner !== signedIn()) return null
  return lease.scope.kind === 'account' && lease.scope.owner !== saved.owner ? null : saved
}

export type PushIsolation = 'checking' | 'safe' | 'retired' | 'error'
let isolation: PushIsolation = 'checking'
let running: Promise<void> | null = null
let retired = false
const listeners = new Set<() => void>()
const publish = (value: PushIsolation) => { isolation = value; listeners.forEach(f => f()) }
export const pushIsolationSnapshot = () => isolation
export const usePushIsolation = () => useSyncExternalStore(f => { listeners.add(f); return () => { listeners.delete(f) } }, pushIsolationSnapshot)

/** Ritira i worker precedenti e le iscrizioni che non sono dell'account collegato, anche senza rete.
 *  Nessuna revoca usa il token di un altro account: il server toglie da solo gli indirizzi annullati. */
export function quarantinePersonalPush(): Promise<void> {
  currentScope()                              // se nasce adesso avvisa chi ascolta, che passa da qui
  if (running) return running
  if (isolation === 'error') publish('checking')
  running = (async () => {
    if (typeof navigator === 'undefined' || !navigator.serviceWorker) { publish('safe'); return }
    const scope = new URL(ENV.base, location.origin).href
    const safeWorker = new URL(ISOLATION_WORKER, scope).href
    let failed: boolean, lease: ScopeLease
    // se nel frattempo l'account cambia, si ricontrolla per quello nuovo
    do {
      lease = currentScope(); failed = false
      const mine = await ownerFor(lease)
      if (!mine) await del(OWNER).catch(() => undefined)      // prima di tutto: da qui il worker non mostra più niente
      const registrations = await navigator.serviceWorker.getRegistrations()
      await Promise.all(registrations.filter(reg => reg.scope === scope).map(async reg => {
        const workers = [reg.active, reg.waiting, reg.installing].filter((worker): worker is ServiceWorker => !!worker)
        const unsafe = workers.some(worker => worker.scriptURL !== safeWorker)
        const missingApiSafe = ENV.name === 'alpha' && !unsafe
        try {
          const manager = reg.pushManager
          const sub = typeof manager?.getSubscription === 'function' ? await manager.getSubscription() : null
          if (sub && mine && !unsafe && sub.endpoint === mine.endpoint) return
          // In the Alpha the recognized worker cannot display personal push and subscriptions stay paused.
          // Only the clean Alpha origin may tolerate missing APIs with no worker or its known-safe worker.
          // Historical production and legacy/unknown workers still fail closed, except where the whole browser has no
          // push or notifications (an iPhone Safari tab): there nothing can have been subscribed or shown.
          if (typeof reg.getNotifications === 'function') {
            const notifications = await reg.getNotifications()
            notifications.forEach(n => n.close())
          } else if (!missingApiSafe && 'Notification' in globalThis) failed = true
          if (typeof manager?.getSubscription === 'function') {
            if (sub && (typeof sub.unsubscribe !== 'function' || !await sub.unsubscribe())) failed = true
          } else if (!missingApiSafe && 'PushManager' in globalThis) failed = true
        } catch { failed = true }
        if (unsafe) {
          // Il vecchio script non può essere aggiornato offline. Rimuovere la registrazione interrompe i nuovi push.
          try { if (!await reg.unregister()) failed = true; else retired = true } catch { failed = true }
        }
      }))
    } while (!lease.current())
    publish(failed ? 'error' : retired ? 'retired' : 'safe')
    if (failed) throw Error('push isolation not verified')
  })().catch(e => { publish('error'); throw e }).finally(() => { running = null })
  return running
}

onScopeChange(() => { publish('checking'); void quarantinePersonalPush().catch(() => undefined) })

function keyBytes(base64url: string): Uint8Array {
  const raw = atob((base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, c => c.charCodeAt(0))
}

// cambia quando qui le notifiche si accendono o si spengono: promemoria e preferenze ripartono subito
let changes = 0
const changeListeners = new Set<() => void>()
const changed = () => { changes++; changeListeners.forEach(f => f()) }
export const usePushChanges = () => useSyncExternalStore(f => { changeListeners.add(f); return () => { changeListeners.delete(f) } }, () => changes)

/** L'iscrizione di questo dispositivo, solo se è dell'account aperto. */
async function mySubscription(lease = currentScope()): Promise<PushSubscription | null> {
  if (!pushSupported() || Notification.permission !== 'granted') return null
  const mine = await ownerFor(lease)
  const sub = mine && await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()
  return sub && sub.endpoint === mine.endpoint ? sub : null
}
export const pushEnabled = async (): Promise<boolean> => !!await mySubscription()

/** Iscrive il dispositivo per l'account aperto. Se l'account cambia o il server rifiuta, non resta niente a metà. */
async function bind(lease: ScopeLease, lang: string): Promise<boolean> {
  await quarantinePersonalPush()
  const reg = await navigator.serviceWorker.ready
  const before = await mySubscription(lease)
  const sub = before ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(ENV.vapidKey!) as BufferSource })
  try {
    const keys = sub.toJSON().keys
    const { error } = await scopedClient(lease)!.rpc('save_push_subscription', {
      p_endpoint: sub.endpoint, p_p256dh: keys?.p256dh ?? '', p_auth: keys?.auth ?? '', p_device: deviceId(), p_lang: lang,
    })
    if (error) throw error
    lease.assert()
    await set(OWNER, { owner: lease.scope.owner!, prefix: personalKey('', lease.scope), endpoint: sub.endpoint } satisfies PushOwner)
    lease.assert()
    if (!before) changed()
    return true
  } catch (e) {
    if ((await get<PushOwner>(OWNER).catch(() => undefined))?.endpoint === sub.endpoint) {
      if (lease.current()) throw e                      // era già attiva: senza rete si riprova alla prossima apertura
      await del(OWNER).catch(() => undefined)
    }
    await sub.unsubscribe().catch(() => false)
    if (!lease.current()) return false
    throw e
  }
}

/** Chiede il permesso e iscrive il dispositivo. Restituisce false se l'utente rifiuta. */
export async function enablePush(lang: string): Promise<boolean> {
  const lease = currentScope()
  if (!pushSupported() || (await Notification.requestPermission()) !== 'granted' || !lease.current() || !await bind(lease, lang)) return false
  personalFor(lease.scope).set(WANTED, 'on')
  void track('push_on')
  return true
}

/** All'apertura: chi le aveva accese con questo account le ritrova accese. Non chiede mai il permesso. */
export async function syncPush(lang: string): Promise<void> {
  const lease = currentScope()
  try {
    await quarantinePersonalPush()
    if (lease.current() && pushSupported() && Notification.permission === 'granted' && personal.get(WANTED) === 'on') await bind(lease, lang)
  } catch { /* offline: si riprova alla prossima apertura */ }
}

export async function disablePush(): Promise<void> {
  const lease = currentScope(), sub = await mySubscription(lease)
  personalFor(lease.scope).set(WANTED, null)
  await del(OWNER).catch(() => undefined)
  try { if (sub) await scopedClient(lease)?.rpc('remove_push_subscription', { p_endpoint: sub.endpoint }) } catch { /* offline: il server la toglie al primo invio */ }
  await quarantinePersonalPush()
  changed()
}

/** Dice al server che oggi l'utente ha aggiornato Quadriamo (solo la data), così non riceve il promemoria "a sorpresa". */
export async function touchPush(day: string): Promise<void> {
  const lease = currentScope()
  try {
    if (personal.get(TOUCHED) === day) return
    const sub = await mySubscription(lease)
    if (!sub) return
    const { error } = await scopedClient(lease)!.rpc('touch_push', { p_endpoint: sub.endpoint, p_day: day })
    if (!error) personalFor(lease.scope).set(TOUCHED, day)
  } catch { /* offline: si riprova */ }
}

/** Le categorie accese per questo dispositivo, sul server. */
export async function savePushPrefs(p: { morning: boolean; news: boolean; nudge: boolean; reminders: boolean }): Promise<void> {
  const lease = currentScope(), sub = await mySubscription(lease)
  if (sub) await scopedClient(lease)!.rpc('set_push_prefs', { p_endpoint: sub.endpoint, p_morning: p.morning, p_news: p.news, p_nudge: p.nudge, p_reminders: p.reminders })
}

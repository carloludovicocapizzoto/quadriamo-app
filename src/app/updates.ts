// Aggiornamenti senza attrito: l'app installata non aspetta di essere riaperta da zero (su iPhone può restare
// in secondo piano per giorni). Se arriva una nuova versione mentre si scrive, il worker è già pronto:
// si rimanda la ricarica al prossimo rientro sicuro, senza interrompere il lavoro o perdere modifiche locali.
import { registerSW } from 'virtual:pwa-register'
import { ENV } from '../env'
import { local } from '../storage'
import { cachedAccountStore } from '../store/accountStore'
import { currentScope } from '../store/scope'
import { composerSnapshot } from './composer'

const SEEN = 'q.seenRelease'

/** Anche il ripristino automatico della rete deve rispettare i moduli aperti.
 * Il compositore è già attivo nel fotogramma prima che venga montato il pannello. */
export function canAutoReload() {
  if (composerSnapshot().open || document.querySelector('form, [role="dialog"], input:not([type="hidden"]), textarea, [contenteditable="true"]')) return false
  const snapshot = cachedAccountStore(currentScope().scope)?.getSnapshot()
  return !snapshot?.dirty && !snapshot?.error
}

export function watchUpdates() {
  if (!('serviceWorker' in navigator) || ENV.name === 'development') return
  let pending = false
  const reloadWhenSafe = () => {
    pending = true
    if (document.visibilityState !== 'visible' || !canAutoReload()) return
    pending = false
    window.location.reload()
  }
  registerSW({
    immediate: true,
    onNeedReload: reloadWhenSafe,
    onRegisteredSW(_url, reg) {
      if (!reg) return
      const check = () => {
        if (document.visibilityState !== 'visible') return
        if (pending) return reloadWhenSafe()
        if (navigator.onLine && !reg.installing) void reg.update().catch(() => undefined)
      }
      document.addEventListener('visibilitychange', check)
      window.addEventListener('online', check)
      setInterval(check, 60 * 60e3)
    },
  })
}

/** La versione appena arrivata, da annunciare una volta: ai tester a ogni build, agli altri a ogni versione. */
export function newRelease(): string | null {
  const seen = local.get(SEEN)
  local.set(SEEN, ENV.release)
  if (!seen) return null   // primo avvio: niente da annunciare
  const changed = ENV.flags.tester ? seen !== ENV.release : seen.split('+')[0] !== ENV.version
  return changed ? ENV.label : null
}

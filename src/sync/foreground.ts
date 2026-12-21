import type { AccountSnapshot } from '../store/accountStore'

// Il primo dispositivo che rientra online può aver già letto il budget quando
// il secondo invia le sue modifiche. Ripassiamo dopo 12 s, poi al massimo una
// volta al minuto durante l'uso. Ogni lettura scarica l'intero documento.
const MINUTE = 60_000
export function canRefresh({ cloud, dirty, error, state }: AccountSnapshot) {
  return !!state.data && !dirty && !error && cloud?.status === 'ok' && !cloud.pending
    && !cloud.conflict && !cloud.cooldownUntil && !cloud.portfolioWritesBlocked
}

export function followRemote(refresh: () => void, lastAttempt: () => number) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let activeAt = Date.now()
  const visible = () => document.visibilityState === 'visible' && navigator.onLine
  const stop = () => { clearTimeout(timer); timer = undefined }
  function schedule(delay: number) {
    stop()
    if (!visible()) return
    timer = setTimeout(() => {
      timer = undefined
      if (!visible() || Date.now() - activeAt > 2 * MINUTE) return
      // Un salvataggio o un rientro in primo piano ha già riletto il cloud.
      if (Date.now() - lastAttempt() >= Math.min(delay, 10_000)
        && !document.querySelector('[role="dialog"], form, input:focus, textarea:focus, [contenteditable="true"]')) refresh()
      schedule(MINUTE)
    }, delay)
  }
  const activity = () => {
    activeAt = Date.now()
    if (timer === undefined) schedule(activeAt - lastAttempt() >= MINUTE ? 1500 : MINUTE)
  }
  const online = () => { activeAt = Date.now(); schedule(12_000) }
  const visibility = () => { activeAt = Date.now(); schedule(MINUTE) }
  const events = ['pointerdown', 'keydown', 'focus', 'hashchange'] as const
  for (const event of events) window.addEventListener(event, activity)
  window.addEventListener('online', online)
  window.addEventListener('offline', stop)
  document.addEventListener('visibilitychange', visibility)
  schedule(MINUTE)
  return () => {
    stop()
    for (const event of events) window.removeEventListener(event, activity)
    window.removeEventListener('online', online)
    window.removeEventListener('offline', stop)
    document.removeEventListener('visibilitychange', visibility)
  }
}

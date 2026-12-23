// Effetti di contorno dell'app, uno per hook: ognuno fa una cosa sola.
import { useEffect } from 'react'
import { safeToSpend, type MonthResult, type Streak } from '../engine'
import { ENTRY } from '../entry'
import { saveMorningSnapshot } from '../beta/morning'
import { syncPush, touchPush, usePushChanges } from '../beta/push'
import { firstOpenToday, statsConsent } from '../beta/device'
import { track } from '../beta/telemetry'
import { refreshPlan } from '../billing/plan'
import type { AppData } from '../store/state'
import { bucketName } from '../ui/names'
import type { I18n } from '../i18n/core'
type T = I18n['t']
import { navigate } from './router'
import { openExpenseShortcut } from './composer'
import { toast } from './toast'
import { ENV } from '../env'
import { newRelease } from './updates'
import { notifyPrefs, syncPushPrefs, syncReminders } from '../beta/reminders'
import { goalEvents, todayIso, type Goal, type Settings } from '../engine'

/** Avvio: vecchi indirizzi, pagina d'ingresso dai link (?join=, ?tab=news), indirizzo pulito, installazione. */
export function useBootstrap() {
  useEffect(() => {
    if (ENTRY.get('admin') === '1') { window.location.replace(`${ENV.base}admin/`); return }
    if (ENTRY.get('join')) navigate({ tab: 'profile', page: 'shared' }, { replace: true })
    else if (ENTRY.get('tab') === 'news') navigate({ tab: 'news' }, { replace: true })
    else openExpenseShortcut(ENTRY)
    // i parametri servono una volta sola: si tolgono dall'indirizzo, la pagina (#/...) resta
    if (window.location.search) window.history.replaceState(window.history.state, '', window.location.pathname + window.location.hash)
    const onInstalled = () => { void track('install') }
    window.addEventListener('appinstalled', onInstalled)
    return () => window.removeEventListener('appinstalled', onInstalled)
  }, [])
}

/** Dopo un aggiornamento: un messaggio breve con la versione nuova (una volta). */
export function useUpdatedNotice(t: T) {
  useEffect(() => {
    const v = newRelease()
    if (v) toast(t('upd.done', { v }), 3500)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- una volta all'avvio
  }, [])
}

/** Ritorno dalla pagina di pagamento: messaggio e piano riletto (la conferma arriva a Stripe e poi al server). */
export function useProReturn(t: T) {
  useEffect(() => {
    const pro = ENTRY.get('pro')
    if (!pro) return
    toast(t(pro === 'ok' ? 'pro.welcome' : 'pro.canceled'), 4000)
    if (pro === 'ok') { refreshPlan(); setTimeout(refreshPlan, 4000) }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- una volta all'avvio
  }, [])
}

/** Riepilogo per la notifica del mattino: resta sul dispositivo, il server non vede importi. */
export function useMorningSnapshot(data: AppData | null, month: MonthResult | null, streak: Streak | null, today: string, lang: string, t: T) {
  useEffect(() => {
    if (!data || !month || data.demo) { void saveMorningSnapshot(null); return }
    const items = safeToSpend(month, data.settings, today).map(x => ({
      name: bucketName(data.settings.buckets.find(b => b.id === x.bucketId)!, t), free: Math.max(0, x.free) }))
    void saveMorningSnapshot({ lang, currency: data.settings.currency, end: month.period.end, items, updatedAt: new Date().toISOString(),
      streak: streak?.count ?? 0, lastActive: data.activity?.at(-1) })
  }, [data, month, today, lang, t, streak])
}

/** Iscrizione alle notifiche riallineata all'apertura; "oggi ho aggiornato" al server (solo la data). */
export function usePushSync(lang: string, doneToday: boolean, today: string, demo: boolean) {
  const pushChanges = usePushChanges()
  useEffect(() => { void syncPush(lang) }, [lang])
  useEffect(() => { if (doneToday && !demo) void touchPush(today) }, [doneToday, today, demo, pushChanges])
}

/** Promemoria del calendario e categorie delle notifiche sul server: dopo ogni modifica (un attimo dopo l'ultima) e all'apertura.
 *  Mai con i dati di esempio. */
export function useReminderSync(settings: Settings, goals: Goal[] | undefined, goalTitle: (name: string) => string, lang: string, demo: boolean) {
  const { events, notify, currency } = settings, pushChanges = usePushChanges()
  useEffect(() => {
    if (demo) return
    const id = setTimeout(() => {
      const prefs = notifyPrefs(notify)
      // anche le scadenze degli obiettivi, una settimana prima
      const all = [...events, ...goalEvents(goals, todayIso(), goalTitle)]
      void syncReminders(all, prefs, currency, lang).catch(() => undefined)
      void syncPushPrefs(prefs).catch(() => undefined)
    }, 1500)
    return () => clearTimeout(id)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- goalTitle cambia solo con la lingua
  }, [events, goals, notify, currency, lang, demo, pushChanges])
}

/** Statistiche d'uso (solo con consenso): una fotografia al giorno con soli conteggi. Restituisce l'invio manuale. */
export function useDailyPing(data: AppData | null, loaded: boolean, signedIn: boolean, today: string, lang: string) {
  const ping = (yes = statsConsent() === 'yes') => {
    if (!yes || !data || data.demo || !firstOpenToday(today)) return
    const months = new Set(data.transactions.map(x => x.date?.slice(0, 7)).filter(Boolean))
    void track('open', { txCount: data.transactions.length, monthsUsed: months.size, signedIn, lang })
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- una volta per caricamento dei dati
  useEffect(() => { if (loaded) ping() }, [loaded, !!data])
  return ping
}

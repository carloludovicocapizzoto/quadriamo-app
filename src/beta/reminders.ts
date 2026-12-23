// Promemoria del calendario: il telefono li calcola (engine/reminders) e, se qui le notifiche sono accese, manda al server
// solo l'ora e i nomi degli eventi (tabella push_reminders, 0029). Gli importi restano nell'archivio dell'account sul telefono.
import { set } from 'idb-keyval'
import { DEFAULT_NOTIFY, planReminders, type CalEvent, type NotifyPrefs } from '../engine'
import { currentScope, personalKey } from '../store/scope'
import { scopedClient } from '../sync/scopedClient'
import { pushEnabled, savePushPrefs } from './push'

export const notifyPrefs = (p: NotifyPrefs | undefined): NotifyPrefs => ({ ...DEFAULT_NOTIFY, ...p })
const pad = (n: number) => String(n).padStart(2, '0')
const localTime = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`

/** Salva gli importi per il service worker e sostituisce sul server i promemoria dei prossimi giorni. */
export async function syncReminders(events: CalEvent[], prefs: NotifyPrefs, currency: string, lang: string): Promise<void> {
  const lease = currentScope()
  if (lease.scope.kind !== 'account' && lease.scope.kind !== 'local') return
  const amounts = Object.fromEntries(events.filter(e => e.amount != null).map(e => [e.title, e.amount]))
  try { await set(personalKey('quadriamo.reminders', lease.scope), { lang, currency, amounts }) } catch { /* non disponibile */ }
  if (!await pushEnabled() || !lease.current()) return
  // l'ora locale del telefono diventa un istante preciso (il server ragiona in UTC)
  const rows = planReminders(events, prefs, localTime(new Date())).map(p => ({ at: new Date(p.at).toISOString(), day: p.date, titles: p.titles }))
  await scopedClient(lease)!.rpc('replace_reminders', { p_rows: rows })
}

export const syncPushPrefs = (prefs: NotifyPrefs) => savePushPrefs(prefs)

// I dettagli tecnici di una segnalazione dell'Alpha (ui/beta/AlphaReport): si copiano nel messaggio a chi ha invitato il tester.
import type { deviceInfo } from '../app/diagnostics'

/** Solo dati tecnici: versione, dispositivo, stato della sincronizzazione. Mai importi, descrizioni, email o identificativi. */
export function technicalDetails(d: ReturnType<typeof deviceInfo>, sync: { status: string }, cloud: {
  status?: string; base?: { revision: string } | null; pending?: unknown; conflict?: { paths: string[] } | null; recovery?: unknown[]; cooldownUntil?: string
} | null | undefined, storageError: string | null | undefined, worker: boolean, now = new Date()) {
  const syncStatuses = new Set(['idle', 'syncing', 'ok', 'reconciled', 'error', 'offline', 'pending', 'conflict', 'upgrade', 'paused'])
  const cloudStatuses = new Set(['idle', 'ready', 'syncing', 'ok', 'reconciled', 'error', 'offline', 'pending', 'conflict', 'upgrade', 'paused'])
  const syncStatus = syncStatuses.has(sync.status) ? sync.status : 'non disponibile'
  const cloudStatus = cloud?.status && cloudStatuses.has(cloud.status) ? cloud.status : '—'
  const revision = cloud?.base?.revision && /^\d{1,20}$/.test(cloud.base.revision) ? cloud.base.revision : '—'
  return [
    `Quadriamo ${d.release} (${d.env}, ${String(d.commit).slice(0, 7)})`,
    `${d.os} · ${d.installed ? 'app installata' : 'browser'} · ${d.screen} · ${d.lang} · ${d.online ? 'online' : 'offline'} · service worker ${worker ? 'sì' : 'no'}`,
    `Sincronizzazione: ${syncStatus}; cloud ${cloudStatus}, revisione ${revision}, in attesa ${cloud?.pending ? 'sì' : 'no'}, conflitti ${cloud?.conflict?.paths.length ?? 0}, copie di recupero ${cloud?.recovery?.length ?? 0}, attesa ${cloud?.cooldownUntil ? 'sì' : 'no'}`,
    `Archivio locale: ${storageError ? 'errore' : 'ok'}`,
    `Ora: ${now.toISOString()}`,
  ].join('\n')
}

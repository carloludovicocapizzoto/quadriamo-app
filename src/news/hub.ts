// Knowledge Hub: i contenuti raccolti dal server (tabella news_items, sola lettura) con la loro fonte.
// Tenuti 20 minuti sul telefono, e anche offline. Se la raccolta non è ancora attiva, null: la schermata usa i titoli di prima.
import { ENV } from '../env'
import type { ImageRights } from '../../supabase/functions/_shared/alpha-news-policy'
import { personal as local } from '../storage'
import { currentScope } from '../store/scope'

export type Format = 'article' | 'research' | 'video' | 'podcast'
export type Level = 'beginner' | 'intermediate' | 'advanced'
export interface HubItem {
  id: string; title: string; excerpt: string | null; link: string; thumb: string | null; published: string; lang: string
  format: Format; categories: string[]; level: Level; minutes: number | null; relevance: number; cluster: string | null; crypto: boolean
  source: ImageRights & { rights_reference?: string | null; attribution?: string | null; licence_name?: string | null; licence_url?: string | null; name: string; kind: string; paywall: boolean; trust: number; country?: string | null }
}
const KEY = 'q.hub'
const FRESH_MS = 20 * 60e3

/** Come è andato il caricamento: serve alla schermata per dire «nessuna notizia», «errore, riprova» o «offline»
 *  invece di uno scheletro di caricamento che non finisce mai. */
export type HubStatus = 'ok' | 'cached' | 'empty' | 'error' | 'offline'
export interface HubResult { items: HubItem[] | null; status: HubStatus }
/** Oltre questo tempo la richiesta si interrompe: il gateway o la rete possono non rispondere mai. */
export const HUB_TIMEOUT_MS = 12_000

export async function loadHub(lang: string, force = false): Promise<HubItem[] | null> {
  return (await loadHubResult(lang, force)).items
}

export async function loadHubResult(lang: string, force = false, timeoutMs = HUB_TIMEOUT_MS): Promise<HubResult> {
  const lease = currentScope()
  const cached = local.json<{ lang: string; at: number; items: HubItem[] } | null>(KEY, null)
  const fallback = (status: HubStatus): HubResult => cached?.lang === lang ? { items: cached.items, status: 'cached' } : { items: null, status }
  if (!force && cached?.lang === lang && Date.now() - cached.at < FRESH_MS) return { items: cached.items, status: 'cached' }
  if (!navigator.onLine) return fallback('offline')
  try {
    // La pagina pubblica dell'Alpha non deve avviare il client di autenticazione.
    const { supabase } = await import('../sync/client')
    if (!lease.current()) return { items: null, status: 'error' }
    if (!supabase) return fallback('error')
    // tutte le lingue, ultimi 45 giorni: quali mostrare lo decidono i filtri (di partenza la propria lingua e l'inglese)
    const since = new Date(Date.now() - 45 * 864e5).toISOString()
    // il limite vale per tutta la richiesta, anche se resta in attesa prima di partire (sessione, gateway)
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const late = new Promise<{ data: null; error: Error }>(done => { timer = setTimeout(() => { controller.abort(); done({ data: null, error: Error('timeout') }) }, timeoutMs) })
    const query = supabase.from('news_items')
      .select('id, title, excerpt, link, thumb, published, lang, format, categories, level, minutes, relevance, cluster, crypto, source:news_sources(name, kind, paywall, trust, country' + (ENV.name === 'alpha' ? ', rights_reference, attribution, licence_name, licence_url, images, image_rights_reference, image_attribution, image_attribution_required, image_hosts, image_rights_scope, image_approved_urls' : '') + ')')
      .gte('published', since).order('published', { ascending: false }).limit(1200).abortSignal(controller.signal)
    const { data, error } = await Promise.race([Promise.resolve(query).then(x => x, () => ({ data: null, error: Error('aborted') })), late])
    clearTimeout(timer)
    if (error) return fallback(navigator.onLine ? 'error' : 'offline')
    if (!data?.length) return fallback('empty')
    const items = data as unknown as HubItem[]
    if (!lease.current()) return { items: null, status: 'error' }
    local.setJson(KEY, { lang, at: Date.now(), items })
    return { items, status: 'ok' }
  } catch { return fallback(navigator.onLine ? 'error' : 'offline') }
}

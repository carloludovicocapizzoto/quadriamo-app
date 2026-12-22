// Notizie di economia e finanza (funzione "news" su Supabase): titolo, testata, data e link. Tenute 20 minuti sul dispositivo.
import { local } from '../storage'
import { ENV } from '../env'

export interface NewsItem { title: string; link: string; source: string; date: string | null; forYou: boolean }
const KEY = 'q.news'

export async function loadNews(lang: string): Promise<NewsItem[] | null> {
  if (ENV.name === 'alpha') return null // no legacy Edge Function fallback in Alpha
  const c = local.json<{ lang: string; at: number; items: NewsItem[] } | null>(KEY, null)
  if (c && c.lang === lang && Date.now() - c.at < 20 * 60e3) return c.items
  if (!navigator.onLine) return null
  try {
    const { supabase } = await import('../sync/client')
    if (!supabase) return null
    const { data, error } = await supabase.functions.invoke('news', { body: { lang } })
    if (error || !Array.isArray(data?.items)) return null
    local.setJson(KEY, { lang, at: Date.now(), items: data.items })
    return data.items as NewsItem[]
  } catch { return null }
}

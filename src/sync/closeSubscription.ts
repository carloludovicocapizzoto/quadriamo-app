import type { SupabaseClient } from '@supabase/supabase-js'

/** Chiude l'abbonamento Pro prima di eliminare l'account. Se non si riesce a sapere se c'è, o a chiuderlo,
 *  si ferma tutto: meglio un'eliminazione da riprovare che un addebito senza più un account per disdire. */
export async function closeSubscription(sb: Pick<SupabaseClient, 'from' | 'functions'>) {
  const { data, error } = await sb.from('subscriptions').select('status').maybeSingle()
  if (error) throw error
  if (!data || ['canceled', 'incomplete_expired'].includes((data as { status: string }).status)) return
  const res = await sb.functions.invoke('billing', { body: { action: 'cancel' } })
  if (res.error || !(res.data as { ok?: boolean } | null)?.ok) throw res.error ?? new Error('cancel')
}

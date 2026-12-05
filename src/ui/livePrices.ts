import { useEffect } from 'react'
import { recordPrice, type Investments, type LiveQuote, type PriceDays } from '../engine'
import { useStore } from '../store/context'
import { personal } from '../storage'
import { currentScope, type ScopeLease } from '../store/scope'

// Lo storico manuale resta locale. La vecchia cache automatica viene conservata nello storage, ma non è più attiva.
const KEY = 'quadriamo.prices'

// La proprietà live rimane nel formato per non cancellare cache precedenti; days contiene lo storico manuale per titolo.
export interface StoredPrices { live: Record<string, LiveQuote>; days: Record<string, PriceDays>; checked?: string; key?: string }
export const readPrices = (): StoredPrices => {
  const raw = personal.json<Partial<StoredPrices>>(KEY, {})
  const days = Object.fromEntries(Object.entries(raw?.days ?? {}).filter(([,d])=>Array.isArray(d)).map(([id,d])=>[id,d.filter(x=>x && Number.isFinite(x.price) && x.price > 0 && /^\d{4}-\d{2}-\d{2}$/.test(x.date)).slice(-2)]))
  // Keep old automatic cache intact in storage but never expose it to app callers.
  return { ...raw, live: {}, days }
}

/** Ricorda i prezzi scritti a mano (per la variazione) e lascia fuori dalla memoria i titoli che non ci sono più. */
export function rememberManual(p: StoredPrices, inv: Investments, today: string): StoredPrices {
  const days: Record<string, PriceDays> = {}
  for (const h of inv.holdings) {
    const d = p.days[h.id] ?? []
    if (h.manualPrice != null && Number.isFinite(h.manualPrice) && h.manualPrice > 0) days[h.id] = recordPrice(d, today, h.manualPrice)
    else if (d.length) days[h.id] = d
  }
  return { ...p, days }
}

/** Active prices come only from the holding's manualPrice; cached automatic quotes are intentionally excluded. */
export function manualOnlyPrices(p: StoredPrices, inv: Investments, today: string) {
  return { live: {} as Record<string, LiveQuote>, days: rememberManual(p, inv, today).days,
    byHolding: {} as Record<string, LiveQuote> }
}

/** Save manual-price comparison history without rewriting the legacy automatic cache. */
export function saveManualPriceHistory(lease: ScopeLease, inv: Investments, today: string) {
  if (!lease.current()) return null
  const now = readPrices()
  const next = rememberManual(now, inv, today)
  if (JSON.stringify(now.days) !== JSON.stringify(next.days)) {
    const stored = personal.json<Partial<StoredPrices>>(KEY, {})
    personal.setJson(KEY, { ...stored, days: next.days })
  }
  return next
}

/** Manual-price history only; automatic provider data stays dormant on this device. */
export function useManualPriceHistory(inv: Investments, today: string) {
  const { lease: owner } = useStore()
  const ownerLease = owner ?? currentScope()
  const scopeId = ownerLease.id
  const active = manualOnlyPrices(readPrices(), inv, today)

  useEffect(() => { saveManualPriceHistory(ownerLease, inv, today) }, [inv, today, scopeId, ownerLease])

  if (!ownerLease.current()) return { live: {}, days: {}, byHolding: {} }
  return active
}

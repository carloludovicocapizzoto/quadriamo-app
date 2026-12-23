import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { getPrefs, reducedMotion as reduced } from '../../app/prefs'

/**
 * Numero che passa dal valore di prima a quello nuovo quando cambia: si vede dove va a finire la spesa.
 * All'apertura è già al suo posto (contare da zero decorerebbe, non spiegherebbe niente).
 */
export function useCountUp(value: number, ms = 500): number {
  const still = reduced()
  const [shown, setShown] = useState(value)
  const from = useRef(shown)
  useEffect(() => {
    if (still) { from.current = value; return }
    const a = from.current, t0 = performance.now()
    let raf = 0
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3)
      setShown(a + (value - a) * e)
      if (k < 1) raf = requestAnimationFrame(step); else from.current = value
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [value, ms, still])
  return still ? value : shown
}

/**
 * Le righe arrivate adesso (non quelle già lì all'apertura): servono a far entrare solo la spesa appena aggiunta.
 * Restituisce una funzione: vera per una chiave comparsa da meno di `ms` millisecondi.
 */
export function useArrivals(keys: string[], ms = 800): (key: string) => boolean {
  const seen = useRef<Set<string> | null>(null)
  const born = useRef(new Set<string>())
  const sig = keys.join('|')
  const [, bump] = useState(0)
  useLayoutEffect(() => {
    const prev = seen.current
    seen.current = new Set(sig ? sig.split('|') : [])
    if (!prev || reduced()) return
    const fresh = [...seen.current].filter(k => !prev.has(k))
    if (!fresh.length) return
    fresh.forEach(k => born.current.add(k))
    bump(x => x + 1)
    setTimeout(() => { fresh.forEach(k => born.current.delete(k)); bump(x => x + 1) }, ms)
  }, [sig, ms])
  return k => born.current.has(k)
}

/**
 * Le righe appena tolte (un pagamento segnato come fatto) restano ancora un attimo, con `leaving`, al loro posto:
 * escono e le altre salgono a chiudere il buco. Con «Riduci movimento» spariscono subito.
 */
export function useLeaving<T>(items: T[], key: (x: T) => string, ms = 760): { item: T; leaving: boolean }[] {
  const prev = useRef(items)
  const [gone, setGone] = useState<{ item: T; i: number }[]>([])
  const sig = items.map(key).join('|')
  useLayoutEffect(() => {
    const now = new Set(sig ? sig.split('|') : [])
    const lost = prev.current.map((item, i) => ({ item, i })).filter(x => !now.has(key(x.item)))
    prev.current = items
    if (!lost.length || reduced()) return
    setGone(g => [...g, ...lost])
    setTimeout(() => setGone(g => g.filter(x => !lost.includes(x))), ms)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig])
  const out = items.map(item => ({ item, leaving: false }))
  for (const g of [...gone].sort((a, b) => a.i - b.i)) if (!out.some(o => key(o.item) === key(g.item))) out.splice(Math.min(g.i, out.length), 0, { item: g.item, leaving: true })
  return out
}

/** Piccola vibrazione al tocco dove il telefono la supporta (Android). */
export const tap = () => { if (!getPrefs().haptics) return; try { navigator.vibrate?.(8) } catch { /* niente */ } }

type WithTransitions = Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> } }
/**
 * Entrare in una voce o tornare indietro, senza testo che vola da un punto all'altro (tolto il 3 dicembre 2026, a Carlo
 * non piaceva). Entrando, la pagina nuova scivola appena da destra (classe .sub-in, ci pensa il CSS); tornando indietro
 * la pagina di prima ricompare con una breve dissolvenza. Con "Riduci movimento": cambio immediato.
 */
export function turnPage(update: () => void, dir: 'in' | 'back') {
  const d = document as WithTransitions
  if (dir === 'in' || reduced() || !d.startViewTransition) { update(); return }
  // il browser può saltare la dissolvenza (scheda nascosta, un'altra subito dopo): la pagina è già cambiata.
  // Un errore vero di `update` arriva comunque da updateCallbackDone.
  const turn = d.startViewTransition(() => flushSync(update))
  for (const p of [turn.ready, turn.finished]) p?.catch(() => undefined)
}

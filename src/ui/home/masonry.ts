// La griglia dei widget a "muro di mattoni": ogni widget occupa solo l'altezza che gli serve, così un widget alto in una
// colonna non lascia un buco nell'altra (commento di Carlo, 3 dicembre 2026). La griglia ha righe da 4px e ogni widget
// ne prende quante gliene servono, spazio tra i widget compreso; si ricalcola quando un widget cambia altezza.
import { useLayoutEffect, type RefObject } from 'react'

const ROW = 4

export function useMasonry(ref: RefObject<HTMLElement | null>, key?: unknown) {
  useLayoutEffect(() => {
    const g = ref.current
    if (!g || typeof ResizeObserver === 'undefined') return
    let frame = 0
    const fit = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const gap = parseFloat(getComputedStyle(g).columnGap) || 16
        for (const el of Array.from(g.children) as HTMLElement[]) {
          const h = el.getBoundingClientRect().height
          el.style.gridRowEnd = h > 0 ? `span ${Math.ceil((h + gap) / ROW)}` : ''
        }
      })
    }
    const ro = new ResizeObserver(fit)
    const watch = () => { ro.disconnect(); for (const el of Array.from(g.children)) ro.observe(el); fit() }
    const mo = new MutationObserver(watch)
    mo.observe(g, { childList: true })
    g.classList.add('masonry')
    watch()
    return () => { ro.disconnect(); mo.disconnect(); cancelAnimationFrame(frame); g.classList.remove('masonry') }
  }, [ref, key])
}

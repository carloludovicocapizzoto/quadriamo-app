import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

const topSheet = () => [...document.querySelectorAll<HTMLElement>('.bs-root.open')].at(-1)
let mountedSheets = 0

/**
 * Il pannello che sale dal basso: l'unico modo dell'app per mostrare qualcosa sopra la pagina.
 * - fisico: si apre e si chiude con una molla, segue il dito, si chiude se lo lanci verso il basso (velocità) o lo trascini oltre un terzo;
 * - interrompibile e reversibile: se si riapre mentre si chiude (o viceversa) riparte dal punto in cui è, senza salti;
 * - accessibile: Esc chiude, il fuoco entra nel pannello e torna dove era alla chiusura.
 */
export function Sheet({ open, onClose, title, children, label }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; label?: string }) {
  const [mounted, setMounted] = useState(false)
  const titleId = useId()
  const root = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const back = useRef<HTMLElement | null>(null)
  const drag = useRef<{ y: number; t: number; dy: number; v: number } | null>(null)
  // la posizione la decide la classe "open" (CSS), il movimento è una transizione: per questo si interrompe e si inverte da sola
  useLayoutEffect(() => {
    if (open && !mounted) {
      back.current = document.activeElement as HTMLElement | null
      const frame = requestAnimationFrame(() => setMounted(true))
      return () => cancelAnimationFrame(frame)
    }
    if (!open && !mounted) {
      const top = topSheet()
      if (!top || top.contains(back.current)) back.current?.focus?.()
      return
    }
    const r = root.current
    if (!r) return
    if (open) {
      void panel.current?.getBoundingClientRect()   // prima la posizione chiusa, poi quella aperta: la transizione parte sempre
      r.classList.add('open')
      const first = panel.current?.querySelector<HTMLElement>('[autofocus]')
      ;(first ?? panel.current)?.focus({ preventScroll: true })
      return
    }
    r.classList.remove('open')
    // rete di sicurezza: se la transizione non emette transitionend, smonta comunque; l'effetto seguente restituisce il focus dopo lo smontaggio
    const id = setTimeout(() => setMounted(false), 700)
    return () => clearTimeout(id)
  }, [open, mounted])

  // La tastiera deve essere attiva già al primo fotogramma, insieme al focus del pannello.
  useLayoutEffect(() => {
    if (!mounted) return
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || (e.key !== 'Escape' && e.key !== 'Tab')) return
      const box = panel.current
      if (!box || topSheet() !== root.current) return
      if (e.key === 'Escape') { e.preventDefault(); onClose(); return }
      const controls = [...box.querySelectorAll<HTMLElement>('a[href],button,input,textarea,select,[tabindex],[contenteditable=true]')]
        .filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[inert]') && el.getClientRects().length && getComputedStyle(el).visibility === 'visible')
      const active = document.activeElement
      if (active === box || !box.contains(active) || active === (e.shiftKey ? controls[0] : controls.at(-1)) || !controls.length) {
        e.preventDefault()
        const target = e.shiftKey ? controls.at(-1) : controls[0]
        ;(target ?? box).focus()
      }
    }
    document.addEventListener('keydown', key)
    if (++mountedSheets === 1) document.body.classList.add('sheet-open')
    // tastiera del telefono: su iOS copre la parte bassa della pagina senza spostare gli elementi fissi.
    // Quanto copre = altezza della finestra meno la parte visibile; il pannello sale di tanto e il campo attivo resta in vista.
    const vv = window.visualViewport
    const fit = () => {
      const kb = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0
      root.current?.style.setProperty('--kb', `${kb}px`)
      const a = document.activeElement
      if (kb && a instanceof HTMLElement && panel.current?.contains(a)) a.scrollIntoView?.({ block: 'nearest' })
    }
    vv?.addEventListener('resize', fit); vv?.addEventListener('scroll', fit); fit()
    return () => {
      document.removeEventListener('keydown', key)
      if (--mountedSheets === 0) document.body.classList.remove('sheet-open')
      vv?.removeEventListener('resize', fit); vv?.removeEventListener('scroll', fit)
    }
  }, [mounted, onClose])

  if (!mounted) return null
  // chiusura finita: si smonta solo quando il pannello ha davvero finito di scendere
  const onEnd = (e: React.TransitionEvent) => {
    if (e.target === panel.current && e.propertyName === 'transform' && !open) setMounted(false)
  }
  const setY = (y: number | null) => { if (panel.current) panel.current.style.transform = y == null ? '' : `translateY(${y}px)` }
  return createPortal(
    <div ref={root} className="bs-root" role="presentation" onClick={onClose}>
      <div ref={panel} className="bs" role="dialog" aria-modal="true" aria-label={label} aria-labelledby={!label && title ? titleId : undefined} tabIndex={-1}
           onClick={e => e.stopPropagation()} onTransitionEnd={onEnd}>
        <div className="bs-grab" aria-hidden="true"
             onPointerDown={e => { drag.current = { y: e.clientY, t: performance.now(), dy: 0, v: 0 }; e.currentTarget.setPointerCapture(e.pointerId); panel.current?.classList.add('dragging') }}
             onPointerMove={e => {
               const d = drag.current; if (!d) return
               const now = performance.now(), dy = Math.max(0, e.clientY - d.y)
               d.v = (dy - d.dy) / Math.max(1, now - d.t); d.dy = dy; d.t = now
               setY(dy)
             }}
             onPointerCancel={() => { drag.current = null; panel.current?.classList.remove('dragging'); setY(null) }}
             onPointerUp={() => {
               const d = drag.current; drag.current = null; panel.current?.classList.remove('dragging')
               if (!d) return
               setY(null)   // dalla posizione del dito: torna su con la molla, oppure scende se chiuso
               // chiude se lanciato verso il basso o trascinato oltre un terzo
               if (d.v > 0.6 || d.dy > (panel.current?.offsetHeight ?? 600) / 3) onClose()
             }}><i /></div>
        {title && <h2 id={titleId} className="bs-title">{title}</h2>}
        <div className="bs-body">{children}</div>
      </div>
    </div>,
    document.body,
  )
}

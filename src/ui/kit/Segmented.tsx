import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { tap } from './motion'

/**
 * Controllo a schede: un'opzione sola tra poche (Mese/Anno/…, Spese/Entrate, Chiaro/Scuro, Accedi/Crea account).
 * Ogni voce è larga quanto la sua parola più lo stesso margine, così gli spazi tra le parole sono uguali; la pillola
 * prende posizione e larghezza della voce scelta e ci scivola sotto con la molla. Uno solo per tutta l'app.
 */
export function Segmented<T extends string>({ options, value, onChange, label, role = 'tablist', className = '' }: {
  options: { id: T; label: ReactNode; badge?: number }[]; value: T; onChange: (v: T) => void
  label?: string; role?: 'tablist' | 'radiogroup'; className?: string
}) {
  const at = Math.max(0, options.findIndex(o => o.id === value))
  const item = role === 'tablist' ? 'tab' : 'radio'
  const box = useRef<HTMLDivElement>(null)
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => {
      const b = el.querySelectorAll<HTMLButtonElement>(':scope > button')[at]
      if (b) setPill(p => p && p.x === b.offsetLeft && p.w === b.offsetWidth ? p : { x: b.offsetLeft, w: b.offsetWidth })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [at, options.length])
  return (
    <div ref={box} className={`segmented ${className}`} role={role} aria-label={label}>
      {options.map(o => (
        <button type="button" key={o.id} role={item} aria-selected={item === 'tab' ? o.id === value : undefined} aria-checked={item === 'radio' ? o.id === value : undefined}
          className={o.id === value ? 'on' : ''} onClick={() => { if (o.id !== value) { tap(); onChange(o.id) } }}>
          {o.label}{!!o.badge && <em className="seg-badge">{o.badge}</em>}
        </button>
      ))}
      <span className="seg-pill" style={pill ? { width: pill.w, transform: `translateX(${pill.x}px)` } : { opacity: 0 }} />
    </div>
  )
}

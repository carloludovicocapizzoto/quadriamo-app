// «4D» in prova (Profilo → Vibrazione e movimento): la scheda sotto il mouse o il dito si inclina di qualche grado verso
// il punto toccato, e torna dritta quando esci. Spento di serie; con «Riduci movimento» non fa niente.
import { getPrefs, reducedMotion } from './prefs'

const CARDS = '.home .widget:not(.w-parts), .glass-card, .ana-ov-stat, .inv-chart'
const MAX = 5   // gradi: abbastanza per sentirlo, non per dare fastidio

export function installDepth() {
  let last: HTMLElement | null = null
  const reset = () => { if (last) { last.style.removeProperty('--rx'); last.style.removeProperty('--ry'); last = null } }
  document.addEventListener('pointermove', e => {
    if (!getPrefs().depth || reducedMotion()) { reset(); return }
    const el = (e.target as Element | null)?.closest?.<HTMLElement>(CARDS) ?? null
    if (el !== last) reset()
    if (!el) return
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height) return   // nascosta o non ancora disegnata: niente inclinazione (mai «NaNdeg»)
    const x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5
    el.style.setProperty('--ry', `${(x * MAX * 2).toFixed(2)}deg`)
    el.style.setProperty('--rx', `${(-y * MAX * 2).toFixed(2)}deg`)
    last = el
  }, { passive: true })
  document.addEventListener('pointerleave', reset)
  document.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') reset() })
}

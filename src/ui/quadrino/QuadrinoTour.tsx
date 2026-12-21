// Il giro della Home, la prima volta: Quadrino indica le cose importanti una alla volta (il numero grande, le parti,
// il +, e sé stesso per le domande). Una luce sul punto, il resto un po' scuro; «Avanti», «Salta». Si fa una volta sola
// (memoria del browser) e si può rivedere da «Chiedi a Quadrino». Nelle prove automatiche non compare.
import { useEffect, useLayoutEffect, useState } from 'react'
import type { Dict } from '../../i18n/en'
import { useI18n } from '../../i18n/core'
import { local } from '../../storage'
import { tap } from '../kit/motion'
import { TOUR_KEY } from './ask'
import { QuadrinoFigure } from './QuadrinoArt'

// senza l'entrata del mese il numero e le parti non ci sono: il giro parte dalla scheda «Prima, l'entrata del mese»
const STEPS: { sel: string; text: keyof Dict }[] = [
  { sel: '.home-top > .empty', text: 'qd.tour.0' },
  // tutto il riquadro del numero (cifra, sottotitolo, disponibile e avviso del piano): la scheda va sotto e non copre l'avviso
  { sel: '.home-top .hero', text: 'qd.tour.1' },
  { sel: '.blocks', text: 'qd.tour.2' },
  { sel: '.tab-add', text: 'qd.tour.3' },
  { sel: '.now-qd', text: 'qd.tour.4' },
]

type Box = { top: number; left: number; width: number; height: number }

export function QuadrinoTour() {
  const { t } = useI18n()
  const [on, setOn] = useState(() => !local.get(TOUR_KEY) && !navigator.webdriver)
  const [i, setI] = useState(0)
  const [box, setBox] = useState<Box | null>(null)
  // i passi si scelgono una volta, all'inizio, tra quelli che sono davvero sulla pagina: così si parte sempre da 1 e il conto torna
  const [steps, setSteps] = useState<typeof STEPS | null>(null)
  useEffect(() => {
    if (!on || steps) return
    const id = window.setTimeout(() => setSteps(STEPS.filter(s => document.querySelector(s.sel))), 400)   // la Home finisce di disegnarsi
    return () => window.clearTimeout(id)
  }, [on, steps])
  const step = steps?.[i]

  // trova il punto da indicare (se non c'è, passa al prossimo) e lo porta in vista
  useLayoutEffect(() => {
    if (!on || !step) return
    const el = document.querySelector<HTMLElement>(step.sel)
    if (!el) { const id = window.setTimeout(() => setI(n => n + 1)); return () => window.clearTimeout(id) }   // sparito nel frattempo
    el.scrollIntoView({ block: 'center', behavior: 'auto' })
    const measure = () => { const b = el.getBoundingClientRect(); setBox({ top: b.top - 8, left: b.left - 8, width: b.width + 16, height: b.height + 16 }) }
    measure()
    window.addEventListener('resize', measure); window.addEventListener('scroll', measure, { passive: true })
    return () => { window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure) }
  }, [on, step])
  const close = () => { tap(); local.set(TOUR_KEY, '1'); setOn(false) }
  useEffect(() => { if (on && steps && !step) local.set(TOUR_KEY, '1') }, [on, steps, step])   // finito: non ricompare
  useEffect(() => {
    if (!on) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { local.set(TOUR_KEY, '1'); setOn(false) } }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [on])
  if (!on || !steps || !step || !box) return null
  const last = i === steps.length - 1
  // il fumetto sta dalla parte opposta del punto indicato
  const below = box.top + box.height / 2 < window.innerHeight / 2
  return (
    <div className="qd-tour" role="dialog" aria-modal="true" aria-label={t('prof.quadrino')}>
      <div className="qd-tour-spot" style={box} />
      <div className={`qd-tour-card ${below ? 'below' : 'above'}`} style={below ? { top: Math.min(box.top + box.height + 12, window.innerHeight - 220) } : { bottom: Math.min(window.innerHeight - box.top + 12, window.innerHeight - 220) }}>
        <QuadrinoFigure height={110} mood="point" lively={false} />
        <div>
          <p className="qd-tour-n">{t('qd.tour.step', { n: i + 1, total: steps.length })}</p>
          <p key={i} className="qd-tour-text">{t(step.text)}</p>
          <div className="qd-tour-btns">
            {!last && <button type="button" className="link-btn" onClick={close}>{t('qd.tour.skip')}</button>}
            <button type="button" className="btn qd-tour-next" autoFocus onClick={() => { tap(); if (last) close(); else setI(n => n + 1) }}>
              {t(last ? 'qd.tour.done' : 'qd.tour.next')}</button>
          </div>
        </div>
      </div>
    </div>
  )
}

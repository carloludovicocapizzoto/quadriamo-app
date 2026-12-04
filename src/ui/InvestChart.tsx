// Il grafico grande degli investimenti: quanto vale tutto nel tempo (linea piena) e quanto ci hai messo (tratteggio).
// Si scorre col dito o col mouse: sopra si legge il giorno, il valore e l'investito. Sul computer sta a lato dell'elenco.
import { useState, type PointerEvent } from 'react'
import { useI18n } from '../i18n/core'

export function InvestChart({ points, currency }: { points: { date: string; value: number; invested: number }[]; currency: string }) {
  const { t, money, date } = useI18n()
  const [at, setAt] = useState<number | null>(null)
  if (points.length < 2) return null
  const all = points.flatMap(p => [p.value, p.invested])
  const lo = Math.min(...all), hi = Math.max(...all), pad = Math.max(1, (hi - lo) * 0.15)
  const min = lo - pad, span = hi + pad - min
  const W = 100, H = 40
  const y = (v: number) => H - ((v - min) / span) * H
  const x = (i: number) => (i / (points.length - 1)) * W
  const line = (k: 'value' | 'invested') => points.map((p, i) => `${x(i)},${y(p[k])}`).join(' ')
  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    setAt(Math.max(0, Math.min(points.length - 1, Math.round(((e.clientX - r.left) / r.width) * (points.length - 1)))))
  }
  const i = at ?? points.length - 1, p = points[i]
  const short = (d: string) => date(d, { day: 'numeric', month: 'short' })
  return (
    <section className="inv-chart" aria-label={t('inv.history')}>
      <h3 className="inv-chart-title">{t('inv.history')}</h3>
      <p className={`inv-chart-read${at == null ? ' idle' : ''}`} aria-live="polite">
        <span>{short(p.date)}</span>
        <span><b>{money(p.value, currency)}</b> {t('inv.valueShort').toLowerCase()}</span>
        <span>{money(p.invested, currency)} {t('inv.invested').toLowerCase()}</span>
      </p>
      <div className="inv-chart-area" onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); pick(e) }}
           onPointerMove={e => { if (at != null || e.pointerType === 'mouse') pick(e) }}
           onPointerUp={() => setAt(null)} onPointerCancel={() => setAt(null)} onPointerLeave={e => { if (e.pointerType === 'mouse') setAt(null) }}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <polyline className="inv-chart-in" points={line('invested')} />
          <polyline className={`inv-chart-val${p.value < p.invested ? ' down' : ''}`} points={line('value')} />
          <line className="inv-chart-cursor" x1={x(i)} x2={x(i)} y1={0} y2={H} />
        </svg>
        <span className="inv-chart-dot" style={{ left: `${x(i)}%`, top: `${(y(p.value) / H) * 100}%` }} aria-hidden="true" />
      </div>
      <p className="inv-chart-axis"><span>{short(points[0].date)}</span><span>{short(points[points.length - 1].date)}</span></p>
      <p className="inv-chart-legend">
        <span><i className="solid" />{t('inv.valueShort')}</span><span><i className="dash" />{t('inv.invested')}</span>
      </p>
    </section>
  )
}

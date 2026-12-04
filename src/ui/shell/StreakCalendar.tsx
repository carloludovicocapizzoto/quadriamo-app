import { addDays } from '../../engine'
import { useI18n } from '../../i18n/core'
import { Icon } from '../Icon'
import { tap } from '../kit/motion'
import { Flame } from '../Streak'

/**
 * Calendario del mese con una fiamma su ogni giorno in cui hai usato Quadriamo. I giorni di fila restano uniti da una
 * striscia leggera, così la serie si vede a colpo d'occhio. Le frecce cambiano mese (solo dove c'è qualcosa da vedere).
 */
export function StreakCalendar({ days, today, month, onPrev, onNext }: {
  days: readonly string[]; today: string; month?: string; onPrev?: () => void; onNext?: () => void
}) {
  const { t, lang } = useI18n()
  const set = new Set(days)
  const first = `${(month ?? today).slice(0, 8)}01`
  const offset = (new Date(`${first}T12:00:00`).getDay() + 6) % 7          // lunedì = 0
  const total = new Date(Number(first.slice(0, 4)), Number(first.slice(5, 7)), 0).getDate()
  const names = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(lang, { weekday: 'narrow' }).format(new Date(2024, 0, 1 + i)))
  const cells = Array.from({ length: offset + total }, (_, i) => i < offset ? null : addDays(first, i - offset))
  // solo la prima lettera maiuscola: in spagnolo «Diciembre de 2026», non «Diciembre De 2026»
  const raw = new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric' }).format(new Date(`${first}T12:00:00`))
  const title = raw.charAt(0).toLocaleUpperCase(lang) + raw.slice(1)
  const used = cells.filter(d => d && set.has(d)).length
  return (
    <div className="cal">
      <div className="cal-head">
        <button className="icon-btn" disabled={!onPrev} onClick={() => { tap(); onPrev?.() }} aria-label={t('month.prev')}><Icon name="back" size={20} /></button>
        <p className="cal-title">{title}<small>{t('prof.streakMonth', { n: used })}</small></p>
        <button className="icon-btn" disabled={!onNext} onClick={() => { tap(); onNext?.() }} aria-label={t('month.next')}><Icon name="chevron" size={20} /></button>
      </div>
      <div className="cal-grid">
        {names.map((n, i) => <span key={`n${i}`} className="cal-h" aria-hidden="true">{n}</span>)}
        {cells.map((d, i) => {
          if (!d) return <span key={i} />
          // la striscia si ferma al bordo del mese
          const on = set.has(d), prev = d.slice(8) !== '01' && set.has(addDays(d, -1)), next = addDays(d, 1).slice(0, 7) === d.slice(0, 7) && set.has(addDays(d, 1))
          return <span key={d} className={`cal-d${on ? ' on' : ''}${on && prev ? ' l' : ''}${on && next ? ' r' : ''}${d === today ? ' today' : ''}${d > today ? ' future' : ''}`}
                       aria-label={on ? `${Number(d.slice(8))} · ${t('prof.streakUsed')}` : undefined}>
            {on && <Flame />}<b>{Number(d.slice(8))}</b></span>
        })}
      </div>
    </div>
  )
}

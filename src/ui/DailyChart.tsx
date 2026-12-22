import { useMemo, useState } from 'react'
import { dailySpending, type MonthResult, type Settings } from '../engine'
import { useI18n } from '../i18n/core'

/** Spese giorno per giorno, una barra per giorno; tocca (o passa sopra) un giorno per vedere quanto e il totale da inizio mese. */
export function DailyChart({ r, settings, today }: { r: MonthResult; settings: Settings; today: string }) {
  const { t, money, date } = useI18n()
  const cur = settings.currency
  const days = useMemo(() => dailySpending(r), [r])
  const maxDay = Math.max(1, ...days.map(d => d.spent))
  const todayIdx = days.findIndex(d => d.day === today)
  const [day, setDay] = useState<number | null>(null)
  const shown = day ?? (todayIdx >= 0 ? todayIdx : days.length - 1)
  const anySpend = days.some(d => d.spent > 0)
  return (
    <>
        <p className="hc-tip" aria-live="polite">{!anySpend ? t('chart.emptyDaily') : t('home.dayTip', { date: date(days[shown].day, { day: 'numeric', month: 'short' }),
          amount: money(days[shown].spent, cur), total: money(days[shown].cumulative, cur) })}</p>
        <div className="hc-bars" role="group" aria-label={t('home.daily')} onMouseLeave={() => setDay(null)}>
          {days.map((d, i) => (
            <button key={d.day} type="button" className={`col${i === shown ? ' on' : ''}${i === todayIdx ? ' today' : ''}`}
                    aria-label={t('home.dayTip', { date: date(d.day, { day: 'numeric', month: 'short' }), amount: money(d.spent, cur), total: money(d.cumulative, cur) })}
                    onClick={() => setDay(i)} onMouseEnter={() => setDay(i)}>
              {d.spent > 0 && <span className="bar" style={{ height: `${Math.max(3, (d.spent / maxDay) * 92)}%` }} />}
            </button>
          ))}
        </div>
        {/* sotto: il primo giorno, oggi, l'ultimo */}
        <div className="hc-axis small muted" aria-hidden="true">
          <span>{date(days[0].day, { day: 'numeric', month: 'short' })}</span>
          {todayIdx / days.length > 0.15 && todayIdx / days.length < 0.85 && <span style={{ left: `${((todayIdx + 0.5) / days.length) * 100}%` }} className="hc-axis-today">{t('day.today')}</span>}
          <span>{date(days[days.length - 1].day, { day: 'numeric', month: 'short' })}</span>
        </div>
    </>
  )
}

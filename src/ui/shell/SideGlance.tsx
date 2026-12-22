// In fondo alla barra laterale (computer): il mese in breve, da ogni pagina. Quanto resta in ogni parte, con una barretta,
// e il prossimo pagamento. Toccandolo si apre l'analisi del mese (o il calendario). Nella Home non c'è: lo dicono già le colonne.
import { daysBetween, linkedOccurrences, upcomingPayments, type MonthResult, type Transaction } from '../../engine'
import { useI18n } from '../../i18n/core'
import type { AppData } from '../../store/state'
import { Money } from '../kit/Money'
import { tap } from '../kit/motion'
import { BUCKET_COLORS, bucketName } from '../names'

export function SideGlance({ r, settings, today, transactions, onMonth, onCalendar }: {
  r: MonthResult; settings: AppData['settings']; today: string; transactions: Transaction[]; onMonth: () => void; onCalendar: () => void
}) {
  const { t, date } = useI18n()
  const paid = linkedOccurrences(transactions, settings)
  if (r.income <= 0) return null
  const cur = settings.currency
  // pagato = segnato come fatto o pagato da un movimento collegato a quella volta (come nella Home)
  const next = upcomingPayments(settings, today, 30, paid)[0]
  const month = date(r.period.start, { month: 'long' })
  const n = next ? daysBetween(today, next.date) : 0
  return (
    <div className="nav-glance">
      <button className="nav-glance-month" onClick={() => { tap(); onMonth() }}>
        <span className="nav-glance-title">{t('side.left', { month: month.charAt(0).toUpperCase() + month.slice(1) })}</span>
        {r.buckets.map((b, i) => (
          <span key={b.bucket.id} className="nav-glance-part" style={{ ['--bc' as string]: BUCKET_COLORS[i] }}>
            <span><span>{bucketName(b.bucket, t)}</span><b className={b.remaining < 0 ? 'bad-text' : ''}><Money value={b.remaining} currency={cur} /></b></span>
            <i aria-hidden="true"><i style={{ width: `${b.available > 0 ? Math.max(0, Math.min(1, b.remaining / b.available)) * 100 : 0}%` }} /></i>
          </span>
        ))}
      </button>
      {next && <button className="nav-glance-next" onClick={() => { tap(); onCalendar() }}>
        <span>{t('side.next')}</span>
        <b>{next.event.title} · {n === 0 ? t('now.today') : n === 1 ? t('now.tomorrow') : t('now.inDays', { n })}</b>
      </button>}
    </div>
  )
}

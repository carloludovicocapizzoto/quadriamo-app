// Analisi, la pagina generale: in cima come va il mese (a questo ritmo) e le quattro parti, sotto due numeri da tenere
// d'occhio (da pagare nei prossimi 30 giorni, investimenti oggi) e il menu «Le analisi»: Mese, Anno, Calendario,
// Investimenti, Movimenti, ognuna con il suo numero chiave. Sul computer il menu sta a destra; sul telefono sotto.
// Dentro un'analisi: «‹ Analisi» per tornare qui e il menu a tendina per passare a un'altra (AnalysisPicker).
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { KIND_SIDE, addDays, agenda, daysBetween, emptyInvestments, linkedOccurrences, portfolioSummary, upcomingPayments, type MonthResult } from '../../engine'
import { usePlan } from '../../billing/plan'
import { useI18n } from '../../i18n/core'
import type { AppData } from '../../store/state'
import { ANALYSIS_LABEL, ANALYSIS_VIEWS, type AnalysisView } from '../../app/router'
import { Icon, type IconName } from '../Icon'
import { Money } from '../kit/Money'
import { tap } from '../kit/motion'
import { BUCKET_COLORS, bucketName } from '../names'
import { MonthOutcome } from '../MonthView'

const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1)
const ICON: Record<Exclude<AnalysisView, 'overview'>, IconName> = { month: 'parts', year: 'year', calendar: 'month', investments: 'growth', transactions: 'list' }

export function AnalysisOverview({ data, r, today, onView }: { data: AppData; r: MonthResult; today: string; onView: (v: AnalysisView) => void }) {
  const { t, money, date, lang } = useI18n()
  const plan = usePlan()
  const s = data.settings, cur = s.currency
  const go = (v: AnalysisView) => () => { tap(); onView(v) }
  const when = (d: string) => { const n = daysBetween(today, d); return n === 0 ? t('now.today') : n === 1 ? t('now.tomorrow') : t('now.inDays', { n }) }

  const up = upcomingPayments(s, today, 30, linkedOccurrences(data.transactions, s))
  const toPay = up.reduce((a, x) => a + (x.event.amount ?? 0), 0)
  // in ritardo: come in «Adesso», i pagamenti da seguire finché non sono fatti, scaduti nell'ultima settimana
  const late = agenda(s.events.filter(e => e.active), addDays(today, -7), addDays(today, -1)).filter(x => x.event.nag && KIND_SIDE[x.event.kind] === 'out' && !x.done).length
  const inv = data.investments ?? emptyInvestments()
  const hasInv = inv.holdings.length > 0 || inv.deposits.length > 0
  const o = portfolioSummary(inv, s, today)
  const year = Number(today.slice(0, 4))
  const months = new Set(data.transactions.filter(x => x.date?.startsWith(`${year}-`) && x.date <= today).map(x => x.date!.slice(0, 7))).size
  const last = [...data.transactions].filter(x => x.date && x.date <= today).sort((a, b) => b.date!.localeCompare(a.date!))[0]
  const inbox = data.inbox?.length ?? 0
  const monthName = date(r.period.start, { month: 'long', year: 'numeric' })
  const pct = (n: number | null) => n == null ? '' : new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' }).format(n)

  const sub: Record<Exclude<AnalysisView, 'overview'>, ReactNode> = {
    month: t('ana.mMonth', { month: cap(monthName) }),
    year: t('ana.mYear', { year }),
    calendar: <>{up[0] ? t('ana.mCal', { name: up[0].event.title, when: when(up[0].date) }) : t('ana.mCalNone')}
      {late > 0 && <> · <span className="bad-text">{t('ana.mLate', { n: late })}</span></>}</>,
    investments: <>{t('ana.mInv')}{plan.pro && o.return != null ? ` · ${pct(o.return)}` : ''}</>,
    transactions: last ? t('ana.mTx', { name: last.description || t('nav.transactions') }) : t('ana.mTxNone'),
  }
  const value: Record<Exclude<AnalysisView, 'overview'>, ReactNode> = {
    month: r.income > 0 ? <Money value={r.spent} currency={cur} /> : null,
    year: months ? (months === 1 ? t('ana.mYearOne') : t('ana.mYearN', { n: months })) : null,
    calendar: up.length ? <Money value={toPay} currency={cur} /> : null,
    investments: !plan.pro ? <span className="pro-badge">Pro</span> : hasInv && o.value != null ? <Money value={o.value} currency={cur} /> : null,
    transactions: inbox ? <span className="ana-badge">{inbox}</span> : null,
  }

  return (
    <div className="ana-ov">
      <div className="ana-ov-main">
        <p className="ana-ov-eyebrow">{t('ana.ovMonth', { month: cap(monthName) })}</p>
        <MonthOutcome r={r} settings={s} today={today} />
        {r.income > 0 && <ul className="ana-ov-parts">{r.buckets.map((b, i) => (
          <li key={b.bucket.id}><button className="ana-ov-part" onClick={go('month')} style={{ ['--bc' as string]: BUCKET_COLORS[i] }}>
            <span><i className="part-dot" aria-hidden="true" />{bucketName(b.bucket, t)}</span>
            <span className="ana-ov-bar" aria-hidden="true"><i style={{ width: `${b.available > 0 ? Math.max(0, Math.min(1, b.spent / b.available)) * 100 : 0}%`, ['--i' as string]: i }} /></span>
            <span className={b.remaining < 0 ? 'bad-text' : ''}><Money value={b.remaining} currency={cur} /> <small>{b.remaining < 0 ? t('ana.partOver') : t('ana.partLeft')}</small></span>
          </button></li>
        ))}</ul>}
        {(up.length > 0 || (plan.pro && hasInv)) && <div className="ana-ov-stats">
          {up.length > 0 && <button className="ana-ov-stat" onClick={go('calendar')}>
            <small>{t('ana.toPay')}</small><b><Money value={toPay} currency={cur} /></b>
            <small className={late ? 'bad-text' : ''}>{late ? t('ana.mLate', { n: late }) : `${up[0].event.title} · ${when(up[0].date)}`}</small></button>}
          {plan.pro && hasInv && <button className="ana-ov-stat" onClick={go('investments')}>
            <small>{t('ana.invToday')}</small><b>{o.value != null ? <Money value={o.value} currency={cur} /> : '—'}</b>
            <small className={(o.gain ?? 0) < 0 ? 'bad-text' : ''}>{o.gain != null ? `${o.gain >= 0 ? '+' : '−'}${money(Math.abs(o.gain), cur)} · ${pct(o.return)}` : ''}</small></button>}
        </div>}
      </div>

      <nav className="ana-ov-menu" aria-label={t('ana.menu')}>
        <h2 className="group-title">{t('ana.menu')}</h2>
        <ul className="group-list">{ANALYSIS_VIEWS.map(v => (
          <li key={v}><button className="row ana-ov-row" onClick={go(v)}>
            <span className="ana-ov-ico" aria-hidden="true"><Icon name={ICON[v as Exclude<AnalysisView, 'overview'>]} size={18} /></span>
            <span className="row-main"><span>{t(ANALYSIS_LABEL[v])}</span><small>{sub[v as Exclude<AnalysisView, 'overview'>]}</small></span>
            {value[v as Exclude<AnalysisView, 'overview'>] && <span className="row-value">{value[v as Exclude<AnalysisView, 'overview'>]}</span>}
            <Icon name="chevron" size={18} className="row-chev" />
          </button></li>
        ))}</ul>
      </nav>
    </div>
  )
}

/** Dentro un'analisi: il nome di quella aperta, che apre il menu delle altre (si chiude toccando fuori o con Esc). */
export function AnalysisPicker({ view, onView, inbox }: { view: AnalysisView; onView: (v: AnalysisView) => void; inbox: number }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', out); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', out); document.removeEventListener('keydown', esc) }
  }, [open])
  return (
    <div className="ana-pick" ref={box}>
      <button className="btn small-btn ana-pick-btn" aria-haspopup="menu" aria-expanded={open} aria-label={`${t(ANALYSIS_LABEL[view])} · ${t('ana.pick')}`}
              onClick={() => { tap(); setOpen(o => !o) }}>
        <span>{t(ANALYSIS_LABEL[view])}</span><Icon name="chevron" size={16} className="ana-pick-chev" /></button>
      {open && <ul className="ana-pick-list" role="menu">{ANALYSIS_VIEWS.map(v => (
        <li key={v} role="none"><button role="menuitemradio" aria-checked={v === view} className={v === view ? 'on' : ''}
            onClick={() => { tap(); setOpen(false); if (v !== view) onView(v) }}>
          <span>{t(ANALYSIS_LABEL[v])}</span>
          {v === 'transactions' && inbox > 0 && <span className="ana-badge">{inbox}</span>}
          {v === view && <Icon name="check" size={16} />}</button></li>
      ))}</ul>}
    </div>
  )
}

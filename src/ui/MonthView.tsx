import { ENV } from '../env'
import { useState } from 'react'
import { FIRST, forecastMonth, paydayPlan, ymKey, type ClassifiedTx, type MonthResult, type Settings } from '../engine'
import { useStore } from '../store/context'
import { useI18n } from '../i18n/core'
import { usePlan } from '../billing/plan'
import { ByCategory } from './ByCategory'
import { Checks } from './Checks'
import { Outcome } from './Outcome'
import { Empty } from './kit/Empty'
import { openComposer } from '../app/composer'
import { DailyChart } from './DailyChart'
import { Money } from './kit/Money'
import { BUCKET_COLORS, bucketName, categoryName } from './names'
import { TxRow } from './TxRow'
import { Sheet } from './kit/Sheet'
import { Receipt } from './receipt/Receipt'
import { tap } from './kit/motion'
import { Icon } from './Icon'

/**
 * Il mese, in un ordine solo: come finisce (il protagonista, con la barra delle entrate), le quattro parti,
 * per categoria, giorno per giorno, il giorno di paga e la ricevuta.
 * Quanto si può spendere oggi non c'è: è la Home.
 */
export function MonthView({ r, settings, onOpen, today }: { r: MonthResult; settings: Settings; onOpen: (tx: ClassifiedTx) => void; today: string }) {
  const { t } = useI18n()
  const [receipt, setReceipt] = useState(false)
  // mese senza movimenti: niente zeri grandi, ma cosa comparirà qui e come cominciare
  if (r.transactions.length === 0) {
    const now = today >= r.period.start && today <= r.period.end
    return <>
      <Empty title={t(now ? 'month.emptyNow' : 'month.emptyPast')} text={t('month.emptyText')}
        action={now ? { label: t('month.emptyAdd'), onClick: () => openComposer() } : undefined} />
      <h2 className="sec-title">{t('ana.parts')}</h2>
      <Parts r={r} settings={settings} onOpen={onOpen} />
      <h2 className="sec-title">{t('ana.daily')}</h2>
      <DailyChart r={r} settings={settings} today={today} />
    </>
  }
  // una colonna sola, nello stesso ordine su telefono e computer: com'è andato, le quattro parti, dove sono andati i soldi,
  // giorno per giorno, cosa fare; la ricevuta in fondo
  return (
    <div className="ana-flow">
      {/* sugli schermi larghi: a sinistra il riepilogo (fermo), a destra i dettagli; sul telefono uno sotto l'altro */}
      <div className="ana-main">
      <MonthOutcome r={r} settings={settings} today={today} />
      <section><h2 className="sec-title">{t('ana.parts')}</h2><Parts r={r} settings={settings} onOpen={onOpen} /></section>
      </div>
      <div className="ana-side">
      {r.byCategory.some(c => c.amount !== 0) && <section>
        <h2 className="sec-title">{t('month.byCategory')}</h2>
        <ByCategory rows={r.byCategory} currency={settings.currency} limit={5} />
      </section>}
      <section><h2 className="sec-title">{t('ana.daily')}</h2><DailyChart r={r} settings={settings} today={today} /></section>
      <Payday r={r} settings={settings} />
      <ul className="group-list ana-receipt"><li><button className="row" onClick={() => { tap(); setReceipt(true) }}>
        <span className="row-main"><span>{t('rc.open')}</span><small>{t('rc.openHint')}</small></span><Icon name="chevron" size={18} className="row-chev" />
      </button></li></ul>
      </div>
      <Sheet open={receipt} onClose={() => setReceipt(false)} title={t('rc.title')}>{receipt && <Receipt ym={r.ym} />}</Sheet>
    </div>
  )
}

/** Come finisce il mese: per quello in corso, la previsione a questo ritmo; per gli altri, com'è andata davvero. */
export function MonthOutcome({ r, settings, today }: { r: MonthResult; settings: Settings; today: string }) {
  const { t, money } = useI18n()
  const plan = usePlan()
  const cur = settings.currency
  const f = !ENV.flags.monthlyPlan && plan.pro ? forecastMonth(r, today) : null
  const now = today >= r.period.start && today <= r.period.end
  const value = f ? f.projectedLeftOver : r.leftOver
  const label = f ? (value < 0 ? t('ana.endOver') : t('ana.endLeft'))
    : now ? (value < 0 ? t('ana.overNow') : t('ana.leftNow')) : (value < 0 ? t('ana.overPast') : t('ana.leftPast'))
  // la barra: quanto delle entrate è già speso, quanto è in arrivo (ricorrenti) e quanto resta libero
  const income = Math.max(0, r.income - r.saved)
  const spent = f ? f.spentSoFar : r.spent
  const upcoming = f ? f.upcoming : 0
  const scale = Math.max(income, spent + upcoming, 1)
  const free = Math.max(0, income - spent - upcoming)
  return (
    <Outcome value={value} currency={cur} label={label}
      totals={[{ label: t('month.income'), value: r.income }, { label: t('month.spent'), value: r.spent }, { label: t('ana.saved'), value: r.saved }]}>
      {income > 0 && <div className="month-bar">
        <div className="month-bar-track" aria-hidden="true">
          <i className="mb-spent" style={{ width: `${(spent / scale) * 100}%` }} />
          {upcoming > 0 && <i className="mb-up" style={{ width: `${(upcoming / scale) * 100}%` }} />}
        </div>
        <ul className="month-bar-legend">
          <li><b className="mb-spent" />{t('ana.barSpent', { amount: money(spent, cur) })}</li>
          {upcoming > 0 && <li><b className="mb-up" />{t('ana.barUp', { amount: money(upcoming, cur) })}</li>}
          <li><b className="mb-free" />{t('ana.barFree', { amount: money(free, cur) })}</li>
        </ul>
        {f && f.variablePerDay > 0 && <p className="small muted">{t('ana.barPace', { amount: money(f.variablePerDay, cur) })}</p>}
      </div>}
      <Checks checks={r.checks} />
    </Outcome>
  )
}

/** Le quattro parti come righe: il blocco che si svuota, quanto resta; toccandole si aprono i loro movimenti. */
function Parts({ r, settings, onOpen }: { r: MonthResult; settings: Settings; onOpen: (tx: ClassifiedTx) => void }) {
  const { t, money } = useI18n()
  const [open, setOpen] = useState<string | null>(null)
  const cur = settings.currency
  return (
    <ul className="part-rows">
      {r.buckets.map((b, i) => {
        const rest = b.available > 0 ? Math.max(0, Math.min(1, b.remaining / b.available)) : 0
        const list = (r.spendingByBucket[b.bucket.id] ?? []).slice().reverse()
        const isOpen = open === b.bucket.id
        return (
          <li key={b.bucket.id}>
            <button className="part-row" aria-expanded={isOpen} onClick={() => { tap(); setOpen(isOpen ? null : b.bucket.id) }}
                    style={{ ['--bc' as string]: BUCKET_COLORS[i] }}>
              <span className="part-main">
                <span><i className="part-dot" aria-hidden="true" />{bucketName(b.bucket, t)}</span>
                <small>{t('ana.partSub', { spent: money(b.spent, cur), available: money(b.available, cur) })}</small>
              </span>
              <span className="part-left-wrap">
                <Money className={`part-left${b.remaining < 0 ? ' bad' : ''}`} value={b.remaining} currency={cur} />
                <small>{b.remaining < 0 ? t('ana.partOver') : t('ana.partLeft')}</small>
              </span>
              <span className={`part-bar${b.remaining < 0 ? ' over' : ''}`} aria-hidden="true"><span style={{ transform: `scaleX(${b.remaining < 0 ? 1 : b.available > 0 ? 1 - rest : 0})` }} /></span>
            </button>
            {isOpen && (list.length
              ? <ul className="tx-list part-txs">{list.map(tx => <TxRow key={tx.id} tx={tx} settings={settings} onOpen={onOpen} />)}</ul>
              : <p className="muted small part-txs">{t('month.noSpending')}</p>)}
          </li>
        )
      })}
    </ul>
  )
}

/** Il giorno di paga: prima l'affitto, poi quanto spostare in ogni pocket. Solo nei mesi con entrate. */
function Payday({ r, settings }: { r: MonthResult; settings: Settings }) {
  const { t, money } = useI18n()
  const { state, dispatch } = useStore()
  const plan = paydayPlan(r)
  if (!plan.length) return null
  const monthKey = ymKey(r.ym)
  const moved = state.data?.payday?.[monthKey] ?? []
  const bucketOf = (id: string) => settings.buckets.find(b => b.id === id)!
  const colorOf = (id: string) => BUCKET_COLORS[settings.buckets.findIndex(b => b.id === id)]
  return <section>
    <h2 className="sec-title">{t('pay.title')}{plan.every(p => moved.includes(p.bucketId)) && <span className="pill good"><Icon name="check" size={14} />{t('pay.done')}</span>}</h2>
    <p className="muted small">{t('pay.hint')}</p>
    {r.paidFirst > 0 && <p className="pay-first">{t('pay.first', { amount: money(r.paidFirst, settings.currency),
      what: settings.categories.filter(c => c.defaultBucket === FIRST).map(c => categoryName(c, t)).join(', ') })}</p>}
    <ul className="pay-list">
      {plan.map(p => (
        <li key={p.bucketId}>
          <label className="check">
            <input type="checkbox" checked={moved.includes(p.bucketId)}
                   onChange={() => dispatch({ type: 'togglePayday', month: monthKey, bucketId: p.bucketId })} />
            <i style={{ background: colorOf(p.bucketId) }} />
            <span className={moved.includes(p.bucketId) ? 'done' : ''}>
              {t('pay.move', { amount: money(p.amount, settings.currency), bucket: bucketName(bucketOf(p.bucketId), t) })}</span>
          </label>
        </li>
      ))}
    </ul>
  </section>
}

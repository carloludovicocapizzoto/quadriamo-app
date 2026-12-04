// I widget della Home: le cose che si guardano appena si apre l'app. Ognuno dice una cosa sola, con un mini grafico
// o un indicatore che informa (non decora). L'utente sceglie quali vedere, in che ordine e di che dimensione.
import { useState, type PointerEvent, type ReactNode } from 'react'
import { ENV } from '../../env'
import { monthPlanning } from '../../engine/monthPlanning'
import { capitalAdvice, capitalSummary, dailySpending, forecastMonth, goalStatus, investmentsWithLive, lastDays, linkedOccurrences, missions, portfolioSummary,
  type ClassifiedTx, type MonthResult, type Streak, daysBetween, upcomingPayments } from '../../engine'
import { quotesFor } from '../../quotes'
import { readPrices } from '../livePrices'
import { useI18n } from '../../i18n/core'
import type { Dict } from '../../i18n/en'
import type { AppData } from '../../store/state'
import { navigate } from '../../app/router'
import { Icon } from '../Icon'
import { Meter } from '../kit/Meter'
import { Money } from '../kit/Money'
import { categoryName } from '../names'
import { TxRow } from '../TxRow'
import type { WidgetId } from './catalog'
import { Events, Markets } from './widgetsMore'
import { CalendarMini, Documents, Schedule, Subscriptions } from './widgetsPlan'
import { Monogram } from '../kit/Monogram'
import { press } from './press'
import { useArrivals, useCountUp, useLeaving } from '../kit/motion'

export interface WidgetCtx {
  data: AppData; r: MonthResult; today: string; streak: Streak | null
  parts: ReactNode                                   // i quattro blocchi (vivono nella Home: aprono il dettaglio); senza entrate niente
  daily: number                                      // quanto si può spendere oggi (il numero del giorno)
  onOpen: (tx: ClassifiedTx) => void; onAll: () => void
  onEvent?: (id: string, date: string) => void          // apre una voce del calendario (prossimi pagamenti, programma)
}
const k = (s: string) => s as keyof Dict
const essentialsMonth = (c: WidgetCtx) => (c.r.buckets.find(b => b.bucket.id === 'essentials')?.available ?? 0) + (c.r.paidFirst ?? 0)

/** Una linea sottile da una serie di valori (mini grafico): l'ultimo punto è marcato. */
function Spark({ values, dashedFrom }: { values: number[]; dashedFrom?: number }) {
  if (values.length < 2) return null
  const max = Math.max(...values), min = Math.min(0, ...values), span = Math.max(1, max - min)
  const pts = values.map((v, i) => [(i / (values.length - 1)) * 100, 30 - ((v - min) / span) * 28] as const)
  const line = (a: readonly (readonly [number, number])[]) => a.map(p => p.join(',')).join(' ')
  const cut = dashedFrom ?? values.length
  return (
    <svg className="w-spark" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={line(pts.slice(0, cut))} />
      {cut < values.length && <polyline className="dash" points={line(pts.slice(cut - 1))} />}
    </svg>
  )
}

/** Il grafico di fine mese, da leggere col dito: tenendolo premuto (o passando col mouse) dice il giorno e la spesa
 *  fino a quel giorno, vera prima di oggi e prevista dopo. Lasciato, torna com'era. */
function ScrubSpark({ values, days, dashedFrom, currency }: { values: number[]; days: string[]; dashedFrom: number; currency: string }) {
  const { t, money, date } = useI18n()
  const [at, setAt] = useState<number | null>(null)
  if (values.length < 2) return null
  const max = Math.max(...values), min = Math.min(0, ...values), span = Math.max(1, max - min)
  const y = (v: number) => 30 - ((v - min) / span) * 28
  const pts = values.map((v, i) => [(i / (values.length - 1)) * 100, y(v)] as const)
  const line = (a: readonly (readonly [number, number])[]) => a.map(p => p.join(',')).join(' ')
  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    setAt(Math.max(0, Math.min(values.length - 1, Math.round(((e.clientX - r.left) / r.width) * (values.length - 1)))))
  }
  const i = at ?? dashedFrom - 1
  const x = (i / (values.length - 1)) * 100
  return (
    <div className="w-scrub" onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); pick(e) }} onPointerMove={e => { if (at != null || e.pointerType === 'mouse') pick(e) }}
         onPointerUp={() => setAt(null)} onPointerCancel={() => setAt(null)} onPointerLeave={e => { if (e.pointerType === 'mouse') setAt(null) }}>
      <p className={`w-scrub-read${at == null ? ' idle' : ''}`} aria-live="polite">
        {days[i] && <>{date(days[i], { day: 'numeric', month: 'short' })} · {t(i < dashedFrom ? 'hw.scrubSpent' : 'hw.scrubPlan', { amount: money(values[i], currency) })}</>}</p>
      <div className="w-scrub-area">
      <svg className="w-spark w-spark-big" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
        <polyline points={line(pts.slice(0, dashedFrom))} />
        {dashedFrom < values.length && <polyline className="dash" points={line(pts.slice(dashedFrom - 1))} />}
        <line className="w-scrub-line" x1={x} x2={x} y1={0} y2={32} />
      </svg>
      <span className="w-scrub-dot" style={{ left: `${x}%`, top: `${(y(values[i]) / 32) * 100}%` }} aria-hidden="true" />
      </div>
    </div>
  )
}

/** Un importo che scorre fino al valore nuovo quando cambia (il totale da pagare dopo «Segna come fatto»). */
function CountMoney({ value, currency }: { value: number; currency: string }) {
  return <Money value={useCountUp(value)} currency={currency} />
}

/** Le spese di oggi: quella appena aggiunta entra dall'alto, le altre restano ferme. */
function TodayList({ list, c }: { list: ClassifiedTx[]; c: WidgetCtx }) {
  const isNew = useArrivals(list.map(x => x.id))
  return <ul className="tx-list">{list.map(tx => <TxRow key={tx.id} tx={tx} settings={c.data.settings} onOpen={c.onOpen} className={isNew(tx.id) ? 'row-in' : undefined} />)}</ul>
}

/** I prossimi pagamenti: quello segnato come fatto si spunta ed esce, le altre righe salgono; quella che arriva da sotto entra. */
function UpcomingRows({ list, c }: { list: ReturnType<typeof upcomingPayments>; c: WidgetCtx }) {
  const { t, date } = useI18n()
  const cur = c.data.settings.currency
  const id = (x: (typeof list)[number]) => x.event.id + x.date
  const rows = useLeaving(list, id)
  const isNew = useArrivals(list.map(id))
  return <ul className="w-rows w-up">{rows.map(({ item: x, leaving }) => {
    const n = daysBetween(c.today, x.date)
    return <li key={id(x)} aria-hidden={leaving || undefined} {...(leaving ? { className: 'row-out' }
               : { ...press(() => c.onEvent?.(x.event.id, x.date)), className: `w-press${isNew(id(x)) ? ' row-in' : ''}` })}>
      {leaving ? <span className="w-done" aria-hidden="true"><Icon name="check" size={16} /></span> : <Monogram service={x.event.service} name={x.event.title} size={26} />}
      <span>{x.event.title}</span>
      <small>{n === 0 ? t('now.today') : n === 1 ? t('now.tomorrow') : n <= 7 ? t('now.inDays', { n }) : date(x.date, { day: 'numeric', month: 'short' })}{x.event.kind === 'bill' ? ` · ${t('ev.estimateTag')}` : ''}</small>
      {x.event.amount != null ? <Money value={x.event.amount} currency={cur} /> : <span />}</li>
  })}</ul>
}

/** Barrette dei giorni (ultimi 7): l'ultima è oggi. */
function Bars({ values }: { values: number[] }) {
  const max = Math.max(1, ...values)
  return <div className="w-bars" aria-hidden="true">{values.map((v, i) => <span key={i} className={i === values.length - 1 ? 'now' : ''} style={{ height: `${Math.max(4, (v / max) * 100)}%` }} />)}</div>
}

/** Freccia di andamento con la percentuale: verde se va bene (meno spese, più capitale). */
function TrendTag({ delta, base, goodWhenDown }: { delta: number; base: number; goodWhenDown?: boolean }) {
  if (!base) return null
  const pct = Math.round((delta / base) * 100)
  if (!pct) return <span className="w-trend">=</span>
  const good = goodWhenDown ? pct < 0 : pct > 0
  return <span className={`w-trend ${good ? 'good' : 'bad'}`}>{pct > 0 ? '↑' : '↓'} {Math.abs(pct)}%</span>
}

export function Widget({ id, c }: { id: WidgetId; c: WidgetCtx }) {
  const { t, money, lang } = useI18n()
  const s = c.data.settings, cur = s.currency
  const box = (body: ReactNode, more?: () => void, attention = false) => (
    <section className={`widget w-${id}${attention ? ' attention' : ''}`}>
      <h2 className="w-title">{t(ENV.flags.monthlyPlan && id === 'forecast' ? 'plan.title' : k(`hw.${id}`))}{more && <button className="w-more" onClick={more} aria-label={t('hw.more')}><Icon name="chevron" size={16} /></button>}</h2>
      {body}
    </section>
  )
  switch (id) {
    case 'parts': return c.parts ? <section className="widget w-parts">{c.parts}</section> : null

    case 'today': {
      // quanto hai speso oggi rispetto al numero del giorno, e le spese di oggi
      const list = c.r.transactions.filter(x => !x.upcoming && x.date === c.today)
      const spent = list.filter(x => x.type === 'expense').reduce((a, x) => a + (x.amountIn ?? 0), 0)
      const over = c.daily > 0 && spent > c.daily
      return box(<>
        <p className="w-big"><Money value={spent} currency={cur} />{c.daily > 0 && <small> {t('hw.todayOf', { amount: money(c.daily, cur) })}</small>}</p>
        {/* lo sforamento detto a parole e con un'icona, non solo con il rosso della barra */}
        {over && <p className="w-over"><Icon name="alert" size={16} />{t('hw.todayOver', { amount: money(spent - c.daily, cur) })}</p>}
        {c.daily > 0 && <Meter value={spent / c.daily} color={over ? 'var(--bad)' : undefined} label={t('hw.today')} />}
        {list.length ? <TodayList list={list.slice(0, 3)} c={c} />
          : <p className="w-note">{t('home.nothingToday')}</p>}
      </>, c.onAll, over)
    }

    case 'forecast': {
      // con il Piano del mese (Alpha) al posto della proiezione: previsto, ricevuto, spese pianificate, extra
      if (ENV.flags.monthlyPlan) {
        const plan = monthPlanning(c.r, s, c.today)
        if (!plan) return null
        return box(<dl className="plan-budget">
          <div className="plan-budget-row"><dt>{t('plan.expected')}</dt><dd><Money value={plan.expected} currency={cur} /></dd></div>
          <div className="plan-budget-row"><dt>{t('plan.receivedShort')}</dt><dd><Money value={plan.received} currency={cur} /> / <Money value={plan.expected} currency={cur} /></dd></div>
          <div className="plan-budget-row"><dt>{t('plan.plannedExpensesShort')}</dt><dd><Money value={plan.plannedExpenses} currency={cur} /></dd></div>
          <div className="plan-budget-row"><dt>{t('plan.extraShort')}</dt><dd><Money value={plan.extra} currency={cur} /></dd></div>
        </dl>)
      }
      // come finisce il mese: la spesa fin qui (linea) e la proiezione a questo ritmo (tratteggio)
      const f = forecastMonth(c.r, c.today)
      if (!f || c.r.income <= 0) return null
      const days = dailySpending(c.r), at = days.findIndex(d => d.day === c.today) + 1
      const perDay = f.variablePerDay, cum = days.slice(0, at).map(d => d.cumulative)
      const proj = days.slice(at).map((_, i) => (cum.at(-1) ?? 0) + perDay * (i + 1))
      const left = f.projectedLeftOver
      return box(<>
        <p className={`w-big${left < 0 ? ' bad-text' : ''}`}><Money value={left} currency={cur} /></p>
        <p className="w-note">{t(left < 0 ? 'ana.endOver' : 'ana.endLeft')}</p>
        <ScrubSpark values={[...cum, ...proj]} days={days.map(d => d.day)} dashedFrom={cum.length} currency={cur} />
        <p className="w-legend"><span>{t('hw.spentSoFar', { amount: money(f.spentSoFar, cur) })}</span><span>{t('hw.perDay', { amount: money(perDay, cur) })}</span></p>
      </>, () => navigate({ tab: 'analysis', view: 'month' }), left < 0)
    }

    case 'week': {
      const w = lastDays(c.r.transactions, c.today)
      const perDay = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(Date.parse(c.today) - (6 - i) * 864e5).toISOString().slice(0, 10)
        return c.r.transactions.filter(x => x.type === 'expense' && !x.upcoming && x.date === d).reduce((a, x) => a + (x.amountIn ?? 0), 0)
      })
      const cat = s.categories.find(x => x.id === w.topCategory)
      return box(<>
        <p className="w-big"><Money value={w.spent} currency={cur} /> <TrendTag delta={w.spent - w.before} base={w.before} goodWhenDown /></p>
        {/* senza spese il grafico sarebbe solo una riga vuota */}
        {w.count > 0 && <Bars values={perDay} />}
        <p className="w-note">{cat ? t('hw.weekTop', { cat: categoryName(cat, t), amount: money(w.topAmount, cur) }) : w.count ? t('hw.weekSpent', { n: w.count }) : t('hw.weekNone')}</p>
      </>)
    }

    case 'upcoming': {
      // i prossimi 30 giorni dal calendario: affitto, bollette, rate, abbonamenti (quelli non ancora fatti: anche quelli
      // pagati da un movimento collegato alla loro volta). Senza pagamenti, una riga e la strada per aggiungerli.
      const list = upcomingPayments(s, c.today, 30, linkedOccurrences(c.data.transactions, s))
      if (!list.length) return box(<>
        <p className="w-note">{t('hw.noUpcoming')}</p>
        <button className="link-btn" onClick={() => navigate({ tab: 'profile', page: 'recurring' })}>{t('hw.manageRecurring')} →</button>
      </>, () => navigate({ tab: 'analysis', view: 'calendar' }))
      const total = list.reduce((a, x) => a + (x.event.amount ?? 0), 0)
      return box(<>
        <p className="w-big"><CountMoney value={total} currency={cur} /><small> {t('hw.upcomingCount', { n: list.length })}</small></p>
        <UpcomingRows list={list.slice(0, 3)} c={c} />
        <button className="link-btn" onClick={() => navigate({ tab: 'profile', page: 'recurring' })}>{t('hw.manageRecurring')} →</button>
      </>, () => navigate({ tab: 'analysis', view: 'calendar' }))
    }

    case 'tips': {
      const end = ENV.flags.monthlyPlan ? null : forecastMonth(c.r, c.today)?.projectedLeftOver ?? null
      // ogni consiglio porta dove si agisce: i risparmi per quelli sul capitale, gli obiettivi per «nessun obiettivo»
      const out: string[] = [], go: (() => void)[] = []
      const toCapital = () => navigate({ tab: 'profile', page: 'capital' })
      if (s.capital?.parts.length) for (const a of capitalAdvice(s.capital, end, essentialsMonth(c))) {
        go.push(toCapital)
        out.push(a.id === 'cover' ? t('cap.adv.cover', { deficit: money(a.deficit, cur), part: a.part, available: money(a.available, cur) })
          : a.id === 'protectedOnly' ? t('cap.adv.protectedOnly', { deficit: money(a.deficit, cur), usable: money(a.usable, cur) })
          // un mese al singolare; i decimali come li scrive la lingua (1,5 in italiano, 1.5 in inglese)
          : a.id === 'emergencyLow' ? t(a.months === 1 ? 'cap.adv.emergencyLowOne' : 'cap.adv.emergencyLow', { months: new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(a.months) })
          : t('cap.adv.used', { pct: a.pct }))
      } else if (end != null && end < 0) { out.push(t('tip.overMonth', { amount: money(-end, cur) })); go.push(() => navigate({ tab: 'analysis', view: 'month' })) }
      if (!(c.data.goals ?? []).some(g => !g.removed)) { out.push(t('tip.noGoal')); go.push(() => navigate({ tab: 'profile', page: 'goals' })) }
      if (!out.length) return null
      return box(<ul className="w-tips">{out.slice(0, 2).map((x, i) => <li key={x} {...press(go[i])}>{x}<Icon name="chevron" size={16} className="row-chev" /></li>)}</ul>, undefined, end != null && end < 0)
    }

    case 'missions': {
      const todays = c.r.transactions.filter(x => !x.upcoming && x.date === c.today)
      const spentToday = todays.filter(x => x.type === 'expense').reduce((a, x) => a + (x.amountIn ?? 0), 0)
      const weekAgo = new Date(Date.parse(c.today) - 6 * 864e5).toISOString().slice(0, 10)
      const saved = (c.data.goals ?? []).some(g => g.contributions.some(x => x.amount > 0 && x.date >= weekAgo))
        || c.r.transactions.some(x => x.type === 'saving' && !x.upcoming && (x.date ?? '') >= weekAgo)
      const list = missions({ loggedToday: !!c.streak?.doneToday || todays.length > 0, spentToday, dailyAllowance: c.daily, streak: c.streak?.count ?? 0, savedThisWeek: saved })
        // senza la cifra del giorno (la Home mostra gli Essenziali del mese) la missione «resta sotto il numero del giorno» non ha senso
        .filter(m => m.id !== 'underDaily' || c.daily > 0)
      const done = list.filter(m => m.done).length
      return box(<>
        <p className="w-big">{t('hw.missionsDone', { done, total: list.length })}</p>
        <Meter value={done / list.length} label={t('hw.missions')} />
        <ul className="w-missions">{list.map(m => (
          <li key={m.id} className={m.done ? 'done' : ''}><span className="w-check" aria-hidden="true">{m.done && <Icon name="check" size={12} />}</span>{t(k(`ms.${m.id}`))}</li>))}</ul>
      </>)
    }

    case 'capital': {
      if (!s.capital?.parts.length) return null
      const sum = capitalSummary(s.capital)
      // con i prezzi crypto già scaricati su questo dispositivo, come in Investi
      const inv = c.data.investments?.holdings.length
        ? portfolioSummary(investmentsWithLive(c.data.investments, quotesFor(c.data.investments.holdings, s.currency, readPrices().live)), s, c.today).value : 0
      return box(<>
        <p className="w-big"><Money value={sum.total} currency={cur} /> <TrendTag delta={sum.total - sum.start} base={sum.start} /></p>
        {s.capital.history.length > 1 && <Spark values={s.capital.history.map(h => h.total)} />}
        {/* protetto e utilizzabile come una barra sola divisa in due */}
        <div className="w-split" aria-hidden="true"><span style={{ flex: sum.protected }} /><span style={{ flex: sum.usable }} /></div>
        <p className="w-legend"><span>{t('cap.protected')} {money(sum.protected, cur)}</span><span>{t('cap.usable')} {money(sum.usable, cur)}</span></p>
        {inv != null && inv > 0 && <p className="w-note">{t('hw.withInvest', { amount: money(sum.total + inv, cur) })}</p>}
      </>, () => navigate({ tab: 'profile', page: 'capital' }))
    }

    case 'emergency': {
      const amount = (s.capital?.parts ?? []).filter(p => p.kind === 'emergency').reduce((a, p) => a + Math.max(0, p.amount), 0)
      const month = essentialsMonth(c)
      if (!amount || !month) return null
      const months = amount / month
      return box(<>
        <p className="w-big">{t('hw.emergencyMonths', { n: new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(months) })}</p>
        <Meter value={months / 3} color={months < 3 ? 'var(--b2)' : 'var(--good)'} label={t('hw.emergency')} />
        <p className="w-note">{t('hw.emergencyText', { amount: money(amount, cur) })}</p>
      </>, () => navigate({ tab: 'profile', page: 'capital' }), months < 1)
    }

    case 'goals': {
      const goals = (c.data.goals ?? []).filter(g => !g.removed).slice(0, 3)
      if (!goals.length) return null
      const month = c.today.slice(0, 7)
      return box(<ul className="w-goals">{goals.map(g => {
        const st = goalStatus(g, c.today), put = g.contributions.filter(x => x.date.startsWith(month)).reduce((a, x) => a + x.amount, 0)
        return <li key={g.id}><span className="goal-line"><span className="goal-name">{g.name}</span><span className="goal-amt">{Math.round(st.pct * 100)}%</span></span>
          <Meter value={st.pct} label={g.name} />
          <small>{st.done ? t('goal.reached') : put > 0 ? t('hw.goalMonth', { amount: money(put, cur) }) : t('goal.of', { amount: money(g.target, cur) })}</small></li>
      })}</ul>, () => navigate({ tab: 'profile', page: 'goals' }))
    }

    case 'streak': {
      if (!c.streak) return null
      const days = new Set(c.data.activity ?? [])
      const week = Array.from({ length: 7 }, (_, i) => new Date(Date.parse(c.today) - (6 - i) * 864e5).toISOString().slice(0, 10))
      return box(<>
        <p className="w-big">{t('hw.streakDays', { n: c.streak.count })}<small> {t('hw.streakBestShort', { n: c.streak.best })}</small></p>
        <div className="w-dots" aria-hidden="true">{week.map(d => <span key={d} className={days.has(d) ? 'on' : ''} />)}</div>
      </>, () => navigate({ tab: 'profile', page: 'progress' }))
    }

    case 'schedule': return <Schedule c={c} box={box} />
    case 'calendar': return <CalendarMini c={c} box={box} />
    case 'subscriptions': return <Subscriptions c={c} box={box} />
    case 'documents': return <Documents c={c} box={box} />
    case 'markets': return <Markets box={b => box(b)} />
    case 'events': return <Events c={c} box={b => box(b)} />
  }
}

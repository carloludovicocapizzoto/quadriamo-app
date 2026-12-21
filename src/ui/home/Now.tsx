import { ENV } from '../../env'
// Home → "Adesso": risponde a "cosa devo fare oggi?" come un assistente discreto. Una superficie in vetro sotto il numero
// del giorno (una delle poche: Costituzione, 17/10), un titolo che dice quante cose chiedono un'azione, le prime tre voci
// (engine/now, solo regole) e le altre a richiesta, che si aprono con un'espansione naturale. Ogni voce porta dove serve.
import { useMemo, useState, type ReactNode } from 'react'
import { categoryChanges, daysBetween, isActionable, periodOf, prevMonth, type YearMonth, forecastMonth, linkedOccurrences, nowItems, type MonthResult, type NowItem } from '../../engine'
import { monthPlanning } from '../../engine/monthPlanning'
import { navigate } from '../../app/router'
import { useI18n } from '../../i18n/core'
import type { AppData } from '../../store/state'
import { categoryName } from '../names'
import { Icon, type IconName } from '../Icon'
import { Monogram } from '../kit/Monogram'
import { Money } from '../kit/Money'
import { tap } from '../kit/motion'
import { useEvents } from '../calendar/useEvents'
import { Sheet } from '../kit/Sheet'
import { Receipt } from '../receipt/Receipt'
import { QuadrinoPill } from '../quadrino/QuadrinoPill'

const SHOWN = 3

export function Now({ data, r, today, hasPlan, onLog, onEvent }: { data: AppData; r: MonthResult; today: string; hasPlan: boolean; onLog: () => void; onEvent?: (id: string, date: string) => void }) {
  const { t, money } = useI18n()
  const { toggleDone } = useEvents()
  const [open, setOpen] = useState(false)
  // Quadrino fa un saltello quando segni una cosa come fatta
  const [hop, setHop] = useState(false)
  const cheer = () => { setHop(true); window.setTimeout(() => setHop(false), 800) }
  const [receipt, setReceipt] = useState<YearMonth | null>(null)
  // l'ora conta solo per il promemoria serale: si legge all'apertura della Home
  const [hour] = useState(() => new Date().getHours())
  const s = data.settings, cur = s.currency
  const changes = useMemo(() => hasPlan ? categoryChanges(r.ym, data.transactions, s, today, 3, true) : [], [hasPlan, r.ym, data.transactions, s, today])
  const items = useMemo(() => nowItems({
    events: s.events, paid: linkedOccurrences(data.transactions, s), goals: data.goals, today, hour, changes,
    loggedToday: data.transactions.some(x => x.date === today),
    leftOver: hasPlan && !ENV.flags.monthlyPlan ? forecastMonth(r, today)?.projectedLeftOver ?? null : null,
    // lo stesso calcolo dell'avviso rosso sotto il numero grande: le due cose dicono sempre la stessa cosa
    shortfall: ENV.flags.monthlyPlan ? monthPlanning(r, s, today)?.shortfall ?? 0 : 0,
    // nei primi 5 giorni del mese: la ricevuta di quello appena finito, se ha movimenti
    receipt: daysBetween(r.period.start, today) < 5 && data.transactions.some(x => x.date && x.date < r.period.start && x.date >= periodOf(prevMonth(r.ym), s.monthStartDay).start) ? prevMonth(r.ym) : null,
  }), [s, data.goals, data.transactions, today, hour, changes, hasPlan, r])
  const todo = items.filter(isActionable).length
  // Quadrino si preoccupa se una parte è sotto zero o il mese rischia di finire sotto
  const worried = r.buckets.some(b => b.remaining < 0) || items.some(x => x.type === 'pace' || x.type === 'shortfall')
  const when = (days: number) => days === 0 ? t('now.today') : days === 1 ? t('now.tomorrow') : t('now.inDays', { n: days })

  const row = (x: NowItem, i: number): ReactNode => {
    let lead: ReactNode, title: ReactNode, detail: ReactNode = null, end: ReactNode = null, go = () => navigate({ tab: 'analysis', view: 'calendar' })
    const ico = (n: IconName, tone = '') => <span className={`now-ico ${tone}`}><Icon name={n} size={18} /></span>
    const mono = (e: { service?: string | null; title: string }) => <Monogram service={e.service} name={e.title} size={32} />
    // una voce sola del calendario si apre lì, sulla Home (dettaglio, Fatto, Modifica); più voci portano al calendario
    const peek = (id: string, date: string) => { if (onEvent) go = () => onEvent(id, date) }
    switch (x.type) {
      case 'late':
        lead = mono(x.event); title = x.event.title; detail = t('now.late', { n: x.days }); peek(x.event.id, x.date)
        break
      case 'today':
        lead = isActionable(x) ? ico('alert', 'warn') : ico('month')
        title = x.events.length === 1 ? x.events[0].title : t('now.todayMany', { n: x.events.length })
        if (x.events.length === 1) peek(x.events[0].id, today)
        detail = x.events.length > 1 ? x.events.slice(0, 3).map(e => e.title).join(' · ') : t('now.today')
        end = x.amount > 0 ? <Money value={-x.amount} currency={cur} /> : null
        break
      case 'docExpired':
        lead = ico('idcard', 'bad'); title = t('now.docExpired', { name: x.event.title }); detail = t(x.days === 1 ? 'now.docExpiredOne' : 'now.docExpiredD', { n: x.days })
        go = () => navigate({ tab: 'profile', page: 'documents' })
        break
      case 'doc':
        lead = ico('idcard', x.days <= 14 ? 'warn' : ''); title = t('now.doc', { name: x.event.title }); detail = when(x.days)
        go = () => navigate({ tab: 'profile', page: 'documents' })
        break
      case 'shortfall':
        lead = ico('alert', 'bad'); title = t('now.shortfall', { amount: money(x.amount, cur) }); detail = t('now.shortfallD')
        go = () => navigate({ tab: 'profile', page: 'budget' })
        break
      case 'pace':
        lead = ico('growth', 'bad'); title = t('now.pace', { amount: money(x.leftOver, cur) }); detail = t('now.paceD')
        go = () => navigate({ tab: 'analysis', view: 'month' })
        break
      case 'nextOut':
        lead = mono(x.event); title = x.event.title; detail = `${t('now.nextOut')} · ${when(x.days)}${x.event.kind === 'bill' ? ` · ${t('ev.estimateTag')}` : ''}`; peek(x.event.id, x.date)
        end = x.event.amount != null ? <Money value={-x.event.amount} currency={cur} /> : null
        break
      case 'price':
        lead = mono(x.event); title = t('now.price', { name: x.event.title, pct: x.pct }); detail = t('now.priceD', { amount: money(x.yearly, cur) })
        go = () => navigate({ tab: 'profile', page: 'yearCost' })
        break
      case 'category':
        lead = ico('chart', 'warn'); title = t('now.category', { name: categoryName(x.change.category, t), pct: x.change.pct ?? 0 })
        detail = t('now.categoryD', { amount: money(x.change.diff, cur) })
        go = () => navigate({ tab: 'analysis', view: 'month' })
        break
      case 'nextIn':
        lead = mono(x.event); title = x.event.title; detail = `${t('now.nextIn')} · ${when(x.days)}`; peek(x.event.id, x.date)
        end = x.event.amount != null ? <Money className="good-text" value={x.event.amount} currency={cur} /> : null
        break
      case 'log':
        lead = ico('plus'); title = t('now.log'); detail = t('now.logD'); go = onLog
        break
      case 'receipt':
        lead = ico('list'); title = t('now.receipt'); detail = t('now.receiptD'); go = () => setReceipt(x.ym)
        break
      case 'goal':
        lead = ico('target'); title = t('now.goal', { name: x.goal.name, amount: money(x.left, cur) }); detail = when(x.days)
        go = () => navigate({ tab: 'profile', page: 'goals' })
        break
    }
    return (
      <li key={`${x.type}${i}`} style={{ animationDelay: `${i * 40}ms` }}>
        <button type="button" className="now-row" onClick={() => { tap(); go() }}>
          {lead}
          <span className="now-main"><span>{title}</span>{detail && <small>{detail}</small>}</span>
          {end && <span className="now-end">{end}</span>}
        </button>
        {x.type === 'late' && <button type="button" className="now-act" aria-label={`${t('now.done')} · ${x.event.title}`}
          onClick={() => { tap(); toggleDone(x.event.id, x.date); cheer() }}>{t('now.done')}</button>}
      </li>
    )
  }

  return (
    <section className="glass-card now" aria-label={t('now.title')}>
      <div className="now-top">
        <p className="now-eyebrow">{t('now.title')}</p>
        <QuadrinoPill hop={hop} worried={worried} />
      </div>
      <h2 className="now-head">{todo ? (todo === 1 ? t('now.todoOne') : t('now.todo', { n: todo })) : items.length ? t('now.calm') : t('now.nothing')}</h2>
      {items.length > 0 && <ul className="now-list">{items.slice(0, SHOWN).map(row)}</ul>}
      {items.length > SHOWN && <>
        <div className={`now-more${open ? ' open' : ''}`}><ul className="now-list">{items.slice(SHOWN).map((x, i) => row(x, i + SHOWN))}</ul></div>
        <button className="link-btn now-toggle" aria-expanded={open} onClick={() => { tap(); setOpen(o => !o) }}>
          {open ? t('now.less') : t('now.more', { n: items.length })}</button>
      </>}
      <Sheet open={!!receipt} onClose={() => setReceipt(null)} title={t('rc.title')}>{receipt && <Receipt ym={receipt} />}</Sheet>
    </section>
  )
}

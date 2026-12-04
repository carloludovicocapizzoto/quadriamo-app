import { useMemo, useState } from 'react'
import { navigate } from '../app/router'
import { Icon } from './Icon'
import {
  computeYear, emptyInvestments, holdingMove, investmentsWithLive, pacFutureValue, portfolioHistory, portfolioMove, portfolioSummary, position, priceHistory, savingsOf,
  type Investments, type Settings, type Transaction,
} from '../engine'
import { useI18n } from '../i18n/core'
import { useStore } from '../store/context'
import { canWritePortfolioLedger } from '../sync/protocol'
import { newId } from '../store/state'
import { decimalText } from './kit/decimal'
import { Money } from './kit/Money'
import { Outcome } from './Outcome'
import { Empty } from './kit/Empty'
import { Sheet } from './kit/Sheet'
import { tap } from './kit/motion'
import { DepositDetail, HoldingDetail, PacDetail, PriceChart } from './HoldingSheet'
import { InvestChart } from './InvestChart'
import { useLivePrices } from './livePrices'

type Open = { kind: 'holding' | 'deposit'; id: string } | { kind: 'pac' } | null

/**
 * Investimenti, compatti: in cima quanto vale tutto, sotto un elenco solo (risparmi, titoli, conti deposito, piano di
 * accumulo), una riga per voce. Toccando una riga si apre la sua scheda con i dettagli e i campi da cambiare.
 */
export function InvestmentsView({ settings, transactions, today, year, onYear }: {
  settings: Settings; transactions: Transaction[]; today: string; year: number; onYear: (y: number) => void
}) {
  const { t, money, lang, date } = useI18n()
  const num = (v: number | null | undefined) => decimalText(v, lang)
  const { state, dispatch, storage, lease } = useStore()
  const cloud = storage?.getSnapshot().cloud
  const ledgerWritesAllowed = canWritePortfolioLedger(lease?.scope.kind ?? 'guest', cloud)
  const inv: Investments = state.data?.investments ?? emptyInvestments()
  const cur = settings.currency
  const pct = (n: number | null) => n == null ? '—' : new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' }).format(n)
  const save = (fn: (x: Investments) => void) => {
    const next = structuredClone(inv); fn(next)
    if (next.holdings.some(h => h.tradeLedgerVersion === 1 || h.opening || !!Object.keys(h.deletedTrades ?? {}).length)) next.ledgerSchema = 1
    dispatch({ type: 'setInvestments', investments: next })
  }

  // prezzi automatici (crypto) e prezzi a mano precedenti: solo su questo dispositivo, mai nei dati sincronizzati
  const prices = useLivePrices(inv, settings, today)
  const o = portfolioSummary(investmentsWithLive(inv, prices.byHolding), settings, today)
  const move = portfolioMove(inv, settings, prices.byHolding, prices.days)
  const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${money(Math.abs(n), cur)}`
  const day = (iso: string) => date(iso, { day: 'numeric', month: 'short' })
  const liveTimes = Object.values(prices.byHolding).map(q => q.at).sort()
  const liveAt = liveTimes.length ? new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit' }).format(new Date(liveTimes[0])) : null
  const history = useMemo(() => portfolioHistory(inv, settings, today), [inv, settings, today])
  const months = useMemo(() => computeYear(year, transactions, settings, today).months, [year, transactions, settings, today])
  const fv = pacFutureValue(inv.pac.monthly, inv.pac.yearlyReturn, inv.pac.years)
  const sav = settings.capital?.parts.length ? savingsOf(transactions, settings, today) : null
  const [open, setOpen] = useState<Open>(null)
  const [adding, setAdding] = useState(false)
  const hIdx = open?.kind === 'holding' ? inv.holdings.findIndex(h => h.id === open.id) : -1
  const dIdx = open?.kind === 'deposit' ? inv.deposits.findIndex(d => d.id === open.id) : -1
  const go = (x: Open) => { tap(); setOpen(x) }

  const add = (kind: 'holding' | 'deposit') => {
    const id = newId()
    save(x => {
      if (kind === 'holding') x.holdings.push({ id, name: '', type: 'etf', currency: null, units: null, avgPrice: null, manualPrice: null })
      else x.deposits.push({ id, name: '', amount: 0, yearlyRate: 0.03, start: today, termMonths: 12, compound: 'month' })
    })
    setAdding(false); setOpen({ kind, id })
  }
  const sheetTitle = hIdx >= 0 ? (inv.holdings[hIdx].name || t('inv.newHolding'))
    : dIdx >= 0 ? (inv.deposits[dIdx].name || t('inv.newDeposit')) : open?.kind === 'pac' ? t('inv.pac') : ''

  return (
    <div className={`inv-flow${history.length > 1 ? ' has-chart' : ''}`}>
      {/* in cima il totale; sul telefono il grafico subito sotto, sul computer a lato di tutto l'elenco */}
      <div className="inv-top">{o.holdings.length || inv.deposits.length
        ? <Outcome value={o.value} currency={cur} label={t('inv.valueToday')} detail={o.value == null || o.invested == null ? t('inv.incomplete') : undefined}
            totals={[{ label: t('inv.invested'), value: o.invested }, { label: t('inv.gain'), value: o.gain },
              ...(o.realized ? [{ label: t('inv.realized'), value: o.realized }] : []), { label: t('inv.return'), value: pct(o.return) }]}>
            {/* come si è mosso il mercato per te: 24 ore per i prezzi automatici, dall'ultimo prezzo scritto per gli altri */}
            {move && <p className={`inv-move${move.amount < 0 ? ' bad-text' : ''}`} data-testid="inv-move">
              {t(move.since ? 'inv.moveSince' : 'inv.moveToday', { date: move.since ? day(move.since) : '', amount: signed(move.amount), pct: pct(move.pct) })}</p>}
          </Outcome>
        : <Empty title={t('inv.emptyTitle')} text={t('inv.emptyText')} />}</div>
      {history.length > 1 && <InvestChart points={history} currency={cur} />}

      <div className="inv-rest">
      <ul className="group-list inv-list">
        {sav && <li><button className="row" onClick={() => { tap(); navigate({ tab: 'profile', page: 'capital' }) }}>
          <span className="row-main"><span>{t('prof.capital')}</span>
            <small>{sav.interest > 0 ? t('inv.savLine', { interest: money(sav.interest, cur) }) : t('inv.kind.savings')}</small></span>
          <span className="row-value"><Money value={sav.balance} currency={cur} /></span><Icon name="chevron" size={18} className="row-chev" />
        </button></li>}

        {o.holdings.map(({ holding: h, value, gain, return: r, missingValue, price }) => {
          const units = position(h).units
          const m = holdingMove(h, settings, prices.byHolding[h.id], prices.days[h.id])
          return <li key={h.id}><button className="row" onClick={() => go({ kind: 'holding', id: h.id })}>
            <span className="row-main"><span>{h.name || t('inv.newHolding')}</span>
              <small>{t(`inv.t.${h.type ?? 'etf'}` as 'inv.t.etf')}{units ? ` · ${t(units === 1 ? 'inv.unitsOne' : 'inv.unitsShort', { n: num(units) })}` : ''}
                {r != null ? <> · <span className={r < 0 ? 'bad-text' : ''}>{pct(r)}</span></> : ''}{missingValue && price == null ? ` · ${t('inv.noValue')}` : ''}
                {m && <> · <span className={m.pct < 0 ? 'bad-text' : ''}>{t(m.since ? 'inv.rowSince' : 'inv.rowToday', { date: m.since ? day(m.since) : '', pct: pct(m.pct) })}</span></>}</small></span>
            <PriceChart points={priceHistory(h)} small />
            <span className={`row-value${(gain ?? 0) < 0 ? ' bad-text' : ''}`}>{value != null ? money(value, cur) : '—'}</span>
            <Icon name="chevron" size={18} className="row-chev" />
          </button></li>
        })}

        {o.deposits.map(({ deposit: d, value }) => (
          <li key={d.id}><button className="row" onClick={() => go({ kind: 'deposit', id: d.id })}>
            <span className="row-main"><span>{d.name || t('inv.newDeposit')}</span>
              <small>{d.name && d.name !== t('inv.kind.deposit') ? `${t('inv.kind.deposit')} · ` : ''}{pct(d.yearlyRate).replace('+', '')}{d.compound ? ` · ${t(`cap.compound.${d.compound}`)}` : ''}</small></span>
            <span className="row-value">{money(value, cur)}</span><Icon name="chevron" size={18} className="row-chev" />
          </button></li>
        ))}

        <li><button className="row" onClick={() => go({ kind: 'pac' })}>
          <span className="row-main"><span>{t('inv.pac')}</span>
            <small>{t('inv.pacLine', { monthly: money(inv.pac.monthly, cur), years: inv.pac.years })}</small></span>
          <span className="row-value muted"><Money value={fv} currency={cur} /></span><Icon name="chevron" size={18} className="row-chev" />
        </button></li>
      </ul>

      {adding ? <div className="inv-add-pick">
        <button className="btn" onClick={() => add('holding')}>{t('inv.addHolding')}</button>
        <button className="btn" onClick={() => add('deposit')}>{t('inv.addDeposit')}</button>
        <button className="link-btn" onClick={() => setAdding(false)}>{t('action.cancel')}</button>
      </div> : <button className="link-btn inv-add" onClick={() => { tap(); setAdding(true) }}>+ {t('inv.add')}</button>}

      {liveAt && <p className="group-foot" data-testid="inv-live-at">{t('inv.liveAt', { time: liveAt })} · <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data provided by CoinGecko</a></p>}
      <p className="group-foot">{t('inv.disclaimer')}</p>
      </div>

      <Sheet open={!!open && (hIdx >= 0 || dIdx >= 0 || open.kind === 'pac')} onClose={() => setOpen(null)} title={sheetTitle}>
        {hIdx >= 0 && <HoldingDetail holding={inv.holdings[hIdx]} settings={settings} today={today}
          ledgerWritesAllowed={ledgerWritesAllowed}
          onChange={h => save(x => { x.holdings[hIdx] = h })}
          onDelete={() => { setOpen(null); save(x => { x.holdings.splice(hIdx, 1) }) }} />}
        {dIdx >= 0 && <DepositDetail deposit={inv.deposits[dIdx]} currency={cur} today={today}
          onChange={d => save(x => { x.deposits[dIdx] = d })}
          onDelete={() => { setOpen(null); save(x => { x.deposits.splice(dIdx, 1) }) }} />}
        {open?.kind === 'pac' && <PacDetail inv={inv} months={months} currency={cur} year={year} onYear={onYear} onChange={next => save(x => { Object.assign(x, next) })} />}
      </Sheet>
    </div>
  )
}

// Le schede degli Investimenti (si aprono toccando una riga). Un titolo (ETF, azione, fondo…) nel dettaglio: quanto vale, come è andato il prezzo, gli acquisti e le vendite.
// Il prezzo si aggiorna a mano (quando guardi il tuo broker): ogni aggiornamento diventa un punto del grafico.
import { useState } from 'react'
import { COMPOUNDS, deleteTrade, depositInterest, pacFutureValue, pacProjection, pacTracker, position, priceHistory, recordTrade, sortedTrades, valueHolding, withPrice,
  type Compound, type Deposit, type Holding, type Investments, type MonthResult, type PricePoint, type Settings } from '../engine'
import { useI18n } from '../i18n/core'
import { newId } from '../store/state'
import { decimalText, parseDecimal } from './kit/decimal'
import { Money } from './kit/Money'
import { tap } from './kit/motion'
import { Segmented } from './kit/Segmented'
import { CURRENCIES } from './names'
import { Outcome } from './Outcome'
import { AmountInput } from './kit/AmountInput'
import { YearNav } from './YearView'

const TYPES = ['etf', 'stock', 'bond', 'fund', 'crypto', 'other'] as const

export function HoldingDetail({ holding: h, settings, today, onChange, onDelete, ledgerWritesAllowed = true }: {
  holding: Holding; settings: Settings; today: string; onChange: (h: Holding) => void; onDelete: () => void; ledgerWritesAllowed?: boolean
}) {
  const { t, lang, money, date } = useI18n()
  const cur = settings.currency
  const hcur = h.currency || cur
  const sym = new Intl.NumberFormat(lang, { style: 'currency', currency: hcur, currencyDisplay: 'narrowSymbol' }).formatToParts(0).find(p => p.type === 'currency')?.value ?? hcur
  const v = valueHolding(h, settings)
  const hist = priceHistory(h)
  const pct = (n: number | null) => n == null ? '—' : new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' }).format(n)
  const first = hist[0], last = hist[hist.length - 1]
  const move = first && last && first !== last ? last.price / first.price - 1 : null
  const [side, setSide] = useState<'buy' | 'sell'>('buy')
  const [tDate, setTDate] = useState(today)
  const [tUnits, setTUnits] = useState('')
  const [tPrice, setTPrice] = useState('')
  const [price, setPrice] = useState(decimalText(v.price, lang))
  const trades = sortedTrades(h.trades ?? []).reverse()
  const units = parseDecimal(tUnits), unitPrice = parseDecimal(tPrice)
  const pos = position(h)
  const owned = pos.units ?? 0
  const canAdd = !!units && units > 0 && !!unitPrice && unitPrice > 0 && !!tDate && tDate <= today && (side === 'buy' || units <= owned)
  const add = () => {
    if (!canAdd || !ledgerWritesAllowed) return
    tap()
    onChange(recordTrade(h, { id: newId(), date: tDate, units: side === 'buy' ? units! : -units!, price: unitPrice! }))
    setTUnits(''); setTPrice('')
  }
  const set = (patch: Partial<Holding>) => onChange({ ...h, ...patch })

  return <div className="holding">
    <Outcome value={v.value} currency={cur} label={t('inv.holdingValue')} detail={v.value == null ? t('inv.noValue') : undefined}
      totals={[{ label: t('inv.invested'), value: v.invested }, { label: t('inv.gain'), value: v.gain },
        ...(v.realized ? [{ label: t('inv.realized'), value: v.realized }] : []), { label: t('inv.return'), value: pct(v.return) }]} />

    <h3 className="sec-title">{t('inv.trend')}</h3>
    {hist.length > 1 ? <>
      <PriceChart points={hist} />
      <p className="small muted">{t('inv.trendLine', { from: date(first.date, { day: 'numeric', month: 'short' }), move: pct(move) })} · {t('inv.lastPrice', { price: money(last.price, hcur) })}</p>
    </> : <p className="small muted">{t('inv.trendEmpty')}</p>}
    <div className="txs-rows">
      <label className="txs-row"><span>{t('inv.price')}</span>
        <span className="txs-unit"><input inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)}
          onBlur={() => { const p = parseDecimal(price); if (p !== (h.manualPrice ?? null)) onChange(withPrice(h, p, today)) }} /><i>{sym}</i></span></label>
    </div>
    <p className="group-foot">{t('inv.priceHint')}</p>

    <h3 className="sec-title">{t('inv.trades')}</h3>
    {!ledgerWritesAllowed && <p className="small muted" role="note">{t('inv.tradeCapabilityHint')}</p>}
    {trades.length ? <ul className="group-list">
      {trades.map(x => (
        <li key={x.id}><div className="row">
          <span className="row-main"><span>{x.units >= 0 ? t('inv.buy') : t('inv.sell')}</span>
            <small>{date(x.date, { day: 'numeric', month: 'short', year: 'numeric' })} · {t(Math.abs(x.units) === 1 ? 'inv.tradeLineOne' : 'inv.tradeLine', { n: decimalText(Math.abs(x.units), lang), price: money(x.price, hcur) })}
              {pos.gains[x.id] != null && <> · <span className={pos.gains[x.id] < 0 ? 'bad-text' : 'good-text'}>{t(pos.gains[x.id] < 0 ? 'inv.saleLoss' : 'inv.saleGain', { amount: money(Math.abs(pos.gains[x.id]), hcur) })}</span></>}</small></span>
          <span className={`row-value${x.units < 0 ? ' good-text' : ''}`}>{x.units >= 0 ? '−' : '+'}<Money value={Math.abs(x.units) * x.price} currency={hcur} /></span>
          <button className="icon-btn trade-del" data-testid="trade-delete" aria-label={t('action.delete')} disabled={!ledgerWritesAllowed} onClick={() => { if (!ledgerWritesAllowed) return; tap(); onChange(deleteTrade(h, x.id)) }}>×</button>
        </div></li>
      ))}
    </ul> : <p className="small muted">{t('inv.tradesEmpty')}</p>}

    <div className="trade-form">
      <Segmented role="radiogroup" label={t('inv.trades')} value={side} onChange={setSide}
        options={[{ id: 'buy', label: t('inv.buy') }, { id: 'sell', label: t('inv.sell') }]} />
      <div className="txs-rows">
        <label className="txs-row"><span>{t('inv.date')}</span><input type="date" max={today} value={tDate} onChange={e => setTDate(e.target.value)} /></label>
        <label className="txs-row"><span>{t('inv.units')}</span><input inputMode="decimal" placeholder="0" value={tUnits} onChange={e => setTUnits(e.target.value)} /></label>
        <label className="txs-row"><span>{t('inv.unitPrice')}</span>
          <span className="txs-unit"><input inputMode="decimal" placeholder="0" value={tPrice} onChange={e => setTPrice(e.target.value)} /><i>{sym}</i></span></label>
      </div>
      {side === 'sell' && units != null && units > owned && <p className="bad-text small">{t('inv.sellTooMany', { n: decimalText(owned, lang) })}</p>}
      <button className="btn wide" data-testid="trade-submit" disabled={!canAdd || !ledgerWritesAllowed} onClick={add}>{side === 'buy' ? t('inv.addBuy') : t('inv.addSell')}</button>
    </div>

    <details className="holding-more">
      <summary className="row"><span className="row-main"><span>{t('inv.details')}</span></span></summary>
      <div className="inv-grid">
        <label className="field wide"><span>{t('inv.name')}</span>
          <input defaultValue={h.name} onChange={e => set({ name: e.target.value })} /></label>
        <label className="field"><span>{t('inv.type')}</span>
          <select value={h.type ?? 'etf'} onChange={e => set({ type: e.target.value })}>
            {TYPES.map(ty => <option key={ty} value={ty}>{t(`inv.t.${ty}`)}</option>)}
          </select></label>
        <label className="field"><span>{t('inv.ticker')}</span>
          <input defaultValue={h.ticker ?? ''} placeholder={h.type === 'crypto' ? 'BTC' : undefined} onChange={e => set({ ticker: e.target.value })} /></label>
        <label className="field"><span>{t('inv.currency')}</span>
          <select value={hcur} onChange={e => set({ currency: e.target.value === cur ? null : e.target.value })}>
            {[...new Set([cur, ...CURRENCIES])].map(c => <option key={c}>{c}</option>)}
          </select></label>
        {/* senza acquisti segnati, quote e prezzo medio si scrivono a mano */}
        {!h.trades?.length && h.tradeLedgerVersion !== 1 && <>
          <label className="field"><span>{t('inv.units')}</span>
            <input inputMode="decimal" defaultValue={decimalText(h.units, lang)} onChange={e => set({ units: parseDecimal(e.target.value) })} /></label>
          <label className="field"><span>{t('inv.avgPrice')}</span>
            <input inputMode="decimal" defaultValue={decimalText(h.avgPrice, lang)} onChange={e => set({ avgPrice: parseDecimal(e.target.value) })} /></label>
        </>}
      </div>
      {v.rate == null && h.currency && <p className="bad-text small">{t('inv.missingRate', { cur: h.currency })}</p>}
      <button className="link-btn danger-link" onClick={onDelete}>{t('action.delete')}</button>
    </details>
  </div>
}

/** L'andamento del prezzo, in inchiostro; il tratto è rosso solo se oggi vale meno del primo punto. */
export function PriceChart({ points, small }: { points: PricePoint[]; small?: boolean }) {
  if (points.length < 2) return null
  const W = small ? 64 : 320, H = small ? 24 : 96
  const min = Math.min(...points.map(p => p.price)), max = Math.max(...points.map(p => p.price))
  const span = max - min || 1
  const t0 = Date.parse(points[0].date), t1 = Date.parse(points[points.length - 1].date) || t0 + 1
  const xy = points.map(p => `${((Date.parse(p.date) - t0) / (t1 - t0 || 1)) * W},${H - 2 - ((p.price - min) / span) * (H - 4)}`).join(' ')
  const down = points[points.length - 1].price < points[0].price
  return (
    <svg className={small ? 'spark' : 'price-chart'} viewBox={`0 0 ${W} ${H}`} aria-hidden="true" preserveAspectRatio="none">
      <polyline points={xy} fill="none" stroke={down ? 'var(--bad)' : 'var(--text)'} strokeWidth={small ? 1.5 : 2.5} vectorEffect="non-scaling-stroke"
                strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}

/** Un conto deposito: quanto vale oggi, e i suoi dati (importo, tasso, ogni quanto si aggiungono gli interessi, durata). */
export function DepositDetail({ deposit: d, currency, today, onChange, onDelete }: {
  deposit: Deposit; currency: string; today: string; onChange: (d: Deposit) => void; onDelete: () => void
}) {
  const { t, lang, date } = useI18n()
  const { interest, value, maturity } = depositInterest(d, today)
  const set = (patch: Partial<Deposit>) => onChange({ ...d, ...patch })
  return <div className="holding">
    <Outcome value={value} currency={currency} label={t('inv.holdingValue')}
      totals={[{ label: t('inv.amount'), value: d.amount }, { label: t('inv.interest'), value: interest },
        { label: t('inv.maturity'), value: maturity ? date(maturity, { day: 'numeric', month: 'short', year: 'numeric' }) : '—' }]} />
    <div className="txs-rows">
      <label className="txs-row"><span>{t('inv.name')}</span><input defaultValue={d.name} onChange={e => set({ name: e.target.value })} /></label>
      <label className="txs-row"><span>{t('inv.amount')}</span><AmountInput defaultValue={d.amount} onValue={n => set({ amount: n ?? 0 })} /></label>
      <label className="txs-row"><span>{t('inv.rate')}</span>
        <span className="txs-unit"><input inputMode="decimal" defaultValue={decimalText(Math.round(d.yearlyRate * 10000) / 100, lang)}
          onChange={e => set({ yearlyRate: Math.min(50, parseDecimal(e.target.value) ?? 0) / 100 })} /><i>%</i></span></label>
      <label className="txs-row"><span>{t('cap.compound')}</span>
        <select value={d.compound ?? ''} onChange={e => set({ compound: (e.target.value || null) as Compound | null })}>
          <option value="">{t('inv.compoundNone')}</option>
          {COMPOUNDS.map(c => <option key={c} value={c}>{t(`cap.compound.${c}`)}</option>)}
        </select></label>
      <label className="txs-row"><span>{t('inv.start')}</span><input type="date" defaultValue={d.start} onChange={e => set({ start: e.target.value })} /></label>
      <label className="txs-row"><span>{t('inv.term')}</span>
        <input inputMode="numeric" defaultValue={d.termMonths ?? ''} onChange={e => set({ termMonths: e.target.value ? Number(e.target.value) : null })} /></label>
    </div>
    <p className="group-foot">{t('inv.depositsHint')}</p>
    <button className="link-btn danger-link" onClick={onDelete}>{t('action.delete')}</button>
  </div>
}

/** Il piano di accumulo: quanto metti ogni mese, cosa potrebbe diventare, e quest'anno il piano contro la realtà. */
export function PacDetail({ inv, months, currency, year, onYear, onChange }: {
  inv: Investments; months: MonthResult[]; currency: string; year: number; onYear: (y: number) => void; onChange: (next: Partial<Investments>) => void
}) {
  const { t, lang, money } = useI18n()
  const p = inv.pac
  const putIn = p.monthly * 12 * p.years
  const fv = pacFutureValue(p.monthly, p.yearlyReturn, p.years)
  const proj = pacProjection(p)
  const tracker = pacTracker(months, p, inv.portfolioValues)
  const setPac = (patch: Partial<Investments['pac']>) => onChange({ pac: { ...p, ...patch } })
  return <div className="holding">
    <Outcome value={fv} currency={currency} label={t('inv.pacValue', { years: p.years })}
      totals={[{ label: t('inv.putIn'), value: putIn }, { label: t('inv.growth'), value: fv - putIn }]} />
    <PacChart rows={proj} />
    <div className="txs-rows">
      <label className="txs-row"><span>{t('inv.monthly')}</span><AmountInput defaultValue={p.monthly} onValue={n => setPac({ monthly: n ?? 0 })} /></label>
      <label className="txs-row"><span>{t('inv.expected')}</span>
        <span className="txs-unit"><input inputMode="decimal" defaultValue={decimalText(Math.round(p.yearlyReturn * 10000) / 100, lang)}
          onChange={e => setPac({ yearlyReturn: (parseDecimal(e.target.value) ?? 0) / 100 })} /><i>%</i></span></label>
      <label className="txs-row"><span>{t('inv.years')}</span>
        <input inputMode="numeric" defaultValue={p.years} onChange={e => setPac({ years: Math.min(60, Math.max(0, Number(e.target.value) || 0)) })} /></label>
    </div>
    <p className="group-foot">{t('inv.projectionNote')}</p>

    <h3 className="sec-title">{t('inv.tracker')}</h3>
    <YearNav year={year} onChange={onYear} />
    <ul className="group-list inv-months">
      {tracker.map(r => (
        <li key={r.key}><label className="row">
          <span className="row-main"><span>{t(`m.${r.month}` as 'm.1')}</span>
            <small>{t('inv.monthLine', { invested: r.invested ? money(r.invested, currency) : '—', planned: money(r.planned, currency) })}
              {r.gain != null && <> · <span className={r.gain < 0 ? 'bad-text' : ''}>{money(r.gain, currency)}</span></>}</small></span>
          <AmountInput className="cell-input" placeholder={t('inv.valueShort')} aria-label={`${t('inv.portfolio')} ${t(`m.${r.month}` as 'm.1')}`}
            defaultValue={r.value} key={r.key} onValue={v => {
              const values = { ...inv.portfolioValues }
              if (v == null) delete values[r.key]; else values[r.key] = v
              onChange({ portfolioValues: values })
            }} />
        </label></li>
      ))}
    </ul>
    <p className="group-foot">{t('inv.trackerHint')}</p>
  </div>
}

/** Proiezione del PAC: versato (chiaro) e valore atteso (inchiostro), anno per anno. */
function PacChart({ rows }: { rows: { year: number; putIn: number; value: number }[] }) {
  if (rows.length < 2) return null
  const W = 320, H = 96, max = Math.max(...rows.map(r => r.value), 1)
  const pts = (k: 'putIn' | 'value') => rows.map((r, i) => `${(i / (rows.length - 1)) * W},${H - (r[k] / max) * H}`).join(' ')
  return (
    <svg className="price-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-hidden="true" preserveAspectRatio="none">
      <polyline points={pts('putIn')} fill="none" stroke="var(--fill-2)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
      <polyline points={pts('value')} fill="none" stroke="var(--text)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

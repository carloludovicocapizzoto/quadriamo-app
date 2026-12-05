import { describe, expect, it } from 'vitest'
import { defaultSettings, deleteTrade, depositInterest, emptyInvestments, portfolioHistory, position, priceHistory, recordTrade, sortedTrades, validTrades, valueHolding, withPrice, type Holding, type Trade } from '.'

const etf = (over: Partial<Holding> = {}): Holding => ({ id: 'h', name: 'ETF', currency: null, units: null, avgPrice: null, ...over })

describe('acquisti e vendite di un titolo', () => {
  it('quote e prezzo medio vengono dagli acquisti', () => {
    const h = etf({ trades: [{ id: 'a', date: '2026-01-10', units: 10, price: 100 }, { id: 'b', date: '2026-02-10', units: 10, price: 110 }] })
    expect(position(h)).toMatchObject({ units: 20, avgPrice: 105, realized: 0 })
  })
  it('una vendita toglie quote al prezzo medio, che non cambia', () => {
    const h = etf({ trades: [{ id: 'a', date: '2026-01-10', units: 10, price: 100 }, { id: 'b', date: '2026-02-10', units: 10, price: 110 },
      { id: 'c', date: '2026-03-10', units: -5, price: 120 }] })
    const p = position(h)
    expect(p.units).toBe(15)
    expect(p.avgPrice).toBeCloseTo(105)
  })
  it('senza movimenti restano quote e prezzo scritti a mano', () => {
    expect(position(etf({ units: 3, avgPrice: 50 }))).toMatchObject({ units: 3, avgPrice: 50, realized: 0 })
  })
  it('conserva l’apertura legacy senza data: 10@100 + 1@120 = 11 quote e costo 1120', () => {
    const legacy = etf({ units: 10, avgPrice: 100 })
    const trade = { id: 'buy-1', date: '2026-03-01', units: 1, price: 120 }
    const next = recordTrade(legacy, trade), p = position(next)
    expect(next.opening).toEqual({ units: 10, cost: 1000 })
    expect(next.opening).not.toHaveProperty('date')
    expect(p).toMatchObject({ units: 11, costBasis: 1120, oversoldUnits: 0 })
    expect(p.avgPrice).toBeCloseTo(1120 / 11, 12)
    expect(recordTrade(next, trade)).toEqual(next)
    expect(() => recordTrade(next, { ...trade, price: 121 })).toThrow('duplicate trade id')
  })
  it('mantiene trades legacy come fonte unica senza sommare di nuovo lo snapshot units/avgPrice', () => {
    const old = etf({ units: 10, avgPrice: 100, trades: [{ id: 'legacy-buy', date: '2026-01-10', units: 2, price: 80 }] })
    expect(position(old)).toMatchObject({ units: 2, costBasis: 160 })
    const next = recordTrade(old, { id: 'new-buy', date: '2026-02-10', units: 1, price: 90 })
    expect(next.opening).toEqual({ units: 0, cost: 0 })
    expect(position(next)).toMatchObject({ units: 3, costBasis: 250 })
  })
  it('conserva l’ordine inserito intragiornaliero quando gli ID suggeriscono il contrario', () => {
    const empty = etf({ units: 0, avgPrice: null }), date = '2026-03-01'
    const buy = recordTrade(empty, { id: 'z-buy', date, units: 1, price: 100 })
    const sold = recordTrade(buy, { id: 'a-sell', date, units: -1, price: 110 })
    expect(sold.trades!.map(t => [t.id, t.sequence])).toEqual([['z-buy', 0], ['a-sell', 1]])
    expect(position(sold)).toMatchObject({ units: 0, oversoldUnits: 0, realized: 10 })
  })
  it('usa l’ordine array legacy come fallback e la data per ordinare una vendita retrodatata', () => {
    const old = etf({ units: 0, avgPrice: null, trades: [
      { id: 'z-buy', date: '2026-03-01', units: 1, price: 100 }, { id: 'a-sell', date: '2026-03-01', units: -1, price: 110 },
    ] })
    expect(position(old)).toMatchObject({ units: 0, oversoldUnits: 0, realized: 10 })
    const laterBuy = recordTrade(etf({ units: 0, avgPrice: null }), { id: 'buy-later', date: '2026-03-02', units: 1, price: 100 })
    const retroSale = recordTrade(laterBuy, { id: 'sale-retro', date: '2026-03-01', units: -1, price: 110 })
    expect(position(retroSale)).toMatchObject({ units: 0, oversoldUnits: 1, costBasis: null })
  })
  it('conserva l’ordine array quando le sequenze legacy sono miste e poi le normalizza', () => {
    const date = '2026-03-01', mixed = etf({ units: 0, avgPrice: null, trades: [
      { id: 'z-buy', date, units: 1, price: 100 }, { id: 'a-sell', date, units: -1, price: 110, sequence: 0 },
    ] })
    expect(sortedTrades(mixed.trades!).map(t => t.id)).toEqual(['z-buy', 'a-sell'])
    const next = recordTrade(mixed, { id: 'later-buy', date: '2026-03-02', units: 1, price: 100 })
    expect(next.trades!.filter(t => t.date === date).map(t => [t.id, t.sequence])).toEqual([['z-buy', 0], ['a-sell', 1]])
    expect(position(next)).toMatchObject({ units: 1, oversoldUnits: 0, realized: 10 })
  })
  it('valida gli ID prima del confronto e ignora l’ID non testuale nei calcoli', () => {
    const invalid = { id: 7, date: '2026-03-01', units: 1, price: 100, sequence: 0 } as unknown as Trade
    const valid = { id: 'trade-b', date: '2026-03-01', units: 1, price: 100, sequence: 0 }
    expect(sortedTrades([invalid, valid])).toHaveLength(2)
    expect(validTrades(etf({ trades: [invalid, valid] })).map(t => t.id)).toEqual(['trade-b'])
  })
  it('non inventa il costo di un’apertura legacy incompleta', () => {
    const next = recordTrade(etf({ units: 10, avgPrice: null }), { id: 'buy-1', date: '2026-03-01', units: 1, price: 120 })
    expect(next.opening).toEqual({ units: 10, cost: null })
    expect(position(next)).toMatchObject({ units: 11, avgPrice: null, costBasis: null })
  })
  it('tombstone idempotente: la cancellazione non risorge dopo JSON reload', () => {
    const legacy = recordTrade(etf({ units: 10, avgPrice: 100 }), { id: 'buy-1', date: '2026-03-01', units: 1, price: 120 })
    const deleted = deleteTrade(legacy, 'buy-1', '2026-03-02T10:00:00.000Z')
    const reloaded = JSON.parse(JSON.stringify(deleted)) as Holding
    expect(validTrades(reloaded)).toEqual([])
    expect(position(reloaded)).toMatchObject({ units: 10, costBasis: 1000 })
    expect(deleteTrade(reloaded, 'buy-1', '2026-03-02T10:00:00.000Z')).toEqual(reloaded)
  })
  it('il valore usa le quote dei movimenti e il prezzo attuale', () => {
    const h = withPrice(etf({ trades: [{ id: 'a', date: '2026-01-10', units: 10, price: 100 }] }), 120, '2026-03-01')
    const v = valueHolding(h, defaultSettings({ firstMonth: { year: 2026, month: 1 } }))
    expect(v.value).toBe(1200)
    expect(v.gain).toBe(200)
  })
  it('una vendita ha il suo guadagno, che resta nel totale', () => {
    // 20 quote a 105 di media, ne vendi 5 a 120: guadagno 75; le altre 15 valgono 130 → 375 in corso
    const h = withPrice(etf({ trades: [{ id: 'a', date: '2026-01-10', units: 10, price: 100 }, { id: 'b', date: '2026-02-10', units: 10, price: 110 },
      { id: 'c', date: '2026-03-10', units: -5, price: 120 }] }), 130, '2026-04-01')
    expect(position(h).gains).toEqual({ c: 75 })
    const v = valueHolding(h, defaultSettings({ firstMonth: { year: 2026, month: 1 } }))
    expect(v.realized).toBe(75)
    expect(v.open).toBeCloseTo(375)
    expect(v.gain).toBeCloseTo(450)
    expect(v.return).toBeCloseTo(450 / 2100)   // su tutto quello che hai comprato
  })
  it('una vendita in perdita è un guadagno negativo', () => {
    const h = etf({ trades: [{ id: 'a', date: '2026-01-10', units: 10, price: 100 }, { id: 'b', date: '2026-02-10', units: -4, price: 90 }] })
    expect(position(h).realized).toBe(-40)
  })
  it('non tronca il P&L interno ai centesimi', () => {
    const h = etf({ trades: [{ id: 'a', date: '2026-01-10', units: 1, price: 0.3333 }, { id: 'b', date: '2026-02-10', units: -0.5, price: 0.6666 }] })
    expect(position(h).gains.b).toBeCloseTo(0.16665, 12)
    expect(position(h).costBasis).toBeCloseTo(0.16665, 12)
  })
  it('converte P&L realizzato e aperto in valuta base senza arrotondare i valori interni', () => {
    const s = { ...defaultSettings({ currency: 'EUR', firstMonth: { year: 2026, month: 1 } }), fxRates: { USD: 0.91 } }
    const h = withPrice(etf({ currency: 'USD', trades: [
      { id: 'buy', date: '2026-01-10', units: 2, price: 100 },
      { id: 'sell', date: '2026-02-10', units: -1, price: 120 },
    ] }), 130, '2026-03-01')
    const v = valueHolding(h, s)
    expect(v.invested).toBeCloseTo(91, 12)
    expect(v.value).toBeCloseTo(118.3, 12)
    expect(v.realized).toBeCloseTo(18.2, 12)
    expect(v.soldCost).toBeCloseTo(91, 12)
    expect(v.open).toBeCloseTo(27.3, 12)
    expect(v.gain).toBeCloseTo(45.5, 12)
    expect(v.return).toBeCloseTo(45.5 / 182, 12)
  })
  it('non clampa una vendita eccedente e marca il valore come incompleto', () => {
    const h = etf({ opening: { units: 10, cost: 1000 }, tradeLedgerVersion: 1, trades: [
      { id: 'a', date: '2026-01-10', units: -6, price: 110 }, { id: 'b', date: '2026-01-10', units: -6, price: 111 },
    ] })
    expect(position(h)).toMatchObject({ units: -2, oversoldUnits: 2, costBasis: null })
    expect(valueHolding(h, defaultSettings({ firstMonth: { year: 2026, month: 1 } }))).toMatchObject({ value: null, invested: null, oversoldUnits: 2 })
  })
  it('un’apertura a costo ignoto chiusa da una vendita non mostra un P&L noto pari a zero', () => {
    const h = etf({ tradeLedgerVersion: 1, opening: { units: 10, cost: null },
      trades: [{ id: 'sell-all', date: '2026-03-01', units: -10, price: 110, sequence: 0 }] })
    expect(position(h)).toMatchObject({ units: 0, costBasis: null, oversoldUnits: 0 })
    expect(valueHolding(h, defaultSettings({ firstMonth: { year: 2026, month: 3 } }))).toMatchObject({ value: 0, invested: null, gain: null, return: null })
  })
  it('venduto tutto: vale 0 e resta il guadagno delle vendite, anche senza prezzo', () => {
    const h = etf({ trades: [{ id: 'a', date: '2026-01-10', units: 10, price: 100 }, { id: 'b', date: '2026-05-10', units: -10, price: 125 }] })
    const v = valueHolding(h, defaultSettings({ firstMonth: { year: 2026, month: 1 } }))
    expect(v).toMatchObject({ value: 0, invested: 0, realized: 250, gain: 250 })
    expect(v.return).toBeCloseTo(0.25)
  })
  it("l'andamento unisce i prezzi degli acquisti e gli aggiornamenti, uno al giorno", () => {
    let h = etf({ trades: [{ id: 'a', date: '2026-01-10', units: 10, price: 100 }] })
    h = withPrice(h, 104, '2026-02-01'); h = withPrice(h, 106, '2026-02-01'); h = withPrice(h, 103, '2026-03-01')
    expect(priceHistory(h)).toEqual([{ date: '2026-01-10', price: 100 }, { date: '2026-02-01', price: 106 }, { date: '2026-03-01', price: 103 }])
  })
})

describe('conto deposito', () => {
  const d = { id: 'd', name: 'Conto', amount: 10000, yearlyRate: 0.03, start: '2026-01-01', termMonths: null }
  it('senza capitalizzazione: interesse semplice', () => {
    expect(depositInterest(d, '2027-01-01').interest).toBeCloseTo(300)
  })
  it('con gli interessi aggiunti ogni mese rende un po\' di più', () => {
    const i = depositInterest({ ...d, compound: 'month' }, '2027-01-01').interest
    expect(i).toBeGreaterThan(300)
    expect(i).toBeLessThan(310)
  })
  it('ferma l’interesse alla scadenza, anche se il conto resta aperto nei dati', () => {
    const term = { ...d, termMonths: 12 }
    expect(depositInterest(term, '2026-12-31').maturity).toBe('2027-01-01')
    expect(depositInterest(term, '2027-01-01').interest).toBeCloseTo(300)
    expect(depositInterest(term, '2028-01-01')).toEqual(depositInterest(term, '2027-01-01'))
  })
  it('PAC a rendimento zero resta la somma dei versamenti', async () => {
    const { pacFutureValue } = await import('.')
    expect(pacFutureValue(120, 0, 10)).toBe(14400)
  })
})

describe('andamento del portafoglio', () => {
  const s = defaultSettings({ firstMonth: { year: 2026, month: 9 } })
  it('un punto a settimana: quote e prezzo di quel giorno, più il conto deposito', () => {
    const inv = { ...emptyInvestments(),
      holdings: [etf({ trades: [{ id: 'a', date: '2026-09-01', units: 2, price: 100 }, { id: 'b', date: '2026-09-15', units: 1, price: 110 }],
        prices: [{ date: '2026-09-08', price: 105 }] })],
      deposits: [{ id: 'd', name: 'Deposito', amount: 1000, yearlyRate: 0, start: '2026-09-10' }] }
    const h = portfolioHistory(inv, s, '2026-09-20')
    expect(h.map(p => p.date)).toEqual(['2026-09-01', '2026-09-08', '2026-09-15', '2026-09-20'])
    expect(h[0]).toEqual({ date: '2026-09-01', value: 200, invested: 200 })
    expect(h[1]).toEqual({ date: '2026-09-08', value: 210, invested: 200 })
    // il 15: tre quote al prezzo dell'acquisto (110) e il deposito
    expect(h[2]).toEqual({ date: '2026-09-15', value: 1330, invested: 1310 })
    expect(h[3].value).toBe(1330)
  })
  it("senza acquisti né depositi non c'è andamento", () => {
    expect(portfolioHistory(emptyInvestments(), s, '2026-09-20')).toEqual([])
  })
})

describe('riepilogo con le vendite', () => {
  it('il guadagno del portafoglio comprende quello delle vendite', async () => {
    const { portfolioSummary } = await import('.')
    const s = defaultSettings({ firstMonth: { year: 2026, month: 1 } })
    const sold = etf({ id: 's', trades: [{ id: 'a', date: '2026-01-10', units: 10, price: 100 }, { id: 'b', date: '2026-05-10', units: -10, price: 125 }] })
    const held = withPrice(etf({ id: 'k', trades: [{ id: 'c', date: '2026-01-10', units: 5, price: 200 }] }), 220, '2026-06-01')
    const o = portfolioSummary({ ...emptyInvestments(), holdings: [sold, held] }, s, '2026-06-01')
    expect(o).toMatchObject({ value: 1100, invested: 1000, realized: 250, gain: 350 })
    expect(o.return).toBeCloseTo(350 / 2000)
  })
})

// i titoli non passano dalla validazione dei backup: dati vecchi o scritti a mano non devono rompere i conti né bloccare
describe('dati dei titoli non validi', () => {
  const s = defaultSettings({ firstMonth: { year: 2026, month: 1 } })
  it('compravendite con data o numeri non validi: ignorate nei conti, restano nei dati', () => {
    const h = etf({ trades: [
      { id: 'a', date: '2026-01-10', units: 10, price: 100 },
      { id: 'b', date: '2026-13-01', units: 10, price: 100 },          // mese che non esiste
      { id: 'c', date: '2026-02-10', units: Number.NaN, price: 100 },
      { id: 'd', date: '2026-02-11', units: 5, price: -3 },
      { id: 'e', date: '2026-02-12', units: 0, price: 90 },
    ] })
    expect(position(h)).toMatchObject({ units: 10, avgPrice: 100, realized: 0 })
    expect(priceHistory(h)).toEqual([{ date: '2026-01-10', price: 100 }])
    expect(h.trades).toHaveLength(5)
  })
  it('quote e prezzo medio scritti a mano non numerici: «nessun valore», non NaN', () => {
    const v = valueHolding(etf({ units: Number.NaN, avgPrice: 100, manualPrice: 110 }), s)
    expect(v.invested).toBeNull()
    expect(Number.isNaN(v.value as number)).toBe(false)
  })
  it('un prezzo non valido toglie il prezzo a mano, senza salvare un punto rotto', () => {
    const h = withPrice(etf({ manualPrice: 100, prices: [{ date: '2026-01-10', price: 100 }] }), Number.NaN, '2026-01-11')
    expect(h.manualPrice).toBeNull()
    expect(h.prices).toEqual([{ date: '2026-01-10', price: 100 }])
    expect(() => withPrice(etf(), 10, '11/01/2026')).toThrow('invalid price date')
  })
  it('una data di acquisto rotta non blocca il grafico; una data antichissima allarga il passo', () => {
    const broken = { ...emptyInvestments(), holdings: [etf({ trades: [{ id: 'x', date: 'ieri', units: 1, price: 10 }] })] }
    expect(portfolioHistory(broken, s, '2026-06-01')).toEqual([])
    const old = { ...emptyInvestments(), holdings: [etf({ trades: [{ id: 'y', date: '1900-01-01', units: 1, price: 10 }] })] }
    const pts = portfolioHistory(old, s, '2026-06-01')
    expect(pts.length).toBeLessThanOrEqual(262)
    expect(pts.at(-1)).toMatchObject({ date: '2026-06-01', value: 10, invested: 10 })
  })
})

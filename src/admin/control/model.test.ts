import { describe, expect, it } from 'vitest'
import { attempt, cleanHealth, grantPortfolio, markStep, nextStep, portfolioOpen, revokePortfolio, PORTFOLIO_GATE, type ControlState } from './model'
import { sampleControl } from './sample'

const NOW = '2026-12-05T10:00:00.000Z'
const gateDone = (): ControlState => PORTFOLIO_GATE.reduce((s, id) => markStep(s, id, 'Carlo', 'fatto e controllato', NOW), sampleControl())

describe('Control Center: passi del rilascio', () => {
  it('si segnano solo in ordine, con chi e perché nel registro', () => {
    const s = sampleControl()
    expect(nextStep(s)?.id).toBe('backup')
    expect(() => markStep(s, 'restore', 'Carlo', 'ripristino ok', NOW)).toThrow('passi precedenti')
    const a = markStep(s, 'backup', ' Carlo ', ' impronta salvata ', NOW)
    expect(a.steps[0]).toMatchObject({ done_at: NOW, done_by: 'Carlo', note: 'impronta salvata' })
    expect(a.audit[0]).toMatchObject({ who: 'Carlo', action: 'step', reason: 'impronta salvata' })
    expect(() => markStep(a, 'backup', 'Carlo', 'di nuovo', NOW)).toThrow('già fatto')
    expect(s.steps[0].done_at).toBeNull()   // lo stato di partenza non viene toccato
  })
  it('rifiuta motivo vuoto, autore vuoto, data rotta e passo sconosciuto', () => {
    const s = sampleControl()
    expect(() => markStep(s, 'backup', 'Carlo', ' ok ', NOW)).toThrow('motivo')
    expect(() => markStep(s, 'backup', '  ', 'tutto a posto', NOW)).toThrow('chi fa')
    expect(() => markStep(s, 'backup', 'Carlo', 'tutto a posto', 'ieri')).toThrow('Data')
    expect(() => markStep(s, 'nessuno', 'Carlo', 'tutto a posto', NOW)).toThrow('sconosciuto')
  })
})

describe('Control Center: portafoglio', () => {
  it('resta chiuso finché il cancello del rilascio non è passato', () => {
    const s = sampleControl()
    expect(portfolioOpen(s)).toBe(false)
    expect(() => grantPortfolio(s, 'tester.a@esempio.it', 'Carlo', 'account di prova', NOW)).toThrow('si apre solo dopo')
    expect(portfolioOpen(gateDone())).toBe(true)
  })
  it('abilita solo tester invitati, una volta sola, e la revoca va nel registro', () => {
    const s = gateDone()
    expect(() => grantPortfolio(s, 'estraneo@esempio.it', 'Carlo', 'account di prova', NOW)).toThrow('già invitati')
    expect(() => grantPortfolio(s, 'non-email', 'Carlo', 'account di prova', NOW)).toThrow('Email')
    const g = grantPortfolio(s, ' Tester.A@esempio.it ', 'Carlo', 'account di prova', NOW)
    expect(g.portfolio).toEqual(['tester.a@esempio.it'])
    expect(() => grantPortfolio(g, 'tester.a@esempio.it', 'Carlo', 'ancora una volta', NOW)).toThrow('già abilitato')
    const r = revokePortfolio(g, 'tester.a@esempio.it', 'Federico', 'fine della prova', NOW)
    expect(r.portfolio).toEqual([])
    expect(r.audit.slice(0, 2).map(a => a.action)).toEqual(['revoke', 'grant'])
    expect(() => revokePortfolio(r, 'tester.a@esempio.it', 'Federico', 'fine della prova', NOW)).toThrow('non è abilitato')
  })
})

describe('Control Center: salute', () => {
  it('conteggi rotti valgono zero, mai NaN o negativi', () => {
    const h = cleanHealth({ day: '2026-12-05', rejected: Number.NaN, upgrade_required: -3, near_limit: 2.7, reasons: { a: 2, b: Infinity, c: 0 } })
    expect(h).toEqual({ day: '2026-12-05', rejected: 0, upgrade_required: 0, near_limit: 2, reasons: { a: 2 } })
  })
})

describe('Control Center: azioni dalla pagina', () => {
  it('un’azione non valida lascia lo stato intatto e restituisce l’avviso', () => {
    const s = sampleControl()
    const bad = attempt(s, (c, now) => markStep(c, 'backup', 'Carlo', 'ok', now), NOW)
    expect(bad.state).toBe(s); expect(bad.error).toContain('motivo')
    const good = attempt(s, (c, now) => markStep(c, 'backup', 'Carlo', 'impronta salvata', now), NOW)
    expect(good.error).toBe(''); expect(good.state.steps[0].done_at).toBe(NOW)
  })
})

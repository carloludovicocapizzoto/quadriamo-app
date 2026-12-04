// Profilo → Capitale: il saldo di partenza, diviso in destinazioni con una regola d'uso ciascuna.
// Si modifica su una bozza; "Salva il saldo" lo registra con la sua data e aggiunge un punto alla storia.
import { useMemo, useState } from 'react'
import { BIG_PURCHASES, CAPITAL_KINDS, CAPITAL_POLICIES, COMPOUNDS, capitalSummary, defaultPolicy, todayIso, updateCapital,
  type Capital, type CapitalKind, type CapitalPart, type CapitalPolicy, type Compound } from '../../engine'
import { parseAmount } from '../kit/amount'
import { useI18n } from '../../i18n/core'
import type { Dict } from '../../i18n/en'
import { useStore } from '../../store/context'
import { newId } from '../../store/state'
import { AmountInput } from '../kit/AmountInput'
import { AddRow } from '../kit/List'
import { tap } from '../kit/motion'
import { Money } from '../kit/Money'
import { Outcome } from '../Outcome'
import { Sheet } from '../kit/Sheet'
import { Icon } from '../Icon'

const k = (s: string) => s as keyof Dict

export function CapitalPage() {
  const { t, money, date, lang } = useI18n()
  const { state, dispatch } = useStore()
  const settings = state.data!.settings
  const cur = settings.currency
  const saved = settings.capital ?? null
  const goals = (state.data!.goals ?? []).filter(g => !g.removed)
  const [parts, setParts] = useState<CapitalPart[]>(() => saved?.parts ?? [])
  const [day, setDay] = useState(() => todayIso())
  const [open, setOpen] = useState<string | null>(null)
  const draft: Capital = { date: saved?.date ?? day, parts, history: saved?.history ?? [] }
  const sum = capitalSummary(draft)
  const openPart = parts.find(p => p.id === open) ?? null
  const changed = JSON.stringify(parts) !== JSON.stringify(saved?.parts ?? [])
  const pct = (n: number | null) => n == null ? '—' : new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 0 }).format(n)

  const edit = (id: string, patch: Partial<CapitalPart>) => setParts(ps => ps.map(p => p.id === id ? { ...p, ...patch } : p))
  const add = () => { tap(); const id = newId(); setParts(ps => [...ps, { id, name: '', kind: 'liquid', amount: 0, policy: 'always' }]); setOpen(id) }
  const save = () => {
    tap()
    const clean = parts.filter(p => p.amount > 0 || p.name.trim()).map(p => ({ ...p, name: p.name.trim() || t(k(`cap.kind.${p.kind}`)) }))
    dispatch({ type: 'setSettings', settings: { ...settings, capital: updateCapital(saved ?? { date: day, parts: [], history: [] }, clean, day) } })
    setParts(clean)
  }

  // vuoto: la stessa forma di Obiettivi e Abbonamenti, una frase e la riga per cominciare
  if (!saved && !parts.length) return <section className="group">
    <p className="muted small group-intro">{t('cap.emptyText')}</p>
    <ul className="group-list"><AddRow label={t('cap.start')} onClick={add} /></ul>
  </section>

  return <>
    <Outcome value={sum.total} currency={cur} label={t('cap.totalLabel', { date: date(saved?.date ?? day, { day: 'numeric', month: 'long', year: 'numeric' }) })}
      totals={[{ label: t('cap.protected'), value: sum.protected }, { label: t('cap.usable'), value: sum.usable }, { label: t('cap.preserved'), value: pct(sum.preserved) }]}>
      {(saved?.history.length ?? 0) > 1 && <Trend history={saved!.history} />}
    </Outcome>

    <h2 className="group-title cap-title">{t('cap.parts')}</h2>
    <ul className="group-list cap-parts">
      {parts.map(p => (
        <li key={p.id}><button className="row" onClick={() => { tap(); setOpen(p.id) }}>
          <span className="row-main"><span>{p.name || t(k(`cap.kind.${p.kind}`))}</span><small>{t(k(`cap.policy.${p.policy}`))}{p.rate ? ` · ${t('cap.rateLine', { rate: String(p.rate).replace('.', ','), every: t(k(`cap.compound.${p.compound ?? 'month'}`)) })}` : ''}</small></span>
          <span className="row-value"><Money value={p.amount} currency={cur} /></span><Icon name="chevron" size={18} className="row-chev" />
        </button></li>
      ))}
    </ul>
    <Sheet open={!!openPart} onClose={() => setOpen(null)} title={openPart ? (openPart.name || t(k(`cap.kind.${openPart.kind}`))) : ''}>
      {openPart && (p => <>
        <div className="txs-rows">
          <label className="txs-row"><span>{t('cap.name')}</span><input value={p.name} maxLength={40} placeholder={t(k(`cap.kind.${p.kind}`))} onChange={e => edit(p.id, { name: e.target.value })} /></label>
          <label className="txs-row"><span>{t('cap.amount')}</span><AmountInput defaultValue={p.amount || null} onValue={n => edit(p.id, { amount: n ?? 0 })} /></label>
          <label className="txs-row"><span>{t('cap.kind')}</span>
            <select value={p.kind} onChange={e => { const kind = e.target.value as CapitalKind; edit(p.id, { kind, policy: defaultPolicy(kind) }) }}>
              {CAPITAL_KINDS.map(x => <option key={x} value={x}>{t(k(`cap.kind.${x}`))}</option>)}</select></label>
          <label className="txs-row"><span>{t('cap.policy')}</span>
            <select value={p.policy} onChange={e => edit(p.id, { policy: e.target.value as CapitalPolicy })}>
              {CAPITAL_POLICIES.map(x => <option key={x} value={x}>{t(k(`cap.policy.${x}`))}</option>)}</select></label>
          {/* un conto che rende (conto deposito, conto remunerato): il tasso e ogni quanto si aggiungono gli interessi */}
          <label className="txs-row"><span>{t('cap.rate')}</span>
            <span className="txs-unit"><input inputMode="decimal" placeholder="0" defaultValue={p.rate ? String(p.rate).replace('.', ',') : ''}
              onChange={e => { const r = parseAmount(e.target.value); edit(p.id, { rate: r && r > 0 ? Math.min(r, 50) : null, compound: p.compound ?? 'month' }) }} /><i>%</i></span></label>
          {!!p.rate && <label className="txs-row"><span>{t('cap.compound')}</span>
            <select value={p.compound ?? 'month'} onChange={e => edit(p.id, { compound: e.target.value as Compound })}>
              {COMPOUNDS.map(x => <option key={x} value={x}>{t(k(`cap.compound.${x}`))}</option>)}</select></label>}
          {p.kind === 'goal' && goals.length > 0 && <label className="txs-row"><span>{t('cap.goal')}</span>
            <select value={p.goalId ?? ''} onChange={e => edit(p.id, { goalId: e.target.value || null })}>
              <option value="">—</option>{goals.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>}
        </div>
        {p.policy === 'big' && <div className="chips cap-big">{BIG_PURCHASES.map(b => {
          const on = (p.bigPurchases ?? []).includes(b)
          return <button key={b} className={on ? 'on' : ''} aria-pressed={on} onClick={() => { tap(); edit(p.id, { bigPurchases: on ? p.bigPurchases!.filter(x => x !== b) : [...(p.bigPurchases ?? []), b] }) }}>{t(k(`cap.big.${b}`))}</button>
        })}</div>}
        {p.policy === 'custom' && <label className="txs-row"><span>{t('cap.rule')}</span><input value={p.rule ?? ''} maxLength={80} placeholder={t('cap.rulePh')} onChange={e => edit(p.id, { rule: e.target.value })} /></label>}
        <button className="link-btn danger-link" onClick={() => { setOpen(null); setParts(ps => ps.filter(x => x.id !== p.id)) }}>{t('action.delete')}</button>
      </>)(openPart)}
    </Sheet>
    <button className="link-btn inv-add" onClick={add}>+ {t('cap.add')}</button>
    <p className="group-foot">{t('cap.hint')}</p>

    <div className="txs-rows">
      <label className="txs-row"><span>{t('cap.date')}</span><input type="date" value={day} max={todayIso()} onChange={e => setDay(e.target.value || todayIso())} /></label>
    </div>
    {(changed || !saved || day !== saved.date) && <>
      <button className="btn primary big-btn wide top-gap" onClick={save}>{t('cap.save')}</button>
      <p className="group-foot">{t('cap.note', { total: money(sum.total, cur) })}</p>
    </>}
  </>
}

/** L'andamento del capitale: una linea sottile tra il primo e l'ultimo aggiornamento. */
function Trend({ history }: { history: Capital['history'] }) {
  const pts = useMemo(() => {
    const max = Math.max(...history.map(h => h.total)), min = Math.min(...history.map(h => h.total))
    const span = Math.max(1, max - min)
    return history.map((h, i) => `${(i / Math.max(1, history.length - 1)) * 100},${36 - ((h.total - min) / span) * 32}`).join(' ')
  }, [history])
  return <svg className="cap-trend" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><polyline points={pts} /></svg>
}

import { useState } from 'react'
import { todayIso } from '../engine'
import { legacyOpeningIncome } from '../engine/planContract'
import { initializePlan, openingLooksInconsistent } from '../engine/planOnboarding'
import { useStore } from '../store/context'
import { useI18n } from '../i18n/core'
import { AmountInput } from './kit/AmountInput'

export function PlanOpeningStep({ dirty, onDirty }: { dirty: boolean; onDirty: (dirty: boolean) => void }) {
  const { state, dispatch } = useStore()
  const data = state.data!
  const s = data.settings
  const { t, money } = useI18n()
  const initialized = s.planVersion === 1
  const [expected, setExpected] = useState(s.expectedIncome ?? null)
  const [balance, setBalance] = useState(() => initialized ? s.buckets.reduce((sum, b) => sum + (b.startingBalance ?? 0), 0) : null)
  const [payday, setPayday] = useState(String(s.monthStartDay))
  const [received, setReceived] = useState(() => !initialized || (s.openingIncomeReceived ?? legacyOpeningIncome(s)) > 0)
  const [error, setError] = useState(false)
  const day = Number(payday)
  const dayValid = Number.isInteger(day) && day >= 1 && day <= 28
  const saved = initialized && !dirty

  // Un archivio ripristinato va gestito dal profilo, senza riscrivere il saldo di apertura.
  if (data.transactions.length) return <p>{t('plan.existing')}</p>

  function markDirty() {
    onDirty(true)
    setError(false)
  }

  function save() {
    if (expected == null || expected < 0 || balance == null || balance < 0 || !dayValid) {
      setError(true)
      return
    }
    const settings = initializePlan(s, { today: todayIso(), expected, balance, payday: day, received })
    dispatch({ type: 'setSettings', settings })
    setError(false)
    onDirty(false)
  }

  return (
    <div className="plan-opening" data-testid="plan-opening">
      <p className="muted">{t('plan.warning')}</p>
      <label className="field"><span>{t('plan.expected')} ({s.currency})</span>
        <AmountInput defaultValue={expected} onValue={n => { markDirty(); setExpected(n) }} aria-invalid={expected == null ? error : expected < 0} />
      </label>
      <label className="field"><span>{t('plan.payday')} (1–28)</span>
        <input type="number" inputMode="numeric" min={1} max={28} value={payday} aria-invalid={!dayValid}
               onChange={e => { markDirty(); setPayday(e.target.value) }} />
      </label>
      <label className="field"><span>{t('plan.opening')} ({s.currency})</span>
        <AmountInput defaultValue={balance} onValue={n => { markDirty(); setBalance(n) }} aria-invalid={balance == null ? error : balance < 0} />
        <small className="muted">{t('plan.snapshot')}</small>
      </label>
      <label className="check"><input type="checkbox" checked={received} onChange={e => { markDirty(); setReceived(e.target.checked) }} />{t('plan.already')}</label>
      {expected != null && balance != null && openingLooksInconsistent({ expected, balance, received }) &&
        <p role="status" className="warn-text small" data-testid="plan-check">{t('plan.checkReceived', { balance: money(balance, s.currency), expected: money(expected, s.currency) })}</p>}
      <button type="button" className="btn primary" disabled={saved} onClick={save}>{t('plan.apply')}</button>
      {error && <p role="alert" className="bad-text">{t('plan.invalid')}</p>}
      {saved && <p role="status" className="good-text">{t('settings.saved')}</p>}
    </div>
  )
}

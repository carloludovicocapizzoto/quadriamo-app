import { classify, type ClassifiedTx, type MonthResult, type Settings, type Transaction } from '../engine'
import { personal } from '../storage'
import { useI18n } from '../i18n/core'
import { Checks } from './Checks'
import { InboxView } from './InboxView'
import { useState } from 'react'
import { TxRow } from './TxRow'
import { TxTiles } from './TxTiles'
import { useStore } from '../store/context'
import { tap } from './kit/motion'

export function TransactionsView({ r, settings, undated, onOpen, today }: {
  r: MonthResult; settings: Settings; undated: Transaction[]; onOpen: (tx: ClassifiedTx) => void; today: string
}) {
  const { t } = useI18n()
  // riquadri per voce (di partenza) o l'elenco di sempre; la scelta resta sul dispositivo
  // la scelta resta su questo dispositivo, per questo account (come le altre preferenze personali); senza memoria: i riquadri
  const [view, setView] = useState<'tiles' | 'list'>(() => personal.get('quadriamo.txView') === 'list' ? 'list' : 'tiles')
  const pick = (v: 'tiles' | 'list') => { setView(v); personal.set('quadriamo.txView', v) }
  const rows = [...r.transactions].reverse()     // i più recenti in alto
  // da confermare: in cima; altrimenti la riga per importare l'estratto conto va in fondo, fuori dai piedi
  const pending = (useStore().state.data?.inbox?.length ?? 0) > 0
  return (
    <>
      {pending && <InboxView settings={settings} />}
      {undated.length > 0 && (
        <section className="card card-bad">
          <h3 className="h-plain">{t('tx.undated')}</h3>
          <ul className="tx-list">{undated.map(tx =>
            <TxRow key={tx.id} tx={classify(tx, settings)} settings={settings} onOpen={onOpen} />)}</ul>
        </section>
      )}
      <div className="text-tabs tiles-switch" role="radiogroup" aria-label={t('tiles.view')}>
        {(['tiles', 'list'] as const).map(v => <button key={v} type="button" role="radio" aria-checked={view === v} className={view === v ? 'on' : ''}
          onClick={() => { if (view !== v) { tap(); pick(v) } }}>{t(v === 'tiles' ? 'tiles.tiles' : 'tiles.list')}</button>)}
      </div>
      {view === 'tiles' ? <TxTiles txs={r.transactions} settings={settings} today={today} onOpen={onOpen} /> : <section className="card">
        <div className="card-head"><span /><Checks checks={r.checks} /></div>
        {rows.length
          ? <ul className="tx-list">{rows.map(tx => <TxRow key={tx.id} tx={tx} settings={settings} onOpen={onOpen} />)}</ul>
          : <p className="muted">{t('tx.empty')}</p>}
      </section>}
      {!pending && <InboxView settings={settings} />}
    </>
  )
}

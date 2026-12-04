// Movimenti a riquadri: un quadrato per ogni voce (la categoria) con il totale e quante volte compare,
// i più pesanti per primi; sopra si sceglie il giorno. Toccando un quadrato si vedono i suoi movimenti.
import { useMemo, useState } from 'react'
import { FIRST, daysBetween, type ClassifiedTx, type Settings } from '../engine'
import { useI18n } from '../i18n/core'
import { tap } from './kit/motion'
import { Money } from './kit/Money'
import { Sheet } from './kit/Sheet'
import { BUCKET_COLORS, categoryName } from './names'
import { TxRow } from './TxRow'

interface Tile { key: string; name: string; color: string; total: number; items: ClassifiedTx[]; income: boolean }

export function TxTiles({ txs, settings, today, onOpen }: { txs: ClassifiedTx[]; settings: Settings; today: string; onOpen: (tx: ClassifiedTx) => void }) {
  const { t, date } = useI18n()
  const [day, setDay] = useState<string | null>(null)
  const [open, setOpen] = useState<Tile | null>(null)
  // solo i movimenti già avvenuti: quelli in arrivo stanno nel calendario
  const real = useMemo(() => txs.filter(x => !x.upcoming && x.date && x.amountIn != null), [txs])
  const days = useMemo(() => [...new Set(real.map(x => x.date!))].sort().reverse(), [real])
  const shown = day ? real.filter(x => x.date === day) : real

  const tiles = useMemo(() => {
    const by = new Map<string, Tile>()
    for (const x of shown) {
      const cat = settings.categories.find(c => c.id === x.category)
      const key = `${x.type}:${x.category ?? '-'}`
      const income = x.type === 'income'
      const color = income ? 'var(--good)' : x.bucket === FIRST ? 'var(--text)'
        : BUCKET_COLORS[settings.buckets.findIndex(b => b.id === (cat?.defaultBucket ?? x.bucket))] ?? 'var(--fill-2)'
      const tile = by.get(key) ?? { key, name: x.category ? categoryName(cat, t) : t('check.missingCategory'), color, total: 0, items: [], income }
      tile.total += x.amountIn ?? 0
      tile.items.push(x)
      by.set(key, tile)
    }
    // prima le spese (dalla più pesante), poi risparmi ed entrate
    const rank = (x: Tile) => (x.income ? 2 : x.items[0].type === 'saving' ? 1 : 0)
    return [...by.values()].sort((a, b) => rank(a) - rank(b) || b.total - a.total)
  }, [shown, settings, t])

  const dayName = (d: string) => d === today ? t('day.today') : daysBetween(d, today) === 1 ? t('day.yesterday') : date(d, { weekday: 'short', day: 'numeric' })
  return <>
    {days.length > 1 && (
      <div className="text-tabs tiles-days" role="radiogroup" aria-label={t('tiles.day')}>
        <button role="radio" aria-checked={!day} className={!day ? 'on' : ''} onClick={() => { tap(); setDay(null) }}>{t('tiles.allMonth')}</button>
        {days.map(d => <button key={d} role="radio" aria-checked={day === d} className={day === d ? 'on' : ''} onClick={() => { tap(); setDay(d) }}>{dayName(d)}</button>)}
      </div>
    )}
    {tiles.length ? (
      <ul className="tiles">
        {tiles.map(x => (
          <li key={x.key}>
            <button className="tile" style={{ ['--c' as string]: x.color }} onClick={() => { tap(); setOpen(x) }}>
              <i aria-hidden="true" />
              <span className="tile-name">{x.name}</span>
              <span className={`tile-amount${x.income ? ' good-text' : ''}`}>{x.income ? '+' : '−'}<Money value={x.total} currency={settings.currency} /></span>
              <span className="tile-count">{x.items.length === 1 ? t('tiles.one') : t('tiles.many', { n: x.items.length })}</span>
            </button>
          </li>
        ))}
      </ul>
    ) : <p className="muted">{t('tx.empty')}</p>}
    <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.name ?? ''}>
      {open && <ul className="tx-list">{[...open.items].reverse().map(x => <TxRow key={`${x.id}-${x.date}`} tx={x} settings={settings} onOpen={tx => { setOpen(null); onOpen(tx) }} />)}</ul>}
    </Sheet>
  </>
}

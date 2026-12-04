// La festa di Quadrino: compare intero in basso, fa un saltello con la moneta tra quadratini colorati e dice una frase
// (entrata arrivata, obiettivo raggiunto). Due secondi e mezzo, si chiude anche toccandolo. Con «riduci movimento» niente
// salti e niente coriandoli: resta solo la frase.
import { useEffect, useState } from 'react'
import { useI18n } from '../../i18n/core'
import { onCelebrate, type Party } from './ask'
import { QuadrinoFigure } from './QuadrinoArt'

const COLORS = ['var(--b1)', 'var(--b2)', 'var(--b3)', 'var(--b4)']
const BITS = Array.from({ length: 16 }, (_, i) => ({ c: COLORS[i % 4], x: (i * 37) % 100, d: (i % 5) * 70, r: (i * 53) % 360 }))

export function QuadrinoParty() {
  const { t } = useI18n()
  const [party, setParty] = useState<(Party & { id: number }) | null>(null)
  useEffect(() => {
    let id = 0
    const off = onCelebrate(p => {
      setParty({ ...p, id: Date.now() })
      window.clearTimeout(id); id = window.setTimeout(() => setParty(null), 2600)
    })
    return () => { off(); window.clearTimeout(id) }
  }, [])
  if (!party) return null
  return (
    <div key={party.id} className="qd-party" role="status" onClick={() => setParty(null)}>
      <div className="qd-bits" aria-hidden="true">{BITS.map((b, i) =>
        <i key={i} style={{ background: b.c, left: `${b.x}%`, animationDelay: `${b.d}ms`, rotate: `${b.r}deg` }} />)}</div>
      <QuadrinoFigure height={170} mood="party" lively={false} />
      <p className="qd-party-say">{party.kind === 'goal' ? t('qd.party.goal', { name: party.name }) : t('qd.party.income')}</p>
    </div>
  )
}

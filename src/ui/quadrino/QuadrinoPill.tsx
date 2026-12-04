// La pillola «Chiedi a Quadrino»: la testina e il nome, si capisce che è un pulsante. Accanto ad «Adesso» e in cima alle
// pagine dove una domanda aiuta (Mese, Capitale, Abbonamenti, Obiettivi…): porta alla sua pagina con quella domanda già fatta.
import { useEffect, useState } from 'react'
import type { Question } from '../../engine'
import { navigate } from '../../app/router'
import { useI18n } from '../../i18n/core'
import { tap } from '../kit/motion'
import { askLater, onReact } from './ask'
import { QuadrinoHead } from './QuadrinoArt'
import { GESTURES } from './states'

export function QuadrinoPill({ q, hop = false, worried = false, className = '' }: { q?: Question; hop?: boolean; worried?: boolean; className?: string }) {
  const { t } = useI18n()
  // annuisce quando segni una spesa (qualsiasi pillola visibile)
  const [nod, setNod] = useState(false)
  useEffect(() => {
    let id = 0
    const off = onReact(() => { setNod(true); window.clearTimeout(id); id = window.setTimeout(() => setNod(false), GESTURES.nod) })
    return () => { off(); window.clearTimeout(id) }
  }, [])
  return (
    <button type="button" className={`now-qd${hop ? ' hop' : ''}${nod ? ' nod' : ''} ${className}`}
      onClick={() => { tap(); askLater(q ?? null); navigate({ tab: 'profile', page: 'quadrino' }) }}>
      <QuadrinoHead size={26} follow worried={worried} /><span>{t('prof.quadrino')}</span>
    </button>
  )
}

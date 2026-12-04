import type { ReactNode } from 'react'
import { useI18n } from '../../i18n/core'
import type { Dict } from '../../i18n/en'
import { Icon, type IconName } from '../Icon'
import { tap } from '../kit/motion'

import type { Tab as MainTab } from '../../app/router'
import { ENV } from '../../env'
const ITEMS: { id: MainTab; icon: IconName }[] = [
  { id: 'home', icon: 'home' }, { id: 'news', icon: 'news' }, { id: 'analysis', icon: 'year' }, { id: 'profile', icon: 'user' },
]

/** Barra in basso: Home, Notizie, + (nuovo movimento), Analisi (con i Movimenti), Profilo. */
export function BottomNav({ tab, onTab, onAdd, badge, sub, subOn, onSub, glance }: {
  tab: string; onTab: (t: MainTab) => void; onAdd: () => void; badge?: Partial<Record<MainTab, number>>
  /** solo nella barra laterale (computer): le voci della scheda aperta, sotto il suo nome, e il mese in breve in fondo */
  sub?: { id: string; label: string; badge?: number }[]; subOn?: string; onSub?: (id: string) => void; glance?: ReactNode
}) {
  const { t } = useI18n()
  const btn = (it: typeof ITEMS[number]) => [
    <button key={it.id} className={tab === it.id ? 'on' : ''} aria-current={tab === it.id ? 'page' : undefined} onClick={() => { tap(); onTab(it.id) }}>
      <span className="nav-ico"><Icon name={it.icon} size={26} />{!!badge?.[it.id] && <em className="nav-badge">{badge[it.id]}</em>}</span>
      <span className="nav-label">{t(`nav.${it.id}` as keyof Dict)}</span>
    </button>,
    tab === it.id && !!sub?.length && <ul key={`${it.id}-sub`} className="nav-sub">{sub.map(x => (
      <li key={x.id}><button className={subOn === x.id ? 'on' : ''} aria-current={subOn === x.id ? 'page' : undefined} onClick={() => { tap(); onSub?.(x.id) }}>
        {x.label}{!!x.badge && <em className="nav-badge">{x.badge}</em>}</button></li>))}</ul>,
  ]
  return (
    <nav className="tabbar" aria-label="Quadriamo">
      {/* il marchio compare solo quando la barra diventa laterale (tablet orizzontale e computer) */}
      <a className="nav-brand" href={ENV.base} aria-hidden="true" tabIndex={-1}>Quadriamo<span>.</span></a>
      {ITEMS.slice(0, 2).map(btn)}
      {/* stessa struttura delle altre voci (forma + nome): così il + sta sulla loro riga, centrato su ogni dispositivo */}
      <button className="tab-add" onClick={() => { tap(); onAdd() }} aria-label={t('action.add')}>
        <span className="nav-ico"><Icon name="plus" size={20} /></span><span className="nav-label" aria-hidden="true">{t('nav.add')}</span>
      </button>
      {ITEMS.slice(2).map(btn)}
      {glance}
    </nav>
  )
}

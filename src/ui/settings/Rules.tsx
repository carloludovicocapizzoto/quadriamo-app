// Regole automatiche: una parola nella descrizione sceglie la categoria. Una riga per regola (parola → categoria);
// toccandola si apre la sua scheda con parola, categoria, attiva ed Elimina. Le prime 6, poi «Mostra tutte».
import { useState } from 'react'
import { seedRules } from '../../engine'
import { useI18n } from '../../i18n/core'
import { newId } from '../../store/state'
import { Icon } from '../Icon'
import { Sheet } from '../kit/Sheet'
import { tap } from '../kit/motion'
import { categoryName } from '../names'
import type { SettingsDraft } from './draft'

export function RulesSection({ d: { draft, edit }, titled = true }: { d: SettingsDraft; titled?: boolean }) {
  const { t } = useI18n()
  const [open, setOpen] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  const rules = draft.rules ?? seedRules()
  const catName = (id: string) => { const c = draft.categories.find(x => x.id === id); return c ? categoryName(c, t) : '—' }
  const oi = rules.findIndex(r => r.id === open)
  const set = (i: number, fn: (r: (typeof rules)[number]) => void) => edit(s => { s.rules = structuredClone(rules); fn(s.rules[i]) })
  return (
    <section className="card">
      {titled && <h3 className="h-plain">{t('rules.title')}</h3>}
      <p className="muted small">{t('rules.hint')}</p>
      <ul className="group-list rule-rows">
        {rules.slice(0, all ? undefined : 6).map(r => (
          <li key={r.id}><button className="row" onClick={() => { tap(); setOpen(r.id) }}>
            <span className="row-main"><span className={r.enabled ? undefined : 'muted'}>{r.keyword.trim() || t('rules.new')}</span></span>
            <span className="row-value muted">{catName(r.category)}{r.enabled ? '' : ` · ${t('rules.off')}`}</span>
            <Icon name="chevron" size={18} className="row-chev" />
          </button></li>
        ))}
      </ul>
      <div className="cat-actions">
        {rules.length > 6 && <button className="link-btn cat-more" onClick={() => { tap(); setAll(!all) }}>
          {all ? t('cat.showLess') : t('cat.showAll', { n: rules.length })}</button>}
        <button className="link-btn cat-add" onClick={() => { tap(); const id = newId(); edit(s => {
          s.rules = [{ id, keyword: '', category: draft.categories.find(c => c.type === 'expense')?.id ?? '', paidFrom: null, enabled: true }, ...rules]
        }); setOpen(id) }}>+ {t('rules.add')}</button>
      </div>
      <Sheet open={oi >= 0} onClose={() => setOpen(null)} title={oi >= 0 ? (rules[oi].keyword.trim() || t('rules.new')) : ''}>
        {oi >= 0 && (() => { const i = oi, r = rules[i]; return <div className="txs-fields">
          <label className="txs-row"><span>{t('rules.keyword')}</span><input value={r.keyword} aria-invalid={!r.keyword.trim()} autoFocus={!r.keyword}
            onChange={e => set(i, x => { x.keyword = e.target.value })} /></label>
          <label className="txs-row"><span>{t('tx.category')}</span><select value={r.category} onChange={e => set(i, x => { x.category = e.target.value })}>
            {draft.categories.map(c => <option key={c.id} value={c.id}>{categoryName(c, t)}</option>)}</select></label>
          <label className="txs-row"><span>{t('settings.active')}</span>
            <button type="button" role="switch" aria-checked={r.enabled} aria-label={t('settings.active')} className={`switch${r.enabled ? ' on' : ''}`}
              onClick={() => { tap(); set(i, x => { x.enabled = !x.enabled }) }}><i /></button></label>
          <button className="link-btn danger-link" onClick={() => { setOpen(null); edit(s => { s.rules = rules.filter((_, j) => j !== i) }) }}>{t('action.delete')}</button>
        </div> })()}
      </Sheet>
    </section>
  )
}

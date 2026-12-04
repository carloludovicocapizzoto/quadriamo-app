// Categorie: una riga per categoria (nome, tipo · dove finisce); toccandola si apre la sua scheda con nome, tipo, parte
// (le entrate possono dividersi a modo proprio) ed Elimina. Così l'elenco resta corto anche con venti categorie.
import { useState } from 'react'
import { CUSTOM, DEFAULT_CATEGORIES, FIRST, type CategoryType } from '../../engine'
import { useI18n } from '../../i18n/core'
import { newId } from '../../store/state'
import { Icon } from '../Icon'
import { Sheet } from '../kit/Sheet'
import { tap } from '../kit/motion'
import { SplitEditor } from '../SplitEditor'
import { BUCKET_COLORS, bucketName, categoryName } from '../names'
import type { SettingsDraft } from './draft'

const TYPES: CategoryType[] = ['expense', 'income', 'saving']
const DEFAULT_IDS = new Set(DEFAULT_CATEGORIES.map(c => c.id))

export function CategoriesSection({ d: { data, draft, edit } }: { d: SettingsDraft }) {
  const { t } = useI18n()
  const [open, setOpen] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  function deleteCategory(id: string) {
    const used = data.transactions.filter(tx => tx.category === id).length
    if (used && !confirm(t('settings.deleteCategoryUsed', { n: used }))) return
    setOpen(null)
    edit(s => {
      s.categories = s.categories.filter(c => c.id !== id)
      s.events = s.events.filter(e => e.category !== id)
    })
  }

  const where = (c: (typeof draft.categories)[number]) => {
    if (c.type === 'income') return c.defaultBucket === CUSTOM ? t('split.custom') : c.defaultBucket ? t('split.all', { part: bucketName(draft.buckets.find(b => b.id === c.defaultBucket) ?? draft.buckets[0], t) }) : t('split.rule')
    if (c.defaultBucket === FIRST) return t('bucket.first')
    const b = draft.buckets.find(x => x.id === c.defaultBucket)
    return b ? bucketName(b, t) : ''
  }
  const dot = (c: (typeof draft.categories)[number]) => {
    const i = draft.buckets.findIndex(x => x.id === c.defaultBucket)
    return c.type === 'income' ? 'var(--good)' : i >= 0 ? BUCKET_COLORS[i] : 'var(--text)'
  }
  const oi = draft.categories.findIndex(c => c.id === open)
  return (
    <section className="card">
      <h3 className="h-plain">{t('settings.categories')}</h3>
      <ul className="group-list cat-list">
        {draft.categories.slice(0, all ? undefined : 6).map(c => (
          <li key={c.id}><button className="row" onClick={() => { tap(); setOpen(c.id) }}>
            <span className="row-main"><span><i className="part-dot" style={{ background: dot(c) }} aria-hidden="true" />{categoryName(c, t) || t('settings.newCategory')}</span>
              <small>{t(`type.${c.type}`)} · {where(c)}</small></span>
            <Icon name="chevron" size={18} className="row-chev" />
          </button></li>
        ))}
      </ul>
      <div className="cat-actions">
      {draft.categories.length > 6 && <button className="link-btn cat-more" onClick={() => { tap(); setAll(!all) }}>
        {all ? t('cat.showLess') : t('cat.showAll', { n: draft.categories.length })}</button>}
      <button className="link-btn cat-add" onClick={() => { tap(); const id = newId(); edit(s => {
        s.categories.push({ id, name: t('settings.newCategory'), type: 'expense', defaultBucket: s.buckets[0].id })
      }); setAll(true); setOpen(id) }}>+ {t('settings.addCategory')}</button>
      </div>
      <Sheet open={oi >= 0} onClose={() => setOpen(null)} title={oi >= 0 ? categoryName(draft.categories[oi], t) : ''}>
        {oi >= 0 && (() => { const i = oi, c = draft.categories[i]; return <div className="txs-fields cat-sheet">
            <label className="txs-row"><span>{t('settings.name')}</span><input aria-label={t('settings.name')} value={categoryName(c, t)} aria-invalid={!c.name.trim()}
                   onChange={e => edit(s => { s.categories[i].name = e.target.value || (DEFAULT_IDS.has(c.id) ? c.id : '') })} /></label>
            <label className="txs-row"><span>{t('settings.type')}</span><select aria-label={t('settings.type')} value={c.type}
                   onChange={e => edit(s => {
                      const ty = e.target.value as CategoryType
                      s.categories[i].type = ty
                      s.categories[i].defaultBucket = ty === 'income' ? null : (s.categories[i].defaultBucket ?? s.buckets[0].id)
                    })}>
              {TYPES.map(ty => <option key={ty} value={ty}>{t(`type.${ty}`)}</option>)}
        </select></label>
            <label className="txs-row"><span>{t(c.type === 'income' ? 'settings.incomeTo' : 'settings.bucket')}</span>{c.type !== 'income'
              ? <select aria-label={t('settings.bucket')} value={c.defaultBucket ?? ''}
                        onChange={e => edit(s => { s.categories[i].defaultBucket = e.target.value })}>
                  {draft.buckets.map(b => <option key={b.id} value={b.id}>{bucketName(b, t)}</option>)}
                  {c.type === 'expense' && <option value={FIRST}>{t('bucket.first')}</option>}
        </select>
              : <select aria-label={t('settings.incomeTo')} value={c.defaultBucket ?? ''}
                   onChange={e => edit(s => {
                          s.categories[i].defaultBucket = e.target.value || null
                          // a modo mio: si parte dalla regola, così il totale è già 100%
                          if (e.target.value === CUSTOM && !s.categories[i].split) s.categories[i].split = Object.fromEntries(s.buckets.map(b => [b.id, b.share]))
                    })}>
                  <option value="">{t('split.rule')}</option>
                  {draft.buckets.map(b => <option key={b.id} value={b.id}>{t('split.all', { part: bucketName(b, t) })}</option>)}
                  <option value={CUSTOM}>{t('split.custom')}</option>
                </select>}</label>
            {c.type === 'income' && c.defaultBucket === CUSTOM &&
              <SplitEditor buckets={draft.buckets} value={c.split} onChange={v => edit(s => { s.categories[i].split = v })} />}
            <button className="link-btn danger-link" onClick={() => deleteCategory(c.id)}>{t('action.delete')}</button>
          </div> })()}
      </Sheet>
      </section>
  )
}

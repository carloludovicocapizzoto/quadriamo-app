// I dati: copia di sicurezza, esportazione CSV, ripristino e azzeramento; installazione dell'app.
import type { ChangeEvent, ReactNode } from 'react'
import { CUSTOM, FIRST, SPLIT } from '../../engine'
import { useI18n } from '../../i18n/core'
import { useStore } from '../../store/context'
import { parseBackup, toCsv, type AppData } from '../../store/state'
import { Icon } from '../Icon'
import { InstallButton } from '../InstallButton'
import { LegalLinks } from '../LegalLinks'
import { downloadFile } from '../kit/download'
import { tap } from '../kit/motion'
import { bucketName, categoryName } from '../names'
import type { SettingsDraft } from './draft'

export function DataSection({ d: { data, flash, reset }, wizard, extra }: { d: SettingsDraft; wizard: boolean; extra?: ReactNode }) {
  const { t } = useI18n()
  const { dispatch } = useStore()
  const exportBackup = () => downloadFile('quadriamo-backup', 'json', JSON.stringify(data, null, 2), 'application/json')
  const exportCsv = () => downloadFile('quadriamo-transactions', 'csv', '\ufeff' + toCsv(data, {
    category: id => categoryName(data.settings.categories.find(c => c.id === id), t),
    bucket: id => {
      const b = data.settings.buckets.find(x => x.id === id)
      return b ? bucketName(b, t) : id === SPLIT ? t('split.rule') : id === CUSTOM ? t('split.custom') : id === FIRST ? t('bucket.first') : (id ?? '')
    },
  }), 'text/csv;charset=utf-8')

  async function importBackup(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    let parsed: AppData
    try { parsed = parseBackup(await file.text()) } catch { flash(t('settings.importBad'), true); return }
    if (!confirm(t('settings.importConfirm'))) return
    dispatch({ type: 'replace', data: parsed })
    reset(parsed.settings)
    flash(t('settings.importOk'))
  }

  const importInput = <input type="file" accept="application/json,.json" hidden onChange={importBackup} />
  if (wizard) return (
    <section className="card">
      <h3 className="h-plain">{t('settings.data')}</h3>
      <p className="muted small"><Icon name="lock" size={14} />{t('settings.dataHint')}</p>
      <p className="small">{t('setup.importHint')}</p>
      <div className="stack-row"><label className="btn">{t('settings.import')}{importInput}</label></div>
      <p className="muted small top-gap">{t('settings.install')}</p>
      <InstallButton />
    </section>
  )
  // Profilo → Esporta e importa: tre righe (esporta, CSV, importa), poi le statistiche, l'installazione e in fondo,
  // da sola, la cancellazione di tutto.
  const row = (label: string, onClick: () => void) =>
    <li><button className="row" onClick={() => { tap(); onClick() }}><span className="row-main"><span>{label}</span></span><Icon name="chevron" size={18} className="row-chev" /></button></li>
  return (
    <section className="data-page">
      <ul className="group-list">
        {row(t('settings.export'), exportBackup)}
        {row(t('settings.exportCsv'), exportCsv)}
        <li><label className="row"><span className="row-main"><span>{t('settings.import')}</span></span><Icon name="chevron" size={18} className="row-chev" />{importInput}</label></li>
      </ul>
      <p className="group-foot"><Icon name="lock" size={14} className="inline-ico" />{t('settings.dataHint')}</p>
      {extra}
      <p className="muted small top-gap">{t('settings.install')}</p>
      <InstallButton />
      <ul className="group-list data-danger">
        <li><button className="row" onClick={() => { if (confirm(t('settings.resetConfirm'))) dispatch({ type: 'replace', data: null }) }}>
          <span className="row-main"><span className="bad-text">{t('settings.reset')}</span></span></button></li>
      </ul>
      <LegalLinks />
    </section>
  )
}

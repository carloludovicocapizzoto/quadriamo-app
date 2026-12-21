// Impostazioni, una sezione per file. `only` sceglie quali mostrare (pagine del Profilo, passaggi della configurazione iniziale).
import { Fragment, useEffect, type ReactNode } from 'react'
import { useI18n } from '../../i18n/core'
import { Icon } from '../Icon'
import { CategoriesSection } from './Categories'
import { DataSection } from './Data'
import { useSettingsDraft } from './draft'
import { FxRow, FxSection } from './Fx'
import { GeneralSection } from './General'
import { RuleSection } from './Rule'
import { RulesSection } from './Rules'

export type SettingsSection = 'general' | 'fx' | 'rule' | 'categories' | 'rules' | 'data'

export function SettingsView({ only, wizard = false, extra, onInvalidChange }: {
  only: SettingsSection[]; wizard?: boolean; extra?: ReactNode; onInvalidChange?: (invalid: boolean) => void
}) {
  const { t } = useI18n()
  const d = useSettingsDraft()
  const { errors, msg } = d
  useEffect(() => { onInvalidChange?.(errors.length > 0) }, [errors.length, onInvalidChange])
  const show = (x: SettingsSection) => only.includes(x)
  return (
    <div className="settings">
      <Fragment key={d.version}>
        {show('general') && <GeneralSection d={d} wizard={wizard} />}
        {show('fx') && (wizard ? <FxSection d={d} /> : <FxRow d={d} />)}
        {show('rule') && <RuleSection d={d} />}
        {show('categories') && <CategoriesSection d={d} />}
        {show('rules') && <RulesSection d={d} titled={only.length > 1} />}
        {show('data') && <DataSection d={d} wizard={wizard} extra={extra} />}
      </Fragment>

      {(errors.length > 0 || msg) && (
        <div className={`save-bar${wizard ? ' inline' : ''}`} role="status">
          <span className={errors.length || msg?.bad ? 'bad-text small' : 'good-text small'}>
            <Icon name={errors.length || msg?.bad ? 'alert' : 'check'} size={15} className="inline-ico" />
            {errors.length ? t('settings.errors') : msg?.text}</span>
        </div>
      )}
    </div>
  )
}

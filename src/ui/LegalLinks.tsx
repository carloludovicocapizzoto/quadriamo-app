import { PAGES } from '../config'
import { useI18n } from '../i18n/core'

export function LegalLinks({ notice = false }: { notice?: boolean }) {
  const { t, lang } = useI18n()
  return (
    <p className="muted small legal">
      {notice && <>{t('legal.notice')} </>}
      <a href={`${PAGES.terms}?lang=${lang}`} target="_blank" rel="noopener">{t('legal.terms')}</a>
      {' · '}
      <a href={`${PAGES.privacy}?lang=${lang}`} target="_blank" rel="noopener">{t('legal.privacy')}</a>
      {' · '}
      <a href={`${PAGES.cookies}?lang=${lang}`} target="_blank" rel="noopener">Cookie</a>
    </p>
  )
}

/** Accanto a ogni modulo che manda dati: dove si legge come vengono usati. */
export function PrivacyNote() {
  const { t, lang } = useI18n()
  return <p className="muted small legal">{t('legal.formNote')}{' '}
    <a href={`${PAGES.privacy}?lang=${lang}`} target="_blank" rel="noopener">{t('legal.privacy')}</a></p>
}

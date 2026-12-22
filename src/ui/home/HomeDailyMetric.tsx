import { useI18n } from '../../i18n/core'
import { Money } from '../kit/Money'

/** Numero giornaliero effettivo dell'engine, separato dal residuo lordo della parte e dal netto mensile. */
export function HomeDailyMetric({ value, currency }: { value: number; currency: string }) {
  const { t } = useI18n()
  return <p className="home-daily" data-testid="home-daily"><span>{t('home.dailyAvailable')}</span><Money value={value} currency={currency} /></p>
}

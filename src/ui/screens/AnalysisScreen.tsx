import { nextMonth, prevMonth, type ClassifiedTx, type MonthResult, type YearMonth } from '../../engine'
import { Swipe } from '../kit/Swipe'
import { useI18n } from '../../i18n/core'
import type { AppData } from '../../store/state'
import { MonthNav } from '../MonthNav'
import { MonthView } from '../MonthView'
import { InvestmentsView } from '../InvestmentsView'
import { ProGate } from '../Pro'
import { YearNav, YearView } from '../YearView'
import { TransactionsScreen } from './TransactionsScreen'
import { CalendarView } from '../calendar/CalendarView'

import { ANALYSIS_LABEL, type AnalysisView } from '../../app/router'
import { Icon } from '../Icon'
import { tap, turnPage } from '../kit/motion'
import { AnalysisOverview, AnalysisPicker } from './AnalysisOverview'
import { QuadrinoPill } from '../quadrino/QuadrinoPill'
import type { Question } from '../../engine'

/**
 * Analisi: si apre sulla pagina generale (come va il mese, le quattro parti e il menu delle analisi); ogni analisi
 * (mese, anno, calendario, investimenti, movimenti) ha la sua pagina, con «‹ Analisi» per tornare e il menu per passare a un'altra.
 */

// la domanda per Quadrino adatta a ogni analisi (negli investimenti niente: mai consigli d'investimento)
const ASK: Partial<Record<AnalysisView, Question>> = { month: 'endMonth', year: 'topSpend', calendar: 'subs', transactions: 'import' }
export function AnalysisScreen({ view, onView, data, result, current, homeResult, today, year, onYear, onMonth, onOpen }: {
  view: AnalysisView; onView: (v: AnalysisView) => void; data: AppData; result: MonthResult; current: YearMonth; homeResult: MonthResult
  today: string; year: number; onYear: (y: number) => void; onMonth: (ym: YearMonth) => void; onOpen: (tx: ClassifiedTx) => void
}) {
  const { t } = useI18n()
  const inbox = data.inbox?.length ?? 0
  return (
    <div className="screen screen-wide">
      {view === 'overview' ? <div className="title-row"><h1 className="screen-title">{t('nav.analysis')}</h1><QuadrinoPill q="endMonth" /></div> : <>
        <div className="ana-top">
          <button className="link-btn ana-back" onClick={() => { tap(); turnPage(() => { onView('overview'); window.scrollTo(0, 0) }, 'back') }}><Icon name="back" size={18} />{t('nav.analysis')}</button>
          <AnalysisPicker key={view} view={view} onView={onView} inbox={inbox} />
          {ASK[view] && <QuadrinoPill q={ASK[view]} className="ana-qd" />}
        </div>
        <h1 className="sr-only">{t(ANALYSIS_LABEL[view])}</h1>
      </>}

      <div key={view} className={view === 'overview' ? 'view-in' : 'view-in sub-in'}>
        {view === 'overview' && <AnalysisOverview data={data} r={homeResult} today={today} onView={onView} />}
        {view === 'transactions' && <TransactionsScreen embedded data={data} current={current} result={result} today={today} onMonth={onMonth} onOpen={onOpen} />}
        {view === 'month' && <>
          <MonthNav ym={current} onChange={onMonth} />
          <Swipe id={`${current.year}-${current.month}`} onPrev={() => onMonth(prevMonth(current))} onNext={() => onMonth(nextMonth(current))} hint>
          <MonthView r={result} settings={data.settings} onOpen={onOpen} today={today} />
          </Swipe>
        </>}
        {view === 'year' && <>
          <YearNav year={year} onChange={onYear} />
          <Swipe id={String(year)} onPrev={() => onYear(year - 1)} onNext={() => onYear(year + 1)}>
          <YearView year={year} transactions={data.transactions} settings={data.settings} today={today} current={homeResult} onYear={onYear}
                    onOpenMonth={m => { onMonth(m); onView('month'); window.scrollTo(0, 0) }} />
          </Swipe>
        </>}
        {view === 'calendar' && <CalendarView settings={data.settings} today={today} current={homeResult} />}
        {view === 'investments' && <ProGate feature="investments">
          <InvestmentsView settings={data.settings} transactions={data.transactions} today={today} year={year} onYear={onYear} /></ProGate>}
      </div>
    </div>
  )
}

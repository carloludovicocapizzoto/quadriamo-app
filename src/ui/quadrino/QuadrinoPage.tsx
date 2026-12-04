// «Chiedi a Quadrino»: il controllo del mese («Oggi per te») e le domande fisse con i numeri veri della persona.
// Tutto viene da engine/quadrino, che usa solo regole: qui si traducono le chiavi in frasi e i pulsanti in pagine.
import { useEffect, useMemo, useRef, useState } from 'react'
import { answer, checkup, computeMonth, FINDING_GO, FINDING_LEVEL, linkedOccurrences, mainIncome, monthOf, QUESTIONS,
  type Answer, type Finding, type QuadrinoGo, type Question, type Settings } from '../../engine'
import { navigate } from '../../app/router'
import { openComposer } from '../../app/composer'
import type { Dict } from '../../i18n/en'
import { useI18n } from '../../i18n/core'
import { useStore } from '../../store/context'
import { Icon, type IconName } from '../Icon'
import { Group, Row } from '../kit/List'
import { tap } from '../kit/motion'
import { bucketName, categoryName } from '../names'
import { reducedMotion } from '../../app/prefs'
import { clearPending, pendingQuestion, TOUR_KEY } from './ask'
import { local } from '../../storage'
import { ENV } from '../../env'
import { cloudFeature } from '../../features'
import { monthPlanning } from '../../engine/monthPlanning'
import { QuadrinoFigure, QuadrinoHead, type QuadrinoMood } from './QuadrinoArt'
import { GESTURES } from './states'

function go(to: QuadrinoGo, s: Settings) {
  switch (to) {
    case 'month': case 'calendar': case 'transactions': return navigate({ tab: 'analysis', view: to })
    case 'addIncome': return openComposer({ prefill: { category: mainIncome(s) } })
    case 'addExpense': return openComposer()
    default: return navigate({ tab: 'profile', page: to })
  }
}

const ICON: Record<ReturnType<typeof level>, IconName> = { bad: 'alert', warn: 'alert', info: 'parts', good: 'check' }
const level = (f: Finding) => FINDING_LEVEL[f.id]
const SHOWN = 3
const THINK_MS = 650   // quanto «pensa» prima di rispondere: una pausa breve, si vede che è una risposta

export function QuadrinoPage({ today, onHelp }: { today: string; onHelp: () => void }) {
  const { t, money, lang } = useI18n()
  const { state } = useStore()
  const data = state.data!
  const s = data.settings, cur = s.currency
  const r = useMemo(() => computeMonth(monthOf(today, s.monthStartDay), data.transactions, s, today), [data.transactions, s, today])
  // le stesse fonti della Home: le volte pagate dai movimenti collegati e, dove è acceso, il Piano del mese
  const paid = useMemo(() => linkedOccurrences(data.transactions, s), [data.transactions, s])
  const plan = useMemo(() => ENV.flags.monthlyPlan ? monthPlanning(r, s, today) : null, [r, s, today])
  const input = { r, s, goals: data.goals, today, paid, plan }
  const findings = useMemo(() => checkup({ r, s, goals: data.goals, today, paid, plan }), [r, s, data.goals, today, paid, plan])
  // arrivando da una pillola, la domanda adatta a quella pagina è già fatta
  const [asked, setAsked] = useState<Question[]>(() => { const q = pendingQuestion(); return q ? [q] : [] })
  useEffect(() => clearPending(), [])
  const [thinking, setThinking] = useState<Question | null>(null)
  const [tab, setTab] = useState<'money' | 'app'>(() => (QUESTIONS.app as readonly string[]).includes(pendingQuestion() ?? '') ? 'app' : 'money')
  const [all, setAll] = useState(false)
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  // se il mese è in ordine, Quadrino fa festa appena apri la pagina
  const [mood, setMood] = useState<QuadrinoMood>(() => findings[0]?.id === 'allGood' && !reducedMotion() ? 'party' : 'rest')
  useEffect(() => { const id = window.setTimeout(() => setMood(m => m === 'party' ? 'rest' : m), GESTURES.party); return () => window.clearTimeout(id) }, [])
  // un tocco sull'omino: reagisce (saltello, lancio, giravolta o saluto, a caso)
  const [poke, setPoke] = useState(0)
  const cheer = () => { tap(); setPoke(n => n + 1) }
  // con un problema vero (fuori dal limite, una parte finita, pagamenti in ritardo) a riposo resta preoccupato
  const worried = findings.some(f => level(f) === 'bad')
  const pose: QuadrinoMood = mood === 'rest' && worried ? 'worried' : mood

  const last = useRef<HTMLDivElement>(null)
  useEffect(() => { if (asked.length) last.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [asked])

  const part = (id: string) => { const b = s.buckets.find(x => x.id === id); return b ? bucketName(b, t) : id }
  const num = (n: number) => n.toLocaleString(lang, { maximumFractionDigits: 1 })
  const say = (key: string, vars?: Record<string, string | number>) => t(key as keyof Dict, vars)

  const findingText = (f: Finding): string => {
    switch (f.id) {
      case 'overPart': return say('qd.f.overPart', { part: part(f.bucketId), amount: money(f.amount, cur) })
      case 'shortfall': return say('qd.f.shortfall', { amount: money(f.amount, cur) })
      case 'pace': return say('qd.f.pace', { amount: money(f.leftOver, cur) })
      case 'late': return f.n === 1 ? say('qd.f.lateOne') : say('qd.f.late', { n: f.n })
      case 'tight': return say('qd.f.tight', { part: part(f.bucketId), amount: money(f.amount, cur) })
      case 'lowFund': return say('qd.f.lowFund', { have: money(f.have, cur), target: money(f.target, cur) })
      case 'goalBehind': return say('qd.f.goalBehind', { name: f.name, amount: money(f.perMonth, cur) })
      case 'subs': return say('qd.f.subs', { n: f.n, amount: money(f.yearly, cur) })
      default: return say(`qd.f.${f.id}`)
    }
  }
  const answerText = (a: Answer): string => {
    const vars: Record<string, string | number> = {}
    for (const [k, v] of Object.entries(a.money ?? {})) vars[k] = money(v, cur)
    for (const [k, v] of Object.entries(a.num ?? {})) vars[k] = num(v)
    if (a.bucketId) vars.part = part(a.bucketId)
    if (a.category) vars.cat = categoryName(a.category, t)
    return say(`qd.a.${a.key}`, vars)
  }
  const ask = (q: Question) => {
    tap(); setAsked(list => [...list.filter(x => x !== q), q].slice(-2))
    if (reducedMotion()) return
    setThinking(q); setMood('think')
    window.clearTimeout(timer.current)
    // pensa, poi indica la risposta, poi torna tranquillo
    timer.current = window.setTimeout(() => {
      setThinking(null); setMood('point')
      timer.current = window.setTimeout(() => setMood('rest'), 1400)
    }, THINK_MS)
  }
  const chips = (qs: readonly Question[]) => (
    <div className="qd-chips">{qs.map(q => (
      <button key={q} type="button" className={`chip qd-chip${asked.includes(q) ? ' on' : ''}`} aria-pressed={asked.includes(q)} onClick={() => ask(q)}>
        {say(`qd.q.${q}`)}</button>))}
    </div>
  )

  return (
    <div className="qd">
      <header className="qd-top">
        <button type="button" className="qd-me" aria-label={t('qd.wave')} onClick={cheer}><QuadrinoFigure height={150} mood={pose} poke={poke} /></button>
        <div><h2>{t('qd.hello')}</h2><p className="muted">{t('qd.intro')}</p></div>
      </header>

      <Group title={t('qd.today')}>
        {(all ? findings : findings.slice(0, SHOWN)).map((f, i) => {
          const to = FINDING_GO[f.id], lv = level(f)
          return (
            <li key={`${f.id}${i}`}>
              {to ? <button type="button" className="row qd-check" onClick={() => { tap(); go(to, s) }}>
                <span className={`now-ico ${lv}`}><Icon name={ICON[lv]} size={18} /></span>
                <span className="row-main"><span>{findingText(f)}</span><small>{say(`qd.go.${to}`)}</small></span>
                <Icon name="chevron" size={18} className="row-chev" />
              </button> : <div className="row qd-check">
                <span className={`now-ico ${lv}`}><Icon name={ICON[lv]} size={18} /></span>
                <span className="row-main"><span>{findingText(f)}</span></span>
              </div>}
            </li>
          )
        })}
      </Group>
      {findings.length > SHOWN && <button type="button" className="link-btn qd-more" aria-expanded={all} onClick={() => { tap(); setAll(a => !a) }}>
        {all ? t('now.less') : t('now.more', { n: findings.length })}</button>}

      <section className="group qd-chat" aria-label={t('qd.ask')}>
        <h2 className="group-title">{t('qd.ask')}</h2>
        {asked.length > 0 && <div className="qd-log" aria-live="polite">
          {asked.map((q, i) => {
            const a = answer(q, input)
            return (
              <div key={q} className="qd-turn" ref={i === asked.length - 1 ? last : undefined}>
                <p className="qd-msg me">{say(`qd.q.${q}`)}</p>
                <div className="qd-msg him">
                  <QuadrinoHead size={32} />
                  {thinking === q ? <div className="qd-wait" role="status" aria-label="…"><span className="qd-dots"><i /><i /><i /></span></div>
                    : <div><p>{answerText(a)}</p>
                      {a.go && <button type="button" className="link-btn qd-go" onClick={() => { tap(); go(a.go!, s) }}>{say(`qd.go.${a.go}`)}</button>}</div>}
                </div>
              </div>
            )
          })}
        </div>}
        <div className="text-tabs qd-tabs" role="tablist" aria-label={t('qd.ask')}>
          {(['money', 'app'] as const).map(k => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''}
            onClick={() => { tap(); setTab(k) }}>{t(k === 'money' ? 'qd.money' : 'qd.app')}</button>)}
        </div>
        {/* il Budget comune c'è solo dove il server lo serve (nell'Alpha no): niente domanda che porta a una pagina spenta */}
        {chips(QUESTIONS[tab].filter(q => q !== 'shared' || cloudFeature('shared')))}
        {asked.length > 0 && <button type="button" className="link-btn qd-clear" onClick={() => { tap(); setAsked([]) }}>{t('qd.clear')}</button>}
      </section>

      <Group>
        <Row label={t('qd.tour.again')} onClick={() => { local.set(TOUR_KEY, null); navigate({ tab: 'home' }) }} />
        <Row label={t('qd.more')} onClick={onHelp} />
      </Group>
    </div>
  )
}

import { useMemo, useRef, useState, type ReactNode } from 'react'
import { ENV } from '../../env'
import { monthPlanning } from '../../engine/monthPlanning'
import { amountChars } from './blockLayout'
import { daysBetween, savingsOf, todayBudget, type BucketRow, type ClassifiedTx, type MonthResult, type Savings, type Streak } from '../../engine'
import { navigate } from '../../app/router'
import { Group, Row } from '../kit/List'
import { useI18n } from '../../i18n/core'
import type { AppData } from '../../store/state'
import { Icon } from '../Icon'
import { tap } from '../kit/motion'
import { Money } from '../kit/Money'
import { Meter } from '../kit/Meter'
import { Empty } from '../kit/Empty'
import { Outcome } from '../Outcome'
import { Sheet } from '../kit/Sheet'
import { BUCKET_COLORS, bucketName } from '../names'
import { TxRow } from '../TxRow'
import { useStore } from '../../store/context'
import { Widget } from './widgets'
import { SIDE, isFav, shown, sizeOf, type WidgetId } from './catalog'
import { WidgetGallery } from './WidgetGallery'
import { Now } from './Now'
import { EventPeek, type Peek } from '../calendar/EventPeek'
import { useMedia } from '../kit/useMedia'
import { useMasonry } from './masonry'
import { QuadrinoTour } from '../quadrino/QuadrinoTour'
import { HomeDailyMetric } from './HomeDailyMetric'

/**
 * Home: prima la domanda "quanto posso spendere oggi?" (il numero del giorno è il protagonista),
 * poi i widget che l'utente sceglie e ordina (quattro parti, oggi, fine mese, grafici, obiettivi, slancio).
 */
export function HomeScreen({ data, r, today, streak, onAdd, onOpen, onAll }: {
  data: AppData; r: MonthResult; today: string; streak: Streak | null
  onAdd: (kind: 'expense' | 'income') => void; onOpen: (tx: ClassifiedTx) => void; onAll: () => void
}) {
  const { t, date, money, lang } = useI18n()
  const s = data.settings, cur = s.currency
  const budget = useMemo(() => todayBudget(r, s, today), [r, s, today])
  const [part, setPart] = useState<BucketRow | null>(null)
  const [savOpen, setSavOpen] = useState(false)
  const [edit, setEdit] = useState(false)
  const wide = useMedia('(min-width: 1280px)'), roomy = useMedia('(min-width: 1024px)')
  const ids = shown(s, roomy)
  const main = wide ? ids.filter(id => !SIDE.includes(id)) : ids
  const side = wide ? ids.filter(id => SIDE.includes(id)) : []
  const [drag, setDrag] = useState<WidgetId | null>(null)
  const [over, setOver] = useState<WidgetId | null>(null)
  const { dispatch } = useStore()
  // trascinato su un altro widget: prende il suo posto (gli altri scorrono)
  const dropOn = (target: WidgetId) => {
    const from = drag
    setDrag(null); setOver(null)
    if (!from || from === target) return
    const list = ids.filter(x => x !== from)
    list.splice(list.indexOf(target), 0, from)
    tap(); dispatch({ type: 'setSettings', settings: { ...s, homeWidgets: list } })
  }
  // il numero grande: quanto resta nella parte Essenziali (entrate × la sua percentuale, meno le spese fatte), nient'altro.
  // Niente cifra al giorno e niente pagamenti futuri tolti in anticipo (scelta di Carlo, 2 dicembre 2026).
  // Toccandolo (o scorrendo col dito) passa alla parte dopo: Essenziali → Qualità della vita → … e di nuovo Essenziali.
  // Si parte sempre dagli Essenziali; la scelta non si salva.
  const essI = Math.max(0, r.buckets.findIndex(b => b.bucket.id === 'essentials'))
  const [heroI, setHeroI] = useState(essI)
  const ess = r.buckets[heroI] ?? r.buckets[essI]
  // Il valore deve corrispondere subito alla parte selezionata, anche durante una sincronizzazione.
  const left = ess?.remaining ?? 0
  const swipe = useRef<{ x: number; done: boolean } | null>(null)
  const step = (d: number) => { tap(); setHeroI(i => (i + d + r.buckets.length) % r.buckets.length) }
  const [peek, setPeek] = useState<Peek>(null)
  const daysLeft = daysBetween(today, r.period.end) + 1
  // il Piano del mese (Alpha, VITE_FLAGS=monthly-plan): sotto il numero grande, quanto è disponibile davvero e
  // l'avviso se le entrate previste non bastano. Il numero grande resta quello delle parti (scelta di Carlo, 2/12).
  const plan = useMemo(() => ENV.flags.monthlyPlan ? monthPlanning(r, s, today) : null, [r, s, today])
  // Gli archivi precedenti al Piano e la demo hanno saldi reali anche senza reddito previsto.
  const hasPlan = !!plan || (budget.parts.length > 0 && (
    r.income > 0 || s.planVersion === 1 || r.buckets.some(b => b.carriedOver !== 0)
  ))
  const grid = useRef<HTMLDivElement>(null)
  useMasonry(grid, hasPlan)
  const day = date(today, { weekday: 'long', day: 'numeric', month: 'long' })
  // i risparmi: un quinto blocco come le quattro parti, oppure dentro gli Investimenti se la persona li unisce
  const sav = useMemo(() => savingsOf(data.transactions, s, today), [data.transactions, s, today])
  const merged = !!s.savingsInInvest

  // i quattro blocchi: vivono qui perché aprono il dettaglio della parte
  const blocks = (
    <div className="blocks">
        {r.buckets.map((b, i) => {
          const withSav = merged && b.bucket.id === 'investments'
          const remaining = b.remaining + (withSav ? sav.balance : 0), available = b.available + (withSav ? sav.start : 0)
          const rest = available > 0 ? Math.max(0, Math.min(1, remaining / available)) : 0
          return (
            <button key={b.bucket.id} className={`block${remaining < 0 ? ' over' : ''}${b === ess ? ' on' : ''}`} style={{ ['--bc' as string]: BUCKET_COLORS[i] }}
                    onClick={() => { tap(); setPart(b) }}>
              <span className="block-shape" aria-hidden="true"><span style={{ transform: `scaleY(${rest})` }} /></span>
              <Money className="block-amount" value={remaining} currency={cur} bare />
              <span className="block-name">{bucketName(b.bucket, t)}</span>
            </button>
          )
        })}
        {!merged && (
          <button className={`block block-sav${sav.balance < 0 ? ' over' : ''}`} onClick={() => { tap(); setSavOpen(true) }}>
            <span className="block-shape" aria-hidden="true"><span style={{ transform: `scaleY(${sav.start > 0 ? Math.max(0, Math.min(1, sav.balance / sav.start)) : 0})` }} /></span>
            <Money className="block-amount" value={sav.balance} currency={cur} bare />
            <span className="block-name">{t('sav.title')}</span>
          </button>
        )}
      </div>
  )

  // senza entrate niente da dividere: niente quattro parti a zero (come il numero del giorno)
  // le parti stanno fisse accanto al numero (scelta di Carlo, 3 dicembre 2026): non più tra i widget sotto «Adesso»
  const pinParts = hasPlan && ids.includes('parts')
  // La Home mostra il residuo aggiornato. Il confronto con le spese di oggi usa il budget del mattino.
  const ctx = { data, r, today, streak, parts: hasPlan ? blocks : null, daily: hasPlan ? budget.allowance : 0,
    spentToday: budget.spent, onOpen, onAll, onEvent: (id: string, date: string) => setPeek({ id, date }) }
  // il posto del widget: porta la taglia e, sul computer, si trascina dalla maniglia per cambiare l'ordine
  const slot = (id: WidgetId) => (
    <div key={id} className={`w-slot size-${sizeOf(s, id)}${isFav(s, id) ? ' fav' : ''}${drag === id ? ' dragging' : ''}${over === id && drag !== id ? ' over' : ''}`}
         style={{ animationDelay: `${Math.min(ids.indexOf(id), 8) * 45}ms` }}
         draggable={drag === id} onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id) }}
         onDragOver={e => { if (drag) { e.preventDefault(); setOver(id) } }} onDrop={e => { e.preventDefault(); dropOn(id) }} onDragEnd={() => { setDrag(null); setOver(null) }}>
      <button className="w-drag" aria-label={t('hw.drag')} onPointerDown={() => setDrag(id)} onPointerUp={() => setDrag(null)}><Icon name="list" size={16} /></button>
      <Widget id={id} c={ctx} />
    </div>
  )

  return (
    <div className="home">
      {/* la data e, accanto, il pulsante per scegliere e riordinare i widget: sempre a portata, non in fondo alla pagina */}
      <div className="home-head">
        <p className="home-date">{day.charAt(0).toUpperCase() + day.slice(1)}</p>
        <button className="btn small-btn home-edit" aria-label={`${t('hw.editBtn')} · ${t('hw.edit')}`} onClick={() => { tap(); setEdit(true) }}>
          <Icon name="edit" size={16} />{t('hw.editBtn')}</button>
      </div>

      {/* il numero grande e, subito accanto, le sue parti in colonne: il numero è una di loro (quella segnata).
          Sul computer largo stanno sulla stessa riga, sul telefono le colonne vanno sotto il numero, prima di «Adesso». */}
      <div className={`home-top${pinParts && wide ? ' band' : ''}`}>
      {/* senza entrate non c'è niente da dividere: solo il primo passo, niente blocchi vuoti e zeri */}
      {!hasPlan ? <Empty title={t('home.emptyTitle')} text={t('home.noSalary')} action={{ label: t('home.addSalary'), onClick: () => onAdd('income') }} />
      // un numero lungo («73,520 KWD», testo grande) si rimpicciolisce invece di uscire dallo schermo
      : <section className={`hero${left < 0 ? ' over' : ''}`} style={{ ['--amount-len' as string]: amountChars(left, cur, lang).full }}>
        <button type="button" className="hero-btn" aria-live="polite"
                onClick={() => { if (swipe.current?.done) { swipe.current = null; return } step(1) }}
                onPointerDown={e => { swipe.current = { x: e.clientX, done: false } }}
                onPointerUp={e => { const sw = swipe.current; if (sw && Math.abs(e.clientX - sw.x) > 40) { sw.done = true; step(e.clientX < sw.x ? 1 : -1) } }}>
          <Money className="hero-amount" value={left} currency={cur} />
          <span className="hero-sub">{left < 0 ? t('home.heroOver', { name: bucketName(ess.bucket, t) })
            : daysLeft > 1 ? (s.monthStartDay !== 1
              // il periodo non è il mese del calendario (giorno di paga): si dice fino a quando, altrimenti «15 giorni» il 21 dicembre sembra sbagliato
              ? t('home.heroSubPeriod', { name: bucketName(ess.bucket, t), n: daysLeft, date: date(r.period.end, { day: 'numeric', month: 'long' }) })
              : t('home.heroSub', { name: bucketName(ess.bucket, t), n: daysLeft })) : t('home.heroLast', { name: bucketName(ess.bucket, t) })}</span>
          {r.buckets.length > 1 && <span className="sr-only">{t('home.heroNext')}</span>}
        </button>
        {/* quale parte si sta guardando: un trattino per parte, quello scelto più lungo e scuro (non solo il colore) */}
        <span className="hero-dots" aria-hidden="true">{r.buckets.map((b, i) => <i key={b.bucket.id} className={i === heroI ? 'on' : ''} />)}</span>
        {hasPlan && <HomeDailyMetric value={budget.left} currency={cur} />}
        {plan && <div className="plan-availability" data-testid="plan-availability">
          <p className="plan-availability-line"><span>{t('plan.availableShort')}</span> <Money value={plan.actualAvailable} currency={cur} /></p>
          {plan.shortfall > 0 && <p role="alert" data-testid="plan-alert" className="bad-text">{t('plan.shortfall')} <Money value={plan.shortfall} currency={cur} /></p>}
        </div>}
      </section>}
      {pinParts && <div className="home-parts">{blocks}</div>}
      </div>

      {/* i widget scelti, in ordine; quelli del mese compaiono quando ci sono le entrate */}
      {/* la griglia sceglie quante colonne in base allo spazio (telefono 1, tablet 2, computer 3-4);
          sugli schermi larghi le cose "di contorno" (notizie, pagamenti, mercati, eventi) vanno nel pannello a destra,
          che parte all'altezza di «Adesso»: Adesso e i widget stanno nella colonna di sinistra */}
      <div className={wide ? 'home-layout' : undefined}>
        <div className="home-main">
          {/* Adesso: cosa conta oggi, prima dei widget */}
          <QuadrinoTour />
          <Now data={data} r={r} today={today} hasPlan={hasPlan} onLog={() => onAdd('expense')} onEvent={(id, date) => setPeek({ id, date })} />
          <div className="home-grid" ref={grid}>{main.filter(id => id !== 'parts').map(slot)}</div>
        </div>
        {wide && side.length > 0 && <aside className="home-side">{side.map(slot)}</aside>}
      </div>

      <EventPeek peek={peek} today={today} onClose={() => setPeek(null)} />
      <Sheet open={edit} onClose={() => setEdit(false)} title={t('hw.edit')}>{edit && <WidgetGallery ids={ids} ctx={ctx} />}</Sheet>
      <Sheet open={savOpen} onClose={() => setSavOpen(false)} title={t('sav.title')}>
        {savOpen && <SavingsDetail sav={sav} cur={cur} settings={s} onOpen={tx => { setSavOpen(false); onOpen(tx) }}
          onMerge={on => { tap(); dispatch({ type: 'setSettings', settings: { ...s, savingsInInvest: on } }) }}
          onEdit={() => { setSavOpen(false); navigate({ tab: 'profile', page: 'capital' }) }} />}
      </Sheet>
      <Sheet open={!!part} onClose={() => setPart(null)} title={part ? bucketName(part.bucket, t) : ''}>
        {part && (() => {
          // Investimenti con i risparmi uniti: gli stessi numeri del blocco, le spese dai risparmi in elenco e l'interruttore per separarli
          const withSav = merged && part.bucket.id === 'investments'
          const row = withSav ? { ...part, remaining: part.remaining + sav.balance, available: part.available + sav.start, spent: part.spent + sav.spent } : part
          return <PartDetail b={row} r={r} cur={cur} color={BUCKET_COLORS[r.buckets.indexOf(part)]} onOpen={tx => { setPart(null); onOpen(tx) }}
                             onAll={() => { setPart(null); onAll() }} settings={s} extraTxs={withSav ? sav.txs : undefined}
                             note={withSav ? t('sav.inInvest', { amount: money(sav.balance, cur) }) : undefined}
                             merge={part.bucket.id === 'investments' ? <Group foot={t('sav.mergeD')}>
                               <Row label={t('sav.merge')} toggle={{ on: merged, onChange: on => dispatch({ type: 'setSettings', settings: { ...s, savingsInInvest: on } }) }} /></Group> : undefined} />
        })()}
      </Sheet>
    </div>
  )
}

function PartDetail({ b, r, cur, color, settings, onOpen, onAll, note, extraTxs, merge }: {
  b: BucketRow; r: MonthResult; cur: string; color: string; settings: AppData['settings']; onOpen: (tx: ClassifiedTx) => void; onAll: () => void
  note?: string; extraTxs?: ClassifiedTx[]; merge?: ReactNode
}) {
  const { t, money } = useI18n()
  const used = b.available > 0 ? Math.max(0, Math.min(1, 1 - b.remaining / b.available)) : 0
  const txs = [...(r.spendingByBucket[b.bucket.id] ?? []).filter(x => !x.upcoming), ...(extraTxs ?? [])]
    .sort((x, y) => (x.date ?? '').localeCompare(y.date ?? '')).slice(-6).reverse()
  return <>
    {/* quanto rimane è il protagonista; la linea si riempie con quanto hai speso, nel colore della parte */}
    <Outcome value={b.remaining} currency={cur} label={t(b.remaining < 0 ? 'part.over' : 'part.leftOf', { amount: money(b.available, cur) })}
      totals={[{ label: t('bucket.spent'), value: b.spent }, { label: t('part.used'), value: `${Math.round(used * 100)}%` }]}>
      <Meter value={used} color={color} label={t('part.used')} />
    </Outcome>
    {note && <p className="txs-note">{note}</p>}
    <p className="day-label">{t('part.last')}</p>
    {txs.length ? <ul className="tx-list">{txs.map(tx => <TxRow key={tx.id} tx={tx} settings={settings} onOpen={onOpen} />)}</ul>
      : <p className="muted small">{t('month.noSpending')}</p>}
    {merge}
    <button className="btn wide top-gap" onClick={onAll}>{t('w.seeAll')}</button>
  </>
}

/** I risparmi aperti dal quinto blocco: quanto resta, le spese pagate con i risparmi, e se contarli negli Investimenti. */
function SavingsDetail({ sav, cur, settings, onOpen, onMerge, onEdit }: {
  sav: Savings; cur: string; settings: AppData['settings']; onOpen: (tx: ClassifiedTx) => void; onMerge: (on: boolean) => void; onEdit: () => void
}) {
  const { t, money, date } = useI18n()
  const used = sav.start > 0 ? Math.max(0, Math.min(1, sav.spent / sav.start)) : 0
  return <>
    <Outcome value={sav.balance} currency={cur}
      label={sav.since ? t('sav.leftOf', { amount: money(sav.start, cur), date: date(sav.since, { day: 'numeric', month: 'long' }) }) : t('sav.none')}
      totals={[{ label: t('sav.spent'), value: sav.spent }, ...(sav.interest > 0 ? [{ label: t('sav.interest'), value: sav.interest }] : []), { label: t('part.used'), value: `${Math.round(used * 100)}%` }]}>
      {sav.start > 0 && <Meter value={used} color="var(--muted)" label={t('part.used')} />}
    </Outcome>
    <p className="day-label">{t('sav.last')}</p>
    {sav.txs.length ? <ul className="tx-list">{sav.txs.slice(0, 6).map(tx => <TxRow key={tx.id} tx={tx} settings={settings} onOpen={onOpen} />)}</ul>
      : <p className="muted small">{t('sav.noTx')}</p>}
    <Group foot={t('sav.mergeD')}>
      <Row label={t('sav.merge')} toggle={{ on: !!settings.savingsInInvest, onChange: onMerge }} />
    </Group>
    <button className="btn wide top-gap" onClick={onEdit}>{t(sav.since ? 'sav.edit' : 'sav.set')}</button>
  </>
}

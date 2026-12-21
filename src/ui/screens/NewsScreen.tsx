import { useEffect, useMemo, useState } from 'react'
import { tips, type Tip } from '../../content/tips'
import { useI18n } from '../../i18n/core'
import type { Dict } from '../../i18n/en'
import { loadNews, type NewsItem } from '../../news/api'
import { loadHubResult, type HubStatus, type HubItem } from '../../news/hub'
import { follow, following, loadInterests, loadTopics, remember, unfollow } from '../../news/interests'
import { buildSections, find, type Story } from '../../news/sections'
import { AREAS, EMPTY, LANGS, SOURCES, TOPICS, TYPES, activeCount, applyFilter, loadFilter, saveFilter, type NewsFilter } from '../../news/filters'
import { Icon } from '../Icon'
import { tap } from '../kit/motion'
import { Sheet } from '../kit/Sheet'
import { ENV } from '../../env'
import { publicHttps } from '../../../supabase/functions/_shared/alpha-news-policy'
import { NewsCover } from '../NewsCover'
import { cloudFeature } from '../../features'


/**
 * Notizie: poche storie scelte ogni giorno, per argomento, da fonti approvate (testate, indipendenti, ricerca, video, podcast).
 * Si legge (o si ascolta) sul sito originale: qui titolo, fonte, l'estratto e l'immagine che la fonte pubblica nel feed.
 * In alto la ricerca per parole: un argomento cercato si può seguire e diventa la sezione «I tuoi argomenti».
 * Finché la raccolta non è attiva sul server, i titoli delle testate di prima.
 */
export function NewsScreen({ onAction, isolatedPreview }: {
  onAction: (a: NonNullable<Tip['action']>) => void
  isolatedPreview: boolean
}) {
  const { t, lang } = useI18n()
  const feedEnabled = cloudFeature('news') && !isolatedPreview
  const [hub, setHub] = useState<HubItem[] | null | undefined>(undefined)
  const [legacy, setLegacy] = useState<NewsItem[] | null>(null)
  const [status, setStatus] = useState<HubStatus>('ok')
  const [filter, setFilter] = useState<NewsFilter>(loadFilter)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [open, setOpen] = useState<Story | null>(null)
  const [now, setNow] = useState(0)
  const [tick, setTick] = useState(0)
  const [interests, setInterests] = useState(loadInterests)
  const [query, setQuery] = useState('')
  const [topics, setTopics] = useState(loadTopics)
  // una sezione alla volta, scelta dalle schede in alto (i consigli sono l'ultima)
  const [sec, setSec] = useState<string | null>(null)
  // da che parte arriva la sezione nuova: dalla destra se la scheda toccata sta dopo, dalla sinistra se sta prima
  const [dir, setDir] = useState<'fwd' | 'back' | null>(null)

  useEffect(() => {
    let alive = true
    if (!feedEnabled) return
    void loadHubResult(lang, tick > 0).then(async ({ items: h, status: st }) => {
      if (!alive) return
      setNow(Date.now()); setHub(h); setStatus(st)
      if (!h) { const old = await loadNews(lang); if (alive) setLegacy(old) }
    })
    return () => { alive = false }
  }, [lang, tick, feedEnabled])

  const q = query.trim()
  const active = activeCount(filter)
  const narrowed = !!hub && (active > 0 || q.length > 1)
  // i filtri valgono sempre (anche la lingua di partenza): le sezioni o l'elenco nascono dai contenuti che li passano
  const base = useMemo(() => (hub ? applyFilter(hub, filter, lang) : []), [hub, filter, lang])
  const sections = useMemo(() => (now && !narrowed ? buildSections(base, now, lang, interests, topics) : []), [base, now, narrowed, lang, interests, topics])
  const found = useMemo(() => (now && narrowed ? find(base, q.length > 1 ? q : '', now, lang, interests, filter.sort) : []), [base, now, narrowed, q, lang, interests, filter.sort])
  const apply = (f: NewsFilter) => { setFilter(f); saveFilter(f); setFiltersOpen(false); window.scrollTo(0, 0) }
  const followed = following(topics, q)
  const cur = sec && (sec === 'tips' || sections.some(x => x.id === sec)) ? sec : sections[0]?.id ?? 'tips'
  const pick = (id: string) => {
    const order = [...sections.map(x => x.id), 'tips']
    if (id !== cur) setDir(order.indexOf(id) > order.indexOf(cur) ? 'fwd' : 'back')
    tap(); setSec(id); window.scrollTo(0, 0)
  }
  const read = (s: Story) => { tap(); remember(s.lead); setInterests(loadInterests()); setOpen(s) }

  return (
    <div className="screen news2">
      <div className="sec-head"><h1 className="screen-title">{t('nav.news')}</h1>
        {feedEnabled && <button className="icon-btn ghost" onClick={() => { tap(); setHub(undefined); setTick(x => x + 1) }} aria-label={t('news.refresh')}><Icon name="refresh" size={20} /></button>}</div>

      {/* una riga sola: la ricerca e, a destra, i filtri (con quanti sono attivi) */}
      {hub && <div className="tools">
        <label className="news-search"><Icon name="search" size={18} />
          <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={t('news.search')} aria-label={t('news.search')} enterKeyHint="search" />
        </label>
        <button className={`filter-btn${active ? ' on' : ''}`} onClick={() => { tap(); setFiltersOpen(true) }} aria-haspopup="dialog">
          <Icon name="filter" size={18} />{active ? t('news.filtersN', { n: active }) : t('news.filters')}
        </button>
      </div>}

      {isolatedPreview ? null : !feedEnabled ? <p className="muted news-empty">{t('news.notInAlpha')}</p>
        : hub === undefined ? <div className="news-loading">{[0, 1, 2, 3].map(i => <div key={i} className="skel"><span /><span /></div>)}</div>
        : hub ? (narrowed
          ? <>
              {q.length > 1 && <button className="link-btn news-follow" onClick={() => { tap(); setTopics(followed ? unfollow(q) : follow(q)) }}>
                {t(followed ? 'news.unfollow' : 'news.follow', { q })}</button>}
              {found.length ? <StoryList stories={found} now={now} onOpen={read} /> : <p className="muted news-empty">{t(q.length > 1 ? 'news.noMatch' : 'news.empty')}</p>}
            </>
          : <SectionTabs sections={sections} current={cur} onPick={pick} />)
        // niente notizie dal server: si dice perché (nessuna, errore o offline) e si può riprovare, mai uno scheletro infinito
        : !legacy && status !== 'ok' && status !== 'cached'
          ? <div className="news-state" role="status"><p className="muted news-empty">{t(status === 'offline' ? 'news.offHint' : status === 'empty' ? 'news.none' : 'news.loadError')}</p>
              {status !== 'empty' && <button className="btn small-btn" onClick={() => { tap(); setHub(undefined); setTick(x => x + 1) }}>{t('news.retry')}</button>}</div>
          : <Legacy items={legacy} now={now} />}

      {!narrowed && hub && cur !== 'tips' && (() => { const x = sections.find(y => y.id === cur); return x && <section key={cur} className={`news-section${dir ? ` sec-${dir}` : ''}`}>
        {x.id === 'mine' && <p className="news-topics">{topics.map(w => <button key={w} className="link-btn" onClick={() => { tap(); setQuery(w); window.scrollTo(0, 0) }}>{w}</button>)}</p>}
        <StoryList stories={x.stories} now={now} onOpen={read} lead={x.id === 'today'} />
      </section> })()}

      {/* senza il servizio delle notizie (Alpha) o senza notizie scaricate: i consigli, con il loro titolo */}
      {!narrowed && (hub ? cur === 'tips' : hub === null || !feedEnabled) && <section key="tips" className={`news-section${dir ? ` sec-${dir}` : ''}`}>
        {!hub && <h2 className="sec-title">{t('news.sec.tips')}</h2>}
        <Tips lang={lang} onAction={onAction} />
      </section>}

      <p className="group-foot news-note">{t('news.note')}</p>

      <Sheet open={filtersOpen} onClose={() => setFiltersOpen(false)} title={t('news.filters')}>
        {filtersOpen && <FiltersPanel value={filter} lang={lang} onApply={apply} onCancel={() => setFiltersOpen(false)} />}
      </Sheet>
      <Sheet open={!!open} onClose={() => setOpen(null)} label={open?.lead.title}>{open && <StoryDetail story={open} now={now} />}</Sheet>
    </div>
  )
}

/** I consigli: i primi quattro, il resto a richiesta; sul computer in due colonne. Compatti, perché non sono notizie. */
const TIPS_SHOWN = 4
function Tips({ lang, onAction }: { lang: Parameters<typeof tips>[0]; onAction: (a: NonNullable<Tip['action']>) => void }) {
  const { t } = useI18n()
  const [all, setAll] = useState(false)
  const list = tips(lang)
  return <>
    <ul className="group-list faq news-tips">{(all ? list : list.slice(0, TIPS_SHOWN)).map(x => (
      <li key={x.id}><details><summary className="row"><span className="row-main">{x.title}</span><Icon name="chevron" size={18} className="row-chev" /></summary>
        <p>{x.text}</p>
        {x.action && <button className="link-btn tip-act" onClick={() => { tap(); onAction(x.action!) }}>{t(`disc.act.${x.action}` as keyof Dict)}<Icon name="chevron" size={15} /></button>}
      </details></li>))}</ul>
    {!all && list.length > TIPS_SHOWN && <button className="link-btn news-tips-all" onClick={() => { tap(); setAll(true) }}>{t('news.tipsAll', { n: list.length })}</button>}
  </>
}

/** Le schede delle sezioni, come parole: Oggi, Finanza personale, Investimenti… e in fondo i Consigli. */
function SectionTabs({ sections, current, onPick }: { sections: { id: string }[]; current: string; onPick: (id: string) => void }) {
  const { t } = useI18n()
  return (
    <div className="text-tabs news-tabs" role="tablist" aria-label={t('nav.news')}>
      {[...sections.map(x => x.id), 'tips'].map(id => <button key={id} type="button" role="tab" aria-selected={current === id} className={current === id ? 'on' : ''}
        onClick={() => onPick(id)}>{t(id === 'tips' ? 'news.tipsTab' : `news.sec.${id}` as keyof Dict)}</button>)}
    </div>
  )
}

/** Il pannello dei filtri: si sceglie su una bozza; Applica la rende effettiva, Annulla la scarta, Reimposta la svuota. */
function FiltersPanel({ value, lang, onApply, onCancel }: { value: NewsFilter; lang: string; onApply: (f: NewsFilter) => void; onCancel: () => void }) {
  const { t } = useI18n()
  const [f, setF] = useState(value)
  const toggle = <K extends 'types' | 'topics' | 'langs' | 'areas' | 'sources'>(k: K, v: NewsFilter[K][number]) => {
    tap(); setF(x => ({ ...x, [k]: (x[k] as string[]).includes(v as string) ? (x[k] as string[]).filter(y => y !== v) : [...(x[k] as string[]), v] }))
  }
  const group = <K extends 'types' | 'topics' | 'langs' | 'areas' | 'sources'>(k: K, title: string, options: readonly NewsFilter[K][number][], label: (v: NewsFilter[K][number]) => string) => (
    <section className="nf-group">
      <h3 className="group-title">{title}</h3>
      <div className="chips nf-options">{options.map(o => (
        <button key={o} className={(f[k] as string[]).includes(o as string) ? 'on' : ''} aria-pressed={(f[k] as string[]).includes(o as string)} onClick={() => toggle(k, o)}>{label(o)}</button>
      ))}</div>
    </section>
  )
  const names = new Intl.DisplayNames([lang], { type: 'language' }), regions = new Intl.DisplayNames([lang], { type: 'region' })
  return (
    <div className="news-filters-panel">
      {group('types', t('nf.type'), TYPES, v => t(`nf.t.${v}` as keyof Dict))}
      {group('topics', t('nf.topic'), TOPICS, v => t(`cat.${v}` as keyof Dict))}
      {group('langs', t('nf.lang'), LANGS, v => { const n = names.of(v) ?? v; return n.charAt(0).toUpperCase() + n.slice(1) })}
      {f.langs.length === 0 && <p className="small muted nf-hint">{t('nf.langHint')}</p>}
      {group('areas', t('nf.area'), AREAS, v => v === 'EU' ? t('nf.eu') : regions.of(v) ?? v)}
      {group('sources', t('nf.source'), SOURCES, v => t(`nf.s.${v}` as keyof Dict))}
      <section className="nf-group">
        <h3 className="group-title">{t('nf.sort')}</h3>
        <div className="chips nf-options">{(['relevant', 'recent'] as const).map(o => (
          <button key={o} className={f.sort === o ? 'on' : ''} aria-pressed={f.sort === o} onClick={() => { tap(); setF(x => ({ ...x, sort: o })) }}>{t(`nf.sort.${o}` as keyof Dict)}</button>
        ))}</div>
      </section>
      <div className="nf-actions">
        <button className="link-btn" onClick={onCancel}>{t('nf.cancel')}</button>
        <button className="link-btn" onClick={() => { tap(); setF(EMPTY) }} disabled={activeCount(f) === 0}>{t('nf.reset')}</button>
        <button className="btn primary" onClick={() => { tap(); onApply(f) }}>{t('nf.apply')}</button>
      </div>
    </div>
  )
}

function useAgo(now: number) {
  const { lang } = useI18n()
  return (d: string) => {
    if (!now) return ''
    const m = Math.round((now - Date.parse(d)) / 60000), rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' })
    return m < 60 ? rtf.format(-Math.max(1, m), 'minute') : m < 1440 ? rtf.format(-Math.round(m / 60), 'hour') : rtf.format(-Math.round(m / 1440), 'day')
  }
}

/** Fonte · quando · livello · minuti · a pagamento · altre fonti: tutto quello che serve per decidere se aprirla. */
function Meta({ s, now }: { s: Story; now: number }) {
  const { t } = useI18n()
  const ago = useAgo(now)
  const it = s.lead
  const bits = [it.source.name, ago(it.published),
    it.level !== 'intermediate' ? t(`news.lvl.${it.level}` as keyof Dict) : null,
    it.minutes ? t('news.min', { n: it.minutes }) : null,
    it.source.paywall ? t('news.paywall') : null,
    s.others.length ? t('news.more', { n: s.others.length }) : null].filter(Boolean)
  return <span className="story-meta">{bits.join(' · ')}</span>
}

function StoryList({ stories, now, onOpen, lead = false }: { stories: Story[]; now: number; onOpen: (s: Story) => void; lead?: boolean }) {
  return (
    <ul className={`stories${lead ? ' lead' : ''}`}>
      {stories.map(s => (
        <li key={s.lead.id}><button className="story" onClick={() => onOpen(s)}>
          <span className="story-text"><span className="story-title">{s.lead.title}</span><Meta s={s} now={now} /></span>
          <NewsCover key={s.lead.thumb} item={s.lead} className={`story-thumb ${s.lead.format}`} />
        </button></li>
      ))}
    </ul>
  )
}

/** Il dettaglio: l'estratto della fonte, le altre fonti sulla stessa notizia, e il link all'originale. */
function StoryDetail({ story, now }: { story: Story; now: number }) {
  const { t } = useI18n()
  const ago = useAgo(now)
  const it = story.lead
  const cta = t(it.format === 'video' ? 'news.watch' : it.format === 'podcast' ? 'news.listen' : it.format === 'research' ? 'news.readPaper' : 'news.open')
  return (
    <article className="story-detail">
      <Meta s={story} now={now} />
      <h2>{it.title}</h2>
      <NewsCover key={it.thumb} item={it} className={`story-hero ${it.format}`} />
      {ENV.name==='alpha' && <Credit source={it.source} />}
      {it.excerpt && <><p className="group-title">{t('news.fromSource')}</p><p className="story-excerpt">{it.excerpt}</p></>}
      <a className="btn primary wide" href={it.link} target="_blank" rel="noopener noreferrer" onClick={() => tap()}>{cta}<Icon name="external" size={16} /></a>
      {story.others.length > 0 && <>
        <p className="group-title others-title">{t('news.others')}</p>
        <ul className="group-list">{story.others.map(o => (
          <li key={o.id}><a className="row" href={o.link} target="_blank" rel="noopener noreferrer">
            <span className="row-main"><span>{o.title}</span><small>{o.source.name} · {ago(o.published)}{o.source.paywall ? ` · ${t('news.paywall')}` : ''}</small></span>
            <Icon name="external" size={16} className="row-chev" /></a></li>))}</ul>
      </>}
    </article>
  )
}

/** Alpha: chi pubblica il titolo e a quali condizioni. «Fonte: Istat · CC BY 4.0» con la licenza, oppure le condizioni d'uso. */
export function Credit({ source }: { source: HubItem['source'] }) {
  const { t } = useI18n()
  const name = source.attribution?.trim()
  const licence = source.licence_name?.trim() && publicHttps(source.licence_url ?? '') ? source.licence_url! : null
  const terms = publicHttps(source.rights_reference ?? '') ? source.rights_reference! : null
  // fonti approvate prima dell'attribuzione: il nome con il link ai diritti, come nella 2I
  if (!name) return terms ? <p className="small muted"><a href={terms} target="_blank" rel="noopener noreferrer">{source.name} · {t('news.titleRights')}</a></p> : null
  return <p className="small muted source-credit" data-testid="source-credit">{t('news.credit', { name })}
    {licence ? <> · <a href={licence} target="_blank" rel="noopener noreferrer license">{source.licence_name}</a></>
      : terms ? <> · <a href={terms} target="_blank" rel="noopener noreferrer">{t('news.terms')}</a></> : null}</p>
}

/** I titoli delle testate, come prima: finché la raccolta del Knowledge Hub non è attiva sul server. */
function Legacy({ items, now }: { items: NewsItem[] | null; now: number }) {
  const { t } = useI18n()
  const ago = useAgo(now)
  if (!items) return <p className="muted news-empty">{t('news.offHint')}</p>
  return (
    <ul className="stories">{items.map(n => (
      <li key={n.link}><a className="story" href={n.link} target="_blank" rel="noopener noreferrer">
        <span className="story-text"><span className="story-title">{n.title}</span><span className="story-meta">{n.source}{n.date ? ` · ${ago(n.date)}` : ''}</span></span>
      </a></li>))}</ul>
  )
}

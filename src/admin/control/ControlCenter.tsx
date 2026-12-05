// Control Center dell'Alpha (/admin/?centro=1): cinque schede per gestire l'Alpha chiusa senza SQL e senza mai vedere
// i soldi dei tester. Per ora solo anteprima con dati inventati: la parte sul server arriva dopo backup, ripristino e 007.
import { useState, type FormEvent } from 'react'
import { Icon, type IconName } from '../../ui/Icon'
import { Bars, Stat } from '../panels/kit'
import { d, dt, sorted } from '../panels/format'
import { ACTION_LABEL, SYNC_LABEL, attempt, cleanHealth, grantPortfolio, markStep, nextStep, portfolioOpen, revokePortfolio,
  type ControlState, type Health } from './model'
import { sampleControl, sampleHealth } from './sample'

type Tab = 'rilascio' | 'tester' | 'portafoglio' | 'salute' | 'registro'
const TABS: [Tab, string, IconName, string][] = [
  ['rilascio', 'Rilascio', 'list', 'I passi per pubblicare, uno dopo l’altro. Qui si segnano: non esegue nulla.'],
  ['tester', 'Tester', 'users', 'Chi è stato invitato e se la sua app sincronizza. Gli inviti restano su Supabase.'],
  ['portafoglio', 'Portafoglio', 'growth', 'Gli account abilitati al nuovo registro degli investimenti. Vuoto di serie.'],
  ['salute', 'Salute', 'chart', 'I blocchi di oggi, solo conteggi.'],
  ['registro', 'Registro', 'folder', 'Ogni azione fatta da qui: chi, cosa, quando, perché. Non si cancella.'],
]
const WHO = 'Anteprima'

export function ControlCenter({ initial = sampleControl(), health = sampleHealth }: { initial?: ControlState; health?: Health }) {
  const [tab, setTab] = useState<Tab>(() => {
    // ?scheda=… apre una scheda; un valore sconosciuto (o nessuna finestra, nei test) riporta al Rilascio
    const q = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('scheda')
    return TABS.find(t => t[0] === q)?.[0] ?? 'rilascio'
  })
  const [s, setS] = useState(initial)
  const [error, setError] = useState('')
  const act = (f: (s: ControlState, now: string) => ControlState) => {
    // calcolato subito (non dentro setS): così un errore diventa un avviso, mai una pagina bianca
    const r = attempt(s, f, new Date().toISOString())
    setS(r.state); setError(r.error)
    return !r.error
  }
  const [, title, , lead] = TABS.find(t => t[0] === tab) ?? TABS[0]
  return (
    <div className="az-shell">
      <aside className="az-sidebar">
        <div className="az-brand">Quadriamo<span>.</span> <small>Control Center Alpha</small></div>
        <nav className="az-sidebar-nav"><div className="az-nav-group">
          {TABS.map(([id, text, icon]) => (
            <button key={id} className={`az-nav-item${tab === id ? ' is-active' : ''}`} onClick={() => { setTab(id); setError('') }}>
              <Icon name={icon} size={18} />{text}</button>
          ))}
        </div></nav>
        <div className="az-sidebar-footer"><span className="az-sidebar-user">{WHO}</span></div>
      </aside>
      <main className="az-main">
        <div className="az-main-header"><div><h1>{title}</h1><p>{lead}</p></div></div>
        <p className="az-msg ok">Anteprima con dati inventati: niente è collegato al server.</p>
        {error && <p className="az-msg error" role="alert">{error}</p>}
        {tab === 'rilascio' && <Release s={s} onMark={(id, note) => act((c, now) => markStep(c, id, WHO, note, now))} />}
        {tab === 'tester' && <Testers s={s} />}
        {tab === 'portafoglio' && <Portfolio s={s}
          onGrant={(e, r) => act((c, now) => grantPortfolio(c, e, WHO, r, now))}
          onRevoke={(e, r) => act((c, now) => revokePortfolio(c, e, WHO, r, now))} />}
        {tab === 'salute' && <HealthPanel h={cleanHealth(health)} />}
        {tab === 'registro' && <Audit s={s} />}
      </main>
    </div>
  )
}

/** Un motivo obbligatorio prima di ogni azione: è quello che finisce nel registro. */
function Reason({ label, onOk, onCancel }: { label: string; onOk: (reason: string) => boolean; onCancel: () => void }) {
  const [v, setV] = useState('')
  const submit = (e: FormEvent) => { e.preventDefault(); if (onOk(v)) setV('') }
  return (
    <form className="az-form" onSubmit={submit}>
      <label className="az-field"><span>Motivo o nota</span><input autoFocus value={v} onChange={e => setV(e.target.value)} /></label>
      <div className="az-u-row"><button className="az-btn primary">{label}</button><button type="button" className="az-link" onClick={onCancel}>Annulla</button></div>
    </form>
  )
}

function Release({ s, onMark }: { s: ControlState; onMark: (id: string, note: string) => boolean }) {
  const [open, setOpen] = useState<string | null>(null)
  const next = nextStep(s)
  return (
    <div className="az-steps">
      {s.steps.map((x, i) => (
        <div key={x.id} className={`az-step${x.done_at ? ' done' : ''}`}>
          <span className="num">{x.done_at ? <Icon name="check" size={16} /> : i + 1}</span>
          <div>
            <h4>{x.title} {x.done_at ? <span className="az-pill ok">fatto</span> : next?.id === x.id && <span className="az-pill warn">prossimo</span>}</h4>
            <p>{x.detail}</p>
            {x.done_at && <p>{d(x.done_at)} · {x.done_by} · {x.note}</p>}
            {next?.id === x.id && (open === x.id
              ? <Reason label="Segna come fatto" onCancel={() => setOpen(null)} onOk={note => { const ok = onMark(x.id, note); if (ok) setOpen(null); return ok }} />
              : <button className="az-btn" onClick={() => setOpen(x.id)}><Icon name="check" size={16} />Segna come fatto</button>)}
          </div>
        </div>
      ))}
    </div>
  )
}

function Testers({ s }: { s: ControlState }) {
  return (
    <div className="az-table-wrap">
      <table className="az-table">
        <thead><tr><th>Email</th><th>Ultimo accesso</th><th>Versione</th><th>Sincronizzazione</th><th>Portafoglio</th></tr></thead>
        <tbody>{s.testers.map(t => (
          <tr key={t.email}><td>{t.email}</td><td>{dt(t.last_seen)}</td><td>{t.app_version ?? '—'}</td>
            <td><span className={`az-pill ${t.sync === 'ok' ? 'ok' : 'warn'}`}>{SYNC_LABEL[t.sync]}</span></td>
            <td>{s.portfolio.includes(t.email.toLowerCase()) ? 'Abilitato' : '—'}</td></tr>
        ))}</tbody>
      </table>
      {!s.testers.length && <p className="az-empty">Nessun tester invitato.</p>}
    </div>
  )
}

function Portfolio({ s, onGrant, onRevoke }: { s: ControlState; onGrant: (email: string, reason: string) => boolean; onRevoke: (email: string, reason: string) => boolean }) {
  const [pick, setPick] = useState('')
  const [revoking, setRevoking] = useState<string | null>(null)
  const free = s.testers.filter(t => !s.portfolio.includes(t.email.toLowerCase()))
  if (!portfolioOpen(s)) return <p className="az-msg error">Chiuso finché i primi cinque passi del Rilascio non sono fatti.</p>
  return (
    <>
      <div className="az-card">
        <h3>Abilita un tester</h3>
        <label className="az-field"><span>Tester</span>
          <select value={pick} onChange={e => setPick(e.target.value)}>
            <option value="">Scegli…</option>{free.map(t => <option key={t.email}>{t.email}</option>)}
          </select></label>
        {pick && <Reason label="Abilita" onCancel={() => setPick('')} onOk={r => { const ok = onGrant(pick, r); if (ok) setPick(''); return ok }} />}
      </div>
      <div className="az-table-wrap">
        <table className="az-table">
          <thead><tr><th>Account abilitato</th><th /></tr></thead>
          <tbody>{s.portfolio.map(e => (
            <tr key={e}><td>{e}</td><td>{revoking === e
              ? <Reason label="Revoca" onCancel={() => setRevoking(null)} onOk={r => { const ok = onRevoke(e, r); if (ok) setRevoking(null); return ok }} />
              : <button className="az-btn" onClick={() => setRevoking(e)}>Revoca</button>}</td></tr>
          ))}</tbody>
        </table>
        {!s.portfolio.length && <p className="az-empty">Nessun account abilitato.</p>}
      </div>
    </>
  )
}

function HealthPanel({ h }: { h: Health }) {
  return (
    <>
      <div className="az-stat-grid">
        <Stat n={h.rejected} l="Richieste rifiutate" sub={d(h.day)} />
        <Stat n={h.upgrade_required} l="Devono aggiornare l’app" />
        <Stat n={h.near_limit} l="Vicini al limite giornaliero" />
      </div>
      <div className="az-card"><h3>Perché sono state rifiutate</h3><Bars items={sorted(h.reasons)} /></div>
    </>
  )
}

function Audit({ s }: { s: ControlState }) {
  return (
    <div className="az-table-wrap">
      <table className="az-table">
        <thead><tr><th>Quando</th><th>Chi</th><th>Cosa</th><th>Su</th><th>Motivo</th></tr></thead>
        <tbody>{s.audit.map((a, i) => (
          <tr key={`${a.at}-${i}`}><td>{dt(a.at)}</td><td>{a.who}</td><td>{ACTION_LABEL[a.action]}</td><td>{a.target}</td><td>{a.reason}</td></tr>
        ))}</tbody>
      </table>
      {!s.audit.length && <p className="az-empty">Ancora nessuna azione.</p>}
    </div>
  )
}

// Gli account del database storico passano alla sincronizzazione con revisioni (0031 + 0033) senza perdere niente.
// SQL vero su Postgres (PGlite) e codice vero dell'app nuova (runSync, readRemote, writeRemote, AccountStore).
// L'app vecchia è riprodotta com'è online: legge user_data, unisce con mergeData e riscrive tutto il documento.
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings, emptyInvestments } from '../src/engine'
import { AccountStore } from '../src/store/accountStore'
import { mergeData } from '../src/store/merge'
import { activateScope } from '../src/store/scope'
import type { AppData } from '../src/store/types'
import { readRemote, writeRemote } from '../src/sync/remote'
import { runSync } from '../src/sync/runSync'

const disk = vi.hoisted(() => new Map<string, unknown>())
vi.mock('idb-keyval', () => ({
  get: async (key: string) => structuredClone(disk.get(key)),
  update: async (key: string, fn: (old: unknown) => unknown) => { disk.set(key, structuredClone(fn(structuredClone(disk.get(key))))) },
}))

const DIR = 'supabase/migrations', NEW = '0033_historical_accounts_sync.sql', ALPHA_ONLY = '0032_alpha_clean_start_sync_limits.sql'
const file = (name: string) => readFileSync(`${DIR}/${name}`, 'utf8')
const check = (name: string) => readFileSync(`supabase/checks/${name}`, 'utf8')
type Role = 'anon' | 'authenticated' | 'service_role'

/** Il database storico prima della 0033, con i permessi predefiniti che Supabase dà davvero in produzione. */
async function historical(skip: string[] = []) {
  const db = new PGlite({ extensions: { pgcrypto } })
  await db.exec(readFileSync('tests/db/supabase.sql', 'utf8'))
  await db.exec(`grant usage on schema public, auth, storage to anon, authenticated, service_role;
    alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges for role postgres in schema public grant all on functions to anon, authenticated, service_role;`)
  for (const f of readdirSync(DIR).filter(f => f.endsWith('.sql')).sort()) {
    if (f === NEW || f === ALPHA_ONLY || skip.includes(f)) continue
    try { await db.exec(file(f)) } catch (e) { throw new Error(`${f}: ${(e as Error).message}`) }
  }
  return db
}
async function as<T = Record<string, unknown>>(db: PGlite, role: Role, uid: string | null, sql: string, params: unknown[] = []): Promise<T[]> {
  await db.exec(`set role ${role}; set test.uid = '${uid ?? ''}'; set test.role = '${role}'`)
  try { return (await db.query<T>(sql, params)).rows }
  finally { await db.exec(`reset role; set test.uid = ''; set test.role = ''`) }
}
const one = async <T,>(db: PGlite, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
const user = async (db: PGlite, doc?: unknown) => {
  const id = randomUUID()
  await db.query('insert into auth.users (id, email) values ($1, $2)', [id, `${id}@synthetic.invalid`])
  if (doc) await oldPush(db, id, doc)
  return id
}
const stored = async (db: PGlite, id: string) => (await one<{ data: AppData }>(db, 'select data from public.user_data where user_id = $1', [id]))?.data
const head = (db: PGlite, id: string) => one<{ protected: boolean; revision: string; minimum_protocol: number }>(db,
  'select protected, revision::text, minimum_protocol from qsync_private.heads where user_id = $1', [id])
const ids = (d: AppData | null | undefined) => (d?.transactions ?? []).map(t => t.id).sort()

// ---------- app vecchia ----------
const oldFetch = async (db: PGlite, id: string) => (await as<{ data: AppData }>(db, 'authenticated', id, 'select data from public.user_data where user_id = $1', [id]))[0]?.data ?? null
const oldPush = (db: PGlite, id: string, doc: unknown) => as(db, 'authenticated', id,
  `insert into public.user_data (user_id, data, updated_at) values ($1, $2, now())
   on conflict (user_id) do update set user_id = excluded.user_id, data = excluded.data, updated_at = excluded.updated_at`, [id, JSON.stringify(doc)])
const oldSync = async (db: PGlite, id: string, local: AppData) => {
  const remote = await oldFetch(db, id), merged = remote ? mergeData(local, remote) : local
  await oldPush(db, id, merged)
  return merged
}

// ---------- app nuova ----------
const sbFor = (db: PGlite, id: string) => ({
  rpc: (name: string, args: Record<string, unknown> = {}) => ({
    abortSignal: async () => {
      const keys = Object.keys(args)
      try {
        const rows = await as<{ value: unknown }>(db, 'authenticated', id, `select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as value`, Object.values(args))
        return { data: rows[0].value, error: null, status: 200 }
      } catch (e) {
        const { message, code } = e as { message: string; code?: string }
        return { data: null, error: { message, code: code ?? '', details: null }, status: 409 }
      }
    },
  }),
}) as unknown as SupabaseClient
async function newApp(db: PGlite, id: string, device = 'telefono') {
  const scope = { environment: device, backend: 'storico', kind: 'account' as const, owner: id }
  const storage = new AccountStore(scope); await storage.ready
  const sb = sbFor(db, id)
  let beforeWrite = async () => {}
  return {
    storage, onceBeforeWrite: (f: () => Promise<void>) => { beforeWrite = async () => { beforeWrite = async () => {}; await f() } },
    data: () => storage.getSnapshot().state.data,
    sync: () => runSync({ lease: activateScope(scope), storage, sleep: async () => {}, read: () => readRemote(sb), write: async p => { await beforeWrite(); return writeRemote(sb, p) } }),
    add: async (txId: string) => { storage.dispatch({ type: 'addTx', tx: tx(txId) }); await storage.flush() },
  }
}

const tx = (id: string) => ({ id, amount: 10, category: 'groceries', date: '2026-12-01', description: id, updatedAt: '2026-12-01T10:00:00Z' })
const doc = (...txs: string[]): AppData => ({ version: 1, settings: defaultSettings({ firstMonth: { year: 2026, month: 12 } }), transactions: txs.map(tx) })
/** I formati trovati in produzione: schema 3 o assente, con «recurring» al posto degli eventi. */
const ancient = (schema: 3 | undefined, ...txs: string[]) => {
  const d = structuredClone(doc(...txs)) as unknown as { settings: Record<string, unknown> }
  delete d.settings.events; delete d.settings.schema
  if (schema) d.settings.schema = schema
  d.settings.recurring = []
  return d
}

let db: PGlite, anna: string, v3: string, v0: string
let before: Record<string, string>
beforeAll(async () => {
  db = await historical()
  anna = await user(db, doc('a1', 'a2')); v3 = await user(db, ancient(3, 'b1')); v0 = await user(db, ancient(undefined, 'c1'))
  const all = async () => Object.fromEntries((await db.query<{ user_id: string; t: string }>('select user_id, data::text || updated_at::text t from public.user_data')).rows.map(r => [r.user_id, r.t]))
  before = await all()
  await db.exec(file(NEW))
  expect(await all()).toEqual(before)
}, 60_000)
afterAll(async () => { await db?.close() })
beforeEach(() => disk.clear())

describe('subito dopo la migrazione', () => {
  it('nessun documento cambia e nessun account passa al nuovo sistema da solo', async () => {
    for (const id of [anna, v3, v0]) expect(await head(db, id)).toMatchObject({ protected: false, minimum_protocol: 2 })
    expect((await one<{ n: number }>(db, `select count(*)::int n from information_schema.columns where table_schema = 'qsync_private' and table_name in ('history', 'receipts') and column_name = 'document'`)).n).toBe(0)
    expect((await one<{ ok: boolean }>(db, `select h.document_hash = encode(sha256(convert_to(u.data::text, 'UTF8')), 'hex') ok from qsync_private.history h join public.user_data u using (user_id) where user_id = $1 order by revision desc limit 1`, [anna])).ok).toBe(true)
  })
  it('l’app vecchia continua a leggere e salvare', async () => {
    const id = await user(db, doc('x1'))
    await oldSync(db, id, doc('x2'))
    expect(ids(await stored(db, id))).toEqual(['x1', 'x2'])
    expect((await head(db, id)).protected).toBe(false)
  })
  it('l’app nuova che legge soltanto non chiude fuori quella vecchia', async () => {
    const id = await user(db, doc('x1')), app = await newApp(db, id)
    expect(await app.sync()).toBe('ok')
    expect(ids(app.data())).toEqual(['x1'])
    await oldSync(db, id, doc('x2'))
    expect(await app.sync()).toBe('ok')
    expect(ids(app.data())).toEqual(['x1', 'x2'])
  })
})

describe('primo salvataggio dalla nuova app', () => {
  it('protegge l’account, tiene la copia di prima e ferma l’app vecchia senza toccare i dati', async () => {
    const app = await newApp(db, anna)
    await app.sync(); await app.add('nuovo')
    expect(await app.sync()).toBe('ok')
    expect((await head(db, anna)).protected).toBe(true)
    expect(ids(await stored(db, anna))).toEqual(['a1', 'a2', 'nuovo'])
    const copy = await one<{ document: AppData }>(db, 'select document from qsync_private.legacy_copies where user_id = $1', [anna])
    expect(ids(copy.document)).toEqual(['a1', 'a2'])
    await expect(oldSync(db, anna, doc('vecchio'))).rejects.toThrow(/QSYNC_UPGRADE_REQUIRED/)
    await expect(as(db, 'authenticated', anna, 'delete from public.user_data where user_id = $1', [anna])).rejects.toThrow(/QSYNC_UPGRADE_REQUIRED/)
    expect(ids(await oldFetch(db, anna))).toEqual(['a1', 'a2', 'nuovo'])     // l'app vecchia vede ancora tutto
    await app.add('ancora'); await app.sync()
    expect(ids((await one<{ document: AppData }>(db, 'select document from qsync_private.legacy_copies where user_id = $1', [anna])).document)).toEqual(['a1', 'a2'])
  })
  it('un salvataggio dell’app vecchia arrivato in mezzo non si perde', async () => {
    const id = await user(db, doc('x1')), app = await newApp(db, id)
    await app.sync(); await app.add('nuovo')
    app.onceBeforeWrite(async () => { await oldSync(db, id, doc('vecchio')) })
    expect(await app.sync()).toBe('ok')
    expect(ids(await stored(db, id))).toEqual(['nuovo', 'vecchio', 'x1'])
    expect(ids(app.data())).toEqual(['nuovo', 'vecchio', 'x1'])
  })
  it('i formati antichi (schema 3 o assente) si aprono, si aggiornano e si salvano', async () => {
    for (const [id, first] of [[v3, 'b1'], [v0, 'c1']] as const) {
      const app = await newApp(db, id)
      await app.sync(); await app.add('nuovo')
      expect(await app.sync()).toBe('ok')
      expect(ids(await stored(db, id))).toEqual([first, 'nuovo'].sort())
      expect((await stored(db, id)).settings.schema).toBe(5)
    }
  })
  it('due telefoni nuovi si uniscono', async () => {
    const id = await user(db, doc('x1')), a = await newApp(db, id, 'uno'), b = await newApp(db, id, 'due')
    await a.sync(); await b.sync(); await a.add('da-uno'); await b.add('da-due')
    expect(await a.sync()).toBe('ok'); expect(await b.sync()).toBe('ok'); expect(await a.sync()).toBe('ok')
    expect(ids(a.data())).toEqual(['da-due', 'da-uno', 'x1']); expect(ids(b.data())).toEqual(ids(a.data()))
  })
  it('una scrittura rifiutata o in conflitto non protegge l’account', async () => {
    const id = await user(db, doc('x1')), sb = sbFor(db, id), { createOperationId } = await import('../src/sync/protocol')
    const bad = { ...doc(), transactions: [tx('doppio'), tx('doppio')] } as AppData
    await expect(writeRemote(sb, { id: createOperationId(), expected: '2', document: bad, localAtStart: null })).rejects.toThrow()
    expect(await writeRemote(sb, { id: createOperationId(), expected: '0', document: doc('altro'), localAtStart: null })).toMatchObject({ status: 'conflict' })
    expect((await head(db, id)).protected).toBe(false)
    expect(ids(await stored(db, id))).toEqual(['x1'])
  })
})

describe('account nuovi, permessi ed eliminazione', () => {
  it('un account creato dopo funziona sia dalla vecchia sia dalla nuova app', async () => {
    const old = await user(db); await oldSync(db, old, doc('primo'))
    expect(ids(await stored(db, old))).toEqual(['primo'])
    const fresh = await user(db), app = await newApp(db, fresh)
    expect(await app.sync()).toBe('ok')
    app.storage.dispatch({ type: 'replace', data: doc('primo') }); await app.storage.flush()
    expect(await app.sync()).toBe('ok')
    expect(ids(await stored(db, fresh))).toEqual(['primo'])
    expect((await one<{ n: number }>(db, 'select count(*)::int n from qsync_private.legacy_copies where user_id = $1', [fresh])).n).toBe(0)
  })
  it('ognuno vede e scrive solo il suo, e la parte privata resta chiusa', async () => {
    const a = await user(db, doc('di-a')), b = await user(db, doc('di-b'))
    expect(ids((await readRemote(sbFor(db, b))).document)).toEqual(['di-b'])
    expect(await oldFetch(db, b).then(ids)).toEqual(['di-b'])
    expect(await as(db, 'authenticated', b, 'select 1 from public.user_data where user_id = $1', [a])).toEqual([])
    await expect(as(db, 'authenticated', b, `insert into public.user_data (user_id, data) values ($1, '{}')`, [await user(db)])).rejects.toThrow()
    for (const t of ['heads', 'history', 'receipts', 'daily_usage', 'policy', 'legacy_copies', 'portfolio_writer_context'])
      for (const r of ['anon', 'authenticated', 'service_role'] as const) await expect(as(db, r, b, `select 1 from qsync_private.${t}`), `${r} ${t}`).rejects.toThrow(/permission denied/)
    for (const f of ['qsync_read()', `qsync_write_v2('0', gen_random_uuid(), '{}')`, `qsync_write_portfolio_v1('0', gen_random_uuid(), '{}')`])
      for (const r of ['anon', 'service_role'] as const) await expect(as(db, r, null, `select public.${f}`), `${r} ${f}`).rejects.toThrow(/permission denied/)
    for (const f of ['qsync_activate()', `qsync_write('0', gen_random_uuid(), '{}')`]) await expect(as(db, 'authenticated', b, `select public.${f}`), f).rejects.toThrow(/permission denied/)
  })
  it('eliminare l’account cancella anche revisioni, ricevute e copia di prima', async () => {
    const id = await user(db, doc('x1')), app = await newApp(db, id)
    await app.sync(); await app.add('nuovo'); await app.sync()
    await as(db, 'authenticated', id, 'select public.delete_my_account()')
    for (const t of ['public.user_data', 'qsync_private.heads', 'qsync_private.history', 'qsync_private.receipts', 'qsync_private.daily_usage', 'qsync_private.legacy_copies'])
      expect((await one<{ n: number }>(db, `select count(*)::int n from ${t} where user_id = $1`, [id])).n, t).toBe(0)
  })
})

describe('investimenti', () => {
  const ledger = (units = 10): AppData => ({ ...doc('x1'), investments: { ...emptyInvestments(), ledgerSchema: 1,
    holdings: [{ id: 'h', name: 'ETF', units, avgPrice: 100, tradeLedgerVersion: 1, opening: { units, cost: units * 100 }, trades: [] }] } })
  it('restano modificabili per tutti gli account, senza elenco di abilitati', async () => {
    const id = await user(db, doc('x1')), app = await newApp(db, id)
    await app.sync()
    app.storage.dispatch({ type: 'replace', data: ledger() }); await app.storage.flush()
    expect(await app.sync()).toBe('ok')
    expect((await stored(db, id)).investments?.ledgerSchema).toBe(1)
    await app.add('dopo'); expect(await app.sync()).toBe('ok')
  })
  it('chi scrive senza conoscere il registro non può cancellarlo', async () => {
    const id = await user(db, doc('x1')), sb = sbFor(db, id), { createOperationId } = await import('../src/sync/protocol')
    const start = (await readRemote(sb)).revision
    const { revision } = await writeRemote(sb, { id: createOperationId(), expected: start, document: ledger(), localAtStart: null })
    await expect(writeRemote(sb, { id: createOperationId(), expected: revision, document: doc('x1'), localAtStart: null })).rejects.toThrow(/PORTFOLIO/)
    expect((await stored(db, id)).investments?.ledgerSchema).toBe(1)
  })
})

describe('quando la migrazione si rifiuta, non lascia niente a metà', () => {
  const untouched = async (target: PGlite) => {
    await target.exec('rollback')
    expect((await one<{ f: string | null }>(target, `select to_regprocedure('public.qsync_write_v2(text,uuid,text)')::text f`)).f).toBeNull()
  }
  it('senza la 0031', async () => {
    const t = await historical(['0031_revisioned_sync.sql'])
    await expect(t.exec(file(NEW))).rejects.toThrow(/QSYNC_HISTORICAL_PREREQUISITE/); await untouched(t); await t.close()
  }, 30_000)
  it('con un documento che la nuova app non potrebbe più salvare', async () => {
    const t = await historical(), id = await user(t, { ...doc(), transactions: [tx('doppio'), tx('doppio')] })
    await expect(t.exec(file(NEW))).rejects.toThrow(/QSYNC_HISTORICAL_INCOMPATIBLE/); await untouched(t)
    await oldPush(t, id, doc('ancora-attiva')); expect(ids(await stored(t, id))).toEqual(['ancora-attiva']); await t.close()
  }, 30_000)
  it('la seconda volta', async () => {
    const t = await historical(); await t.exec(file(NEW))
    await expect(t.exec(file(NEW))).rejects.toThrow(/QSYNC_HISTORICAL_ALREADY_PRESENT/); await t.close()
  }, 30_000)
  it('sul database Alpha', async () => {
    const t = await historical(); await t.exec(file(ALPHA_ONLY))
    await expect(t.exec(file(NEW))).rejects.toThrow(/QSYNC_HISTORICAL_ALREADY_PRESENT/); await t.close()
  }, 30_000)
})

describe('controlli e uscita di emergenza', () => {
  it('i controlli prima e dopo passano, e quello dopo si accorge di un permesso di troppo', async () => {
    const t = await historical(); await user(t, doc('x1'))
    await t.exec(check('0033_historical_preflight.sql')); await t.exec(file(NEW)); await t.exec(check('0033_historical_verify.sql'))
    await t.exec('grant select on qsync_private.heads to authenticated')
    await expect(t.exec(check('0033_historical_verify.sql'))).rejects.toThrow(/QSYNC_CHECK_FAILED/); await t.close()
  }, 30_000)
  it('se si torna alla vecchia app, gli account si riaprono e i dati nuovi restano', async () => {
    const id = await user(db, doc('x1')), app = await newApp(db, id)
    await app.sync(); await app.add('nuovo'); await app.sync()
    await db.exec(check('0033_historical_reopen.sql'))
    await oldSync(db, id, doc('vecchio'))
    expect(ids(await stored(db, id))).toEqual(['nuovo', 'vecchio', 'x1'])
    await app.add('di-nuovo'); expect(await app.sync()).toBe('ok')
    expect(ids(await stored(db, id))).toEqual(['di-nuovo', 'nuovo', 'vecchio', 'x1'])
    expect((await head(db, id)).protected).toBe(true)
  })
  it('la riapertura lascia chiuso chi ha il registro degli investimenti, che la vecchia app rovinerebbe', async () => {
    const id = await user(db, doc('x1')), app = await newApp(db, id)
    await app.sync()
    app.storage.dispatch({ type: 'replace', data: { ...doc('x1'), investments: { ...emptyInvestments(), ledgerSchema: 1 } } }); await app.storage.flush()
    expect(await app.sync()).toBe('ok')
    await db.exec(check('0033_historical_reopen.sql'))
    expect((await head(db, id)).protected).toBe(true)
    await expect(oldSync(db, id, doc('vecchio'))).rejects.toThrow()
  })
  it('la copia di prima si cancella dopo 90 giorni, non prima', async () => {
    const id = await user(db, doc('x1')), app = await newApp(db, id)
    await app.sync(); await app.add('nuovo'); await app.sync()
    const left = async (days: number) => {
      await db.query(`update qsync_private.legacy_copies set saved_at = now() - make_interval(days => $2) where user_id = $1`, [id, days])
      await db.query('select qsync_private.prune_user($1)', [id])
      return (await one<{ n: number }>(db, 'select count(*)::int n from qsync_private.legacy_copies where user_id = $1', [id])).n
    }
    expect(await left(89)).toBe(1); expect(await left(91)).toBe(0)
    expect(ids(await stored(db, id))).toEqual(['nuovo', 'x1'])
  })
})

it('le parti in comune con l’Alpha sono identiche', async () => {
  const src = async (t: PGlite) => Object.fromEntries((await t.query<{ f: string; s: string }>(`select proname f, prosrc s from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'qsync_private' and proname in ('document_stats', 'validate_document', 'after_write', 'before_write', 'guard_owner', 'contains_portfolio_ledger_markers', 'guard_portfolio_write')`)).rows.map(r => [r.f, r.s.replace(/\s+/g, ' ')]))
  const alpha = await historical(); await alpha.exec(file(ALPHA_ONLY))
  const seven = readFileSync('supabase/alpha-clean-start/supabase/migrations/20261205000700_portfolio_ledger_writer_compat.sql', 'utf8')
  const body = (name: string) => new RegExp(`function qsync_private\\.${name}\\([^)]*\\)[\\s\\S]*?as \\$\\$([\\s\\S]*?)\\$\\$`).exec(seven)![1].replace(/\s+/g, ' ')
  expect(await src(db)).toEqual({ ...await src(alpha), contains_portfolio_ledger_markers: body('contains_portfolio_ledger_markers'), guard_portfolio_write: body('guard_portfolio_write') })
  await alpha.close()
}, 30_000)

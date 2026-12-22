// Collaudo degli account storici su un PostgreSQL locale già migrato: codice vero dell'app nuova e dell'app online oggi.
// Lo avvia collaudo.sh. NON stampa mai dati: solo il numero progressivo dell'account, il nome della prova e l'esito.
import type { SupabaseClient } from '@supabase/supabase-js'
import { execFileSync } from 'node:child_process'
import { computeMonth, computeYears, defaultSettings, emptyInvestments, position, recordTrade, type Holding, type MonthResult } from '../../src/engine'
import { AccountStore } from '../../src/store/accountStore'
import { migrate } from '../../src/store/migrate'
import { legacyCopies, recoverLegacy } from '../../src/store/persist'
import { activateScope } from '../../src/store/scope'
import type { AppData } from '../../src/store/types'
import { createOperationId, equal } from '../../src/sync/protocol'
import { readRemote, writeRemote } from '../../src/sync/remote'
import { runSync } from '../../src/sync/runSync'
import { disk } from './idb'
// eslint-disable-next-line -- costruito da collaudo.sh dal codice di main
import * as old from 'vecchia-app'

// ---------- database ----------
const PSQL = process.env.PSQL!
const quote = (v: unknown) => `'${String(v).replaceAll("'", "''")}'`
function psql(sql: string): string {
  try { return execFileSync(PSQL, ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-f', '-'], { input: sql, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['pipe', 'pipe', 'pipe'] }).trim() }
  catch (e) {
    // dell'errore si tiene solo il codice: il testo di Postgres può contenere i dati della riga
    const text = String((e as { stderr?: string }).stderr ?? '')
    throw Object.assign(Error(/QSYNC_[A-Z_]+/.exec(text)?.[0] ?? (/permission denied/.test(text) ? 'permesso negato' : 'errore del database')), { code: 'P0001' })
  }
}
const user = (id: string, sql: string) => psql(`set standard_conforming_strings = on; set role authenticated; set request.jwt.claim.sub = ${quote(id)}; set request.jwt.claim.role = 'authenticated';
  set request.jwt.claims = ${quote(JSON.stringify({ sub: id, role: 'authenticated' }))};\n${sql}`)
const json = <T,>(text: string) => (text ? JSON.parse(text) : null) as T
const stored = (id: string) => json<AppData>(psql(`select data from public.user_data where user_id = ${quote(id)}`))!
const head = (id: string) => json<{ protected: boolean; revision: number; portfolio_schema: number }>(psql(`select row_to_json(h) from qsync_private.heads h where user_id = ${quote(id)}`))!

// ---------- app online oggi ----------
const oldRead = (id: string) => json<AppData>(user(id, `select data from public.user_data where user_id = ${quote(id)}`))
const oldPush = (id: string, d: unknown) => user(id, `insert into public.user_data (user_id, data, updated_at) values (${quote(id)}, ${quote(JSON.stringify(d))}, now())
  on conflict (user_id) do update set user_id = excluded.user_id, data = excluded.data, updated_at = excluded.updated_at;`)
/** Quello che fa SyncProvider di main: scarica, unisce, riscrive tutto il documento. */
function oldSync(id: string, local: AppData): AppData {
  const remote = oldRead(id), merged = (remote ? old.mergeData(local as never, remote as never) : local) as unknown as AppData
  oldPush(id, merged)
  return merged
}
const oldAdd = (d: AppData, txId: string) => (old.reducer(old.reducer({ loaded: false, data: null }, { type: 'load', data: d as never }), { type: 'addTx', tx: tx(txId) as never }) as { data: unknown }).data as AppData

// ---------- app nuova ----------
const sbFor = (id: string) => ({
  rpc: (name: string, args: Record<string, unknown> = {}) => ({
    abortSignal: async () => {
      try { return { data: json(user(id, `select public.${name}(${Object.entries(args).map(([k, v]) => `${k} => ${quote(v)}`).join(', ')});`)), error: null, status: 200 } }
      catch (e) { return { data: null, error: { message: (e as Error).message, code: 'P0001', details: null }, status: 409 } }
    },
  }),
}) as unknown as SupabaseClient
async function device(id: string, name: string) {
  const scope = { environment: name, backend: 'storico', kind: 'account' as const, owner: id }
  const storage = new AccountStore(scope); await storage.ready
  const sb = sbFor(id)
  return {
    storage, data: () => storage.getSnapshot().state.data!,
    sync: () => runSync({ lease: activateScope(scope), storage, sleep: async () => {}, read: () => readRemote(sb), write: p => writeRemote(sb, p) }),
    add: async (txId: string) => { storage.dispatch({ type: 'addTx', tx: tx(txId) }); await storage.flush() },
    invest: async (h: Holding[]) => { storage.dispatch({ type: 'setInvestments', investments: { ...(storage.getSnapshot().state.data!.investments ?? emptyInvestments()), holdings: h } }); await storage.flush() },
  }
}

// ---------- confronti ----------
const today = new Date().toISOString().slice(0, 10)
const yesterday = new Date(Date.now() - 864e5).toISOString().slice(0, 10)
const tx = (id: string) => ({ id, amount: 1, category: 'groceries', date: today, description: 'collaudo', updatedAt: new Date().toISOString() })
const times = (d: AppData | null, id: string) => (d?.transactions ?? []).filter(t => t.id === id).length
/** Tutto quello che c'era prima c'è ancora, identico (le sole aggiunte ammesse sono quelle del collaudo). */
function keeps(before: AppData, now: AppData) {
  const was = migrate(structuredClone(before))!, byId = new Map(now.transactions.map(t => [t.id, t]))
  const rest = (d: AppData) => { const { transactions: _t, activity: _a, settings: { firstMonth: _f, ...settings }, investments: _i, investmentsUpdatedAt: _u, ...x } = d
    return { ...x, settings, inbox: x.inbox ?? [], importDone: x.importDone ?? {}, payday: x.payday ?? {}, deleted: x.deleted ?? {} } }
  const same = (a: unknown, b: unknown) => equal(a, b)
  return was.transactions.every(t => same(byId.get(t.id), t)) && now.transactions.length - was.transactions.length === now.transactions.filter(t => t.id.startsWith('collaudo-')).length
    && same(rest(was), rest(now)) && (was.activity ?? []).every(day => now.activity?.includes(day))
}
/** Entrate, spese, risparmi e avanzo identici al decimillesimo; ogni parte entro un centesimo (la nuova app arrotonda le quote). */
function sameSums(d: AppData): 'uguali' | 'entro un centesimo' | null {
  const before = old.reducer({ loaded: false, data: null }, { type: 'load', data: structuredClone(d) as never }).data as unknown as AppData, now = migrate(structuredClone(d))!
  const first = now.settings.firstMonth, [y, m] = today.split('-').map(Number)
  let cents = false
  const near = (a: number, b: number, max: number) => Math.abs(a - b) <= max
  for (let i = first.year * 12 + first.month - 1; i <= y * 12 + m - 1 + 1; i++) {
    const ym = { year: Math.floor(i / 12), month: i % 12 + 1 }
    const a = old.computeMonth(ym as never, before.transactions as never, before.settings as never, today) as unknown as MonthResult, b = computeMonth(ym, now.transactions, now.settings, today)
    for (const k of ['income', 'spent', 'saved', 'leftOver', 'paidFirst'] as const) if (!near(a[k], b[k], 0.0001)) return null
    if (a.transactions.length !== b.transactions.length || a.buckets.length !== b.buckets.length) return null
    for (const [n, r] of a.buckets.entries()) {
      if (r.bucket.id !== b.buckets[n].bucket.id || !near(r.remaining, b.buckets[n].remaining, 0.0101)) return null
      if (!near(r.remaining, b.buckets[n].remaining, 0.0001)) cents = true
    }
  }
  if (old.computeYears(before.transactions as never, before.settings as never, today).length !== computeYears(now.transactions, now.settings, today).length) return null
  return cents ? 'entro un centesimo' : 'uguali'
}

// ---------- prove ----------
let failed = 0
const totals = new Map<string, number>()
async function check(account: number, name: string, run: () => unknown) {
  let ok = false, why = ''
  try { ok = await run() === true } catch (e) { why = ` (${/^(QSYNC_[A-Z_]+|permesso negato|errore del database)$/.exec((e as Error).message)?.[0] ?? (e as Error).name})` }
  if (ok) totals.set(name, (totals.get(name) ?? 0) + 1)
  else { failed++; console.log(`  ✗ account ${account}: ${name}${why}`) }
}
const refused = (run: () => unknown) => { try { run(); return false } catch (e) { return /QSYNC_UPGRADE_REQUIRED|QSYNC_PORTFOLIO/.test((e as Error).message) } }
// tre momenti: 1 dopo la migrazione · 2 dopo la prima riapertura alla vecchia app · 3 dopo la seconda. Più processi insieme, account diversi.
const stage = Number(process.env.FASE), only = Number(process.env.ACCOUNT ?? -1)

const ids = psql('select user_id from prova.prima order by user_id').split('\n').filter(Boolean)
for (const [index, id] of ids.entries()) {
  if (only >= 0 && index !== only) continue
  const n = index + 1, before = json<AppData>(psql(`select data from prova.prima where user_id = ${quote(id)}`))!
  const T = (x: string) => `collaudo-${x}`
  disk.clear()
  if (stage === 1) {
  let sums: string | null = null
  await check(n, 'i conti della nuova app coincidono con quelli di oggi', () => { sums = sameSums(before); return sums !== null })
  if (sums) totals.set(`  di cui ${sums}`, (totals.get(`  di cui ${sums}`) ?? 0) + 1)
  await check(n, 'vede solo i propri dati', () => user(id, 'select count(*) from public.user_data') === '1')

  const a = await device(id, 'uno'), b = await device(id, 'due')
  await check(n, 'la nuova app apre i dati senza modificarli e senza chiudere la vecchia', async () =>
    // «pending»: dati in un formato vecchio, già aggiornati sul telefono e da salvare al giro dopo
    ['ok', before.settings.schema === 5 ? 'ok' : 'pending'].includes(await a.sync()) && keeps(before, a.data()) && equal(stored(id), before) && !head(id).protected)
  let oldPhone = structuredClone(before)
  await check(n, 'la vecchia app salva ancora e la nuova lo riceve', async () => {
    oldPhone = oldSync(id, oldAdd(oldPhone, T('vecchia')))
    return await a.sync() === 'ok' && await b.sync() === 'ok' && times(a.data(), T('vecchia')) === 1 && keeps(before, a.data())
  })
  const switching = stored(id)
  // due telefoni offline: ognuno segna spese, uno si chiude e si riapre offline, poi tornano in rete
  await a.add(T('uno-1')); await a.add(T('uno-2')); await b.add(T('due-1'))
  let a2 = a
  await check(n, 'offline: dopo la riapertura le spese non inviate ci sono ancora', async () => { a2 = await device(id, 'uno'); return times(a2.data(), T('uno-1')) === 1 && times(a2.data(), T('uno-2')) === 1 })
  await check(n, 'offline: tornati in rete, i due telefoni si uniscono senza perdite né doppioni', async () => {
    if (await a2.sync() !== 'ok' || await b.sync() !== 'ok' || await a2.sync() !== 'ok') return false
    return [a2.data(), b.data(), stored(id)].every(d => ['vecchia', 'uno-1', 'uno-2', 'due-1'].every(x => times(d, T(x)) === 1) && keeps(before, d))
  })
  await check(n, 'al primo salvataggio la copia di prima è identica al documento', () =>
    equal(json(psql(`select document from qsync_private.legacy_copies where user_id = ${quote(id)}`)), switching) && head(id).protected)
  await check(n, 'da lì la vecchia app legge ma non può sovrascrivere', () => {
    const now = stored(id)
    return refused(() => oldPush(id, oldPhone)) && equal(stored(id), now) && equal(oldRead(id), now)
  })
  await check(n, 'le modifiche mai inviate dalla vecchia app si ritrovano nella copia locale', async () => {
    disk.clear()
    const unsent = oldAdd(oldPhone, T('mai-inviata')); disk.set('quadriamo.data.v1', structuredClone(unsent))
    const phone = await device(id, 'aggiornato'), copies = await legacyCopies()
    return copies.length === 1 && equal(await recoverLegacy(copies[0].id), unsent) && await phone.sync() === 'ok'
      && equal(disk.get('quadriamo.data.v1'), unsent) && times(phone.data(), T('mai-inviata')) === 0 && keeps(before, phone.data())
  })
  }
  if (stage === 2) {
  await check(n, 'ritorno alla vecchia app: si riapre, salva e non perde niente', async () => {
    if (head(id).protected) return false
    const back = oldSync(id, oldAdd(oldRead(id)!, T('ritorno')))
    const phone = await device(id, 'aggiornato')
    return keeps(before, back) && ['uno-1', 'due-1', 'ritorno'].every(x => times(stored(id), T(x)) === 1) && await phone.sync() === 'ok' && times(phone.data(), T('ritorno')) === 1
  })
  await check(n, 'investimenti: acquisto, vendita e due telefoni insieme', async () => {
    const p = await device(id, 'inv-uno'), q = await device(id, 'inv-due')
    await p.sync()
    const mine = p.data().investments?.holdings ?? [], values = mine.map(h => position(h))
    const fresh: Holding = { id: 'collaudo-etf', name: 'collaudo', units: 0, avgPrice: null } as unknown as Holding
    await p.invest([...mine, recordTrade(fresh, { id: 'c1', date: '2026-01-02', units: 10, price: 100 })])
    if (await p.sync() !== 'ok' || await q.sync() !== 'ok') return false
    const trade = (d: AppData, t: { id: string; units: number; price: number; date: string }) => d.investments!.holdings.map(h => h.id === 'collaudo-etf' ? recordTrade(h, t) : h)
    await p.invest(trade(p.data(), { id: 'c2', date: yesterday, units: -4, price: 120 })); await q.invest(trade(q.data(), { id: 'c3', date: today, units: 2, price: 100 }))
    if (await p.sync() !== 'ok' || await q.sync() !== 'ok' || await p.sync() !== 'ok') return false
    const all = stored(id).investments!.holdings, h = all.find(x => x.id === 'collaudo-etf')!, pos = position(h)
    return h.trades!.length === 3 && pos.units === 8 && Math.abs(pos.realized - 80) < 0.001 && equal(p.data(), q.data())
      && mine.every((x, i) => equal(position(all.find(y => y.id === x.id)!), values[i])) && keeps(before, stored(id))
  })
  await check(n, 'investimenti: acquisto e vendita dello stesso giorno da due telefoni: l’ordine si chiede, non si indovina', async () => {
    const p = await device(id, 'inv-uno'), q = await device(id, 'inv-due'); await p.sync(); await q.sync()
    const add = (d: AppData, t: string, units: number) => d.investments!.holdings.map(h => h.id === 'collaudo-etf' ? recordTrade(h, { id: t, date: today, units, price: 100 }) : h)
    await p.invest(add(p.data(), 'c4', 1)); await q.invest(add(q.data(), 'c5', -1))
    if (await p.sync() !== 'ok' || await q.sync() !== 'conflict') return false
    const c = q.storage.getSnapshot().cloud!.conflict!, trades = (d: AppData | null) => d!.investments!.holdings.find(h => h.id === 'collaudo-etf')!.trades!.map(t => t.id)
    return c.paths.every(x => x.endsWith('/trades')) && trades(c.local).includes('c5') && trades(c.remote.document).includes('c4') && trades(stored(id)).includes('c4')
  })
  }
  if (stage === 3) {
  await check(n, 'investimenti: la vecchia app resta in sola lettura anche dopo la riapertura', () => {
    const now = stored(id)
    return head(id).protected && refused(() => oldPush(id, oldRead(id))) && equal(stored(id), now)
  })
  await check(n, 'la stessa operazione inviata due volte vale una volta sola', async () => {
    const sb = sbFor(id), start = await readRemote(sb), document = { ...start.document!, transactions: [...start.document!.transactions, tx(T('doppia'))] }
    const p = { id: createOperationId(), expected: start.revision, document, localAtStart: null }
    const first = await writeRemote(sb, p), second = await writeRemote(sb, p)
    return first.status === 'applied' && second.replay && second.revision === first.revision && times(stored(id), T('doppia')) === 1
  })
  }
}
if (stage === 3 && only <= 0) await check(0, 'un account nuovo parte da zero', async () => {
  const id = crypto.randomUUID(); disk.clear(); psql(`insert into auth.users(id) values (${quote(id)})`)
  const p = await device(id, 'nuovo'); await p.sync()
  p.storage.dispatch({ type: 'replace', data: { version: 1, settings: defaultSettings({ firstMonth: { year: 2026, month: 12 } }), transactions: [] } }); await p.storage.flush()
  const ok = await p.sync() === 'ok' && !!stored(id)
  user(id, 'select public.delete_my_account();')
  return ok && psql(`select (select count(*) from public.user_data where user_id = ${quote(id)}) + (select count(*) from qsync_private.heads where user_id = ${quote(id)}) + (select count(*) from auth.users where id = ${quote(id)})`) === '0'
})
for (const [name, count] of totals) for (let i = 0; i < count; i++) console.log(`OK ${name}`)
process.exit(failed || !ids.length ? 1 : 0)

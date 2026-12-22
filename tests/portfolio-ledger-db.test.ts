// Contratto SQL Alpha eseguito su PostgreSQL 17 WASM (PGlite), isolato e senza rete.
// Auth/Storage/Cron sono shim locali; le migration Data API e le RPC sono SQL reali.
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { readdirSync, readFileSync } from 'node:fs'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { createOperationId } from '../src/sync/protocol'

const MIGRATIONS = 'supabase/alpha-clean-start/supabase/migrations'
const A = '50000000-0000-4000-8000-00000000000a'
const B = '50000000-0000-4000-8000-00000000000b'
const C = '50000000-0000-4000-8000-00000000000c'
const D = '50000000-0000-4000-8000-00000000000d'
const MISSING = '50000000-0000-4000-8000-00000000000e'
let db: PGlite

async function applyThroughSix(target: PGlite) {
  await target.exec(readFileSync('tests/db/supabase.sql', 'utf8'))
  await target.exec('create role authenticator')
  // Supabase's pre-existing Storage schema and ACL are not project migration side effects.
  await target.exec('grant usage on schema storage to anon,authenticated; grant select on storage.buckets to anon,authenticated; grant select,insert,update,delete on storage.objects to anon,authenticated')
  const files = readdirSync(MIGRATIONS).filter(f => f.endsWith('.sql') && !f.startsWith('20261205')).sort()
  for (const file of files) {
    let sql = readFileSync(`${MIGRATIONS}/${file}`, 'utf8')
    // PGlite does not ship pg_cron. Keep Alpha's SQL scheduler shim from tests/db/supabase.sql.
    sql = sql.replace(/^create extension if not exists pg_cron with schema extensions;\s*$/m, '')
    // Supabase Storage enables RLS on both catalog tables before project migrations run.
    if (file.startsWith('202610200006')) await target.exec('alter table storage.buckets enable row level security')
    try { await target.exec(sql) } catch (e) { throw new Error(`${file}: ${(e as Error).message}`) }
  }
}

async function asA(role: 'authenticated' | 'anon', uid: string | null, sql: string) {
  await db.exec(`set role ${role}; set test.uid='${uid ?? ''}'; set test.role='${role}'`)
  try { return await db.query<Record<string, unknown>>(sql) }
  catch (e) { return String((e as Error).message) }
  finally { await db.exec("reset role; set test.uid=''; set test.role=''") }
}

const quote = (value: string) => value.replaceAll("'", "''")
const legacyDocument = (): any => ({ version: 1, settings: { schema: 5, buckets: [], categories: [], events: [] }, transactions: [],
  investments: { holdings: [{ id: 'h', name: 'ETF', units: 10, avgPrice: 100, manualPrice: 100, prices: [] }],
    deposits: [{ id: 'deposit-1', name: 'Conto', amount: 1000, yearlyRate: 0.03, start: '2026-01-01' }],
    pac: { monthly: 100, yearlyReturn: 0.06, years: 10 }, portfolioValues: {} } })
const write = async (uid: string, rpc: 'qsync_write_v2' | 'qsync_write_portfolio_v1', expected: string,
  document: unknown, operation = createOperationId()) => {
  const result = await asA('authenticated', uid,
    `select public.${rpc}('${expected}','${operation}','${quote(JSON.stringify(document))}') as value`)
  if (typeof result === 'string') throw new Error(result)
  return { value: result.rows[0].value as Record<string, unknown>, operation }
}
const read = async (uid: string) => {
  const result = await asA('authenticated', uid, 'select public.qsync_read() as value')
  if (typeof result === 'string') throw new Error(result)
  return result.rows[0].value as Record<string, unknown>
}
const admitPortfolio = async (uid: string) => {
  const result = await asA('authenticated', uid,
    `select public.alpha_admit_request('rpc/qsync_write_portfolio_v1','${'a'.repeat(64)}') as value`)
  if (typeof result === 'string') throw new Error(result)
  return result.rows[0].value as Record<string, unknown>
}

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } })
  await applyThroughSix(db)
  await db.exec(`insert into auth.users(id,email) values ('${A}','a@synthetic.invalid'),('${B}','b@synthetic.invalid'),
    ('${C}','c@synthetic.invalid')`)
}, 60_000)
afterAll(async () => { await db?.close() })

it('enforces legacy/new writer compatibility, CAS, receipt replay, ownership and gateway contracts', async () => {
  const engine = await db.query<{ version: string }>('select version()')
  expect(engine.rows[0].version).toMatch(/PostgreSQL 17/)
  const a0 = legacyDocument(), a1 = structuredClone(a0)
  a1.investments.holdings[0].manualPrice = 105
  a1.investments.pac.monthly = 125
  const b0 = legacyDocument()
  const c0 = structuredClone(b0)
  c0.investments.ledgerSchema = '1' // imported malformed marker: preserve and fail closed
  c0.investments.holdings[0] = { ...c0.investments.holdings[0], tradeLedgerVersion: 1,
    opening: { units: 10, cost: 1000 }, trades: [], deletedTrades: {} }

  expect((await read(A)).portfolioSchema).toBeUndefined()
  expect((await write(A, 'qsync_write_v2', '0', a0)).value).toMatchObject({ status: 'applied', revision: '1' })
  expect((await write(A, 'qsync_write_v2', '1', a1)).value).toMatchObject({ status: 'applied', revision: '2' })
  expect((await write(B, 'qsync_write_v2', '0', b0)).value).toMatchObject({ status: 'applied', revision: '1' })
  expect((await write(C, 'qsync_write_v2', '0', c0)).value).toMatchObject({ status: 'applied', revision: '1' })

  // Migration 007 installs guards and an empty private allowlist in one transaction.
  await db.exec(readFileSync(`${MIGRATIONS}/20261205000700_portfolio_ledger_writer_compat.sql`, 'utf8'))
  expect(await read(A)).toMatchObject({ revision: '2', document: a1 })
  expect((await read(A)).portfolioSchema).toBeUndefined()
  expect((await read(B)).portfolioSchema).toBeUndefined()
  expect((await read(C)).portfolioSchema).toBeUndefined()
  expect((await db.query<{ portfolio_schema: number }>(`select portfolio_schema from qsync_private.heads where user_id='${A}'`)).rows[0].portfolio_schema).toBe(0)
  expect((await db.query<{ portfolio_schema: number }>(`select portfolio_schema from qsync_private.heads where user_id='${C}'`)).rows[0].portfolio_schema).toBe(1)
  expect((await read(C)).document).toEqual(c0)
  const writerDefinition = (await db.query<{ definition: string }>(`select pg_get_functiondef('public.qsync_write_portfolio_v1(text,uuid,text)'::regprocedure) definition`)).rows[0].definition.toLowerCase()
  expect(writerDefinition.indexOf('for update')).toBeLessThan(writerDefinition.indexOf('insert into qsync_private.portfolio_writer_context'))
  expect(writerDefinition.indexOf('portfolio_accounts')).toBeGreaterThan(-1)
  expect(writerDefinition.indexOf('portfolio_accounts')).toBeLessThan(writerDefinition.indexOf('portfolio_access_enabled'))
  expect(writerDefinition.indexOf('portfolio_access_enabled')).toBeLessThan(writerDefinition.indexOf('insert into qsync_private.portfolio_writer_context'))
  expect(await admitPortfolio(A)).toMatchObject({ allowed: false, code: 'QSYNC_PORTFOLIO_ACCESS_DENIED' })
  expect(await asA('authenticated', A, 'select * from qsync_private.portfolio_accounts')).toMatch(/permission denied|not have permission/)
  expect(await asA('authenticated', A, `select qsync_private.set_portfolio_access('${A}',true)`)).toMatch(/permission denied|not have permission/)
  expect((await db.query<{ rls: boolean; authenticated_access: boolean; anon_access: boolean; service_access: boolean }>(`select
    c.relrowsecurity rls,
    has_table_privilege('authenticated','qsync_private.portfolio_accounts','SELECT,INSERT,UPDATE,DELETE') authenticated_access,
    has_table_privilege('anon','qsync_private.portfolio_accounts','SELECT,INSERT,UPDATE,DELETE') anon_access,
    has_table_privilege('service_role','qsync_private.portfolio_accounts','SELECT,INSERT,UPDATE,DELETE') service_access
    from pg_class c where c.oid='qsync_private.portfolio_accounts'::regclass`)).rows[0])
    .toEqual({ rls: true, authenticated_access: false, anon_access: false, service_access: false })
  expect((await db.query<{ helper_exec: boolean; setter_exec: boolean }>(`select
    has_function_privilege('authenticated','qsync_private.portfolio_access_enabled(uuid)','execute') helper_exec,
    has_function_privilege('authenticated','qsync_private.set_portfolio_access(uuid,boolean)','execute') setter_exec`)).rows[0])
    .toEqual({ helper_exec: false, setter_exec: false })

  // Only an owner-authorized operator can enable A. Pause removes the capability and write gate immediately.
  await db.query(`select qsync_private.set_portfolio_access('${A}',true)`)
  expect((await read(A)).portfolioSchema).toBe(1)
  expect((await read(B)).portfolioSchema).toBeUndefined()
  await db.exec(`update qsync_private.heads set paused=true where user_id='${A}'`)
  expect((await read(A)).portfolioSchema).toBeUndefined()
  expect(await admitPortfolio(A)).toMatchObject({ allowed: false, code: 'QSYNC_PORTFOLIO_ACCESS_DENIED' })
  expect(await asA('authenticated', A,
    `select public.qsync_write_portfolio_v1('1','${createOperationId()}','${quote(JSON.stringify(a1))}')`))
    .toMatch(/QSYNC_PORTFOLIO_ACCESS_DENIED/)
  await db.exec(`update qsync_private.heads set paused=false where user_id='${A}'`)
  expect((await read(A)).portfolioSchema).toBe(1)
  const cDenied = await asA('authenticated', C,
    `select public.qsync_write_portfolio_v1('1','${createOperationId()}','${quote(JSON.stringify(c0))}')`)
  expect(cDenied).toMatch(/QSYNC_PORTFOLIO_ACCESS_DENIED/)
  expect((await write(C, 'qsync_write_v2', '1', b0)).value).toMatchObject({ status: 'rejected', code: 'QSYNC_PORTFOLIO_DOWNGRADE_BLOCKED' })

  // Ordinary schema-5 edits to the legacy portfolio remain writable until that account is promoted.
  const a2 = structuredClone(a1); a2.investments.holdings[0].manualPrice = 110; a2.investments.pac.monthly = 130
  a2.investments.deposits[0].amount = 1200
  expect((await write(A, 'qsync_write_v2', '2', a2)).value).toMatchObject({ status: 'applied', revision: '3' })
  const b1 = structuredClone(b0); b1.investments.pac.monthly = 140
  expect((await write(B, 'qsync_write_v2', '1', b1)).value).toMatchObject({ status: 'applied', revision: '2' })

  const ledger = structuredClone(a2)
  ledger.investments.ledgerSchema = 1
  ledger.investments.holdings[0] = { ...ledger.investments.holdings[0], tradeLedgerVersion: 1,
    opening: { units: 10, cost: 1000 }, trades: [], deletedTrades: {} }
  expect((await write(A, 'qsync_write_v2', '3', ledger)).value).toMatchObject({ status: 'rejected', code: 'QSYNC_PORTFOLIO_WRITER_REQUIRED' })
  const malformedHoldingMarker = structuredClone(ledger)
  malformedHoldingMarker.investments.holdings[0].tradeLedgerVersion = '1'
  expect((await write(A, 'qsync_write_portfolio_v1', '3', malformedHoldingMarker)).value)
    .toMatchObject({ status: 'rejected', code: 'QSYNC_PORTFOLIO_MARKER_REQUIRED' })
  const promoted = await write(A, 'qsync_write_portfolio_v1', '3', ledger)
  expect(promoted.value).toMatchObject({ status: 'applied', revision: '4', replay: false })
  expect((await db.query<{ portfolio_schema: number }>(`select portfolio_schema from qsync_private.heads where user_id='${A}'`)).rows[0].portfolio_schema).toBe(1)
  const missingHead = await asA('authenticated', MISSING,
    `select public.qsync_write_portfolio_v1('0','${createOperationId()}','${quote(JSON.stringify(ledger))}') as value`)
  expect(missingHead).toMatch(/QSYNC_UPGRADE_REQUIRED/)

  // A stale schema-5 writer cannot downgrade/delete the promoted ledger; ordinary transaction-only edits remain possible.
  expect((await write(A, 'qsync_write_v2', '4', a2)).value).toMatchObject({ status: 'rejected', code: 'QSYNC_PORTFOLIO_DOWNGRADE_BLOCKED' })
  const mutatedLedger = structuredClone(ledger); mutatedLedger.investments.pac.monthly = 999
  expect((await write(A, 'qsync_write_v2', '4', mutatedLedger)).value).toMatchObject({ status: 'rejected', code: 'QSYNC_PORTFOLIO_WRITER_REQUIRED' })
  const unrelated = structuredClone(ledger); unrelated.transactions = [{ id: 'tx-legacy', amount: -12, date: '2026-12-05' }]
  expect((await write(A, 'qsync_write_v2', '4', unrelated)).value).toMatchObject({ status: 'applied', revision: '5' })

  // Same-day two-device update: CAS exposes the conflict, stable ACK replay is immutable, caller rebase preserves both trades.
  const base = structuredClone(unrelated)
  const deviceA = structuredClone(base); deviceA.investments.holdings[0].trades = [
    { id: 'trade-a', date: '2026-12-05', units: 1, price: 120, sequence: 0 },
  ]
  expect((await write(A, 'qsync_write_portfolio_v1', '5', deviceA)).value).toMatchObject({ status: 'applied', revision: '6' })
  const deviceB = structuredClone(base); deviceB.investments.holdings[0].trades = [
    { id: 'trade-b', date: '2026-12-05', units: -20, price: 120, sequence: 0 },
  ]
  const pendingB = await write(A, 'qsync_write_portfolio_v1', '5', deviceB)
  expect(pendingB.value).toMatchObject({ status: 'conflict', revision: '6', replay: false })
  const retryB = await write(A, 'qsync_write_portfolio_v1', '5', deviceB, pendingB.operation)
  expect(retryB.value).toEqual({ ...pendingB.value, replay: true })
  const merged = structuredClone(deviceA)
  merged.investments.holdings[0].trades = [
    { id: 'trade-a', date: '2026-12-05', units: 1, price: 120, sequence: 0 },
    { id: 'trade-b', date: '2026-12-05', units: -20, price: 120, sequence: 1 },
  ]
  expect((await write(A, 'qsync_write_portfolio_v1', '6', merged)).value).toMatchObject({ status: 'applied', revision: '7' })

  // Tombstone survives a subsequent write; the server does not clamp the intentionally oversold synthetic sell.
  const removed = structuredClone(merged)
  removed.investments.holdings[0].trades = [merged.investments.holdings[0].trades[1]]
  removed.investments.holdings[0].deletedTrades = { 'trade-a': '2026-12-05T12:00:00.000Z' }
  expect((await write(A, 'qsync_write_portfolio_v1', '7', removed)).value).toMatchObject({ status: 'applied', revision: '8' })
  expect((await read(A)).document).toEqual(removed)

  // A transaction rollback leaves the durable head, document, receipt set and account scope unchanged.
  const rollbackDoc = structuredClone(removed); rollbackDoc.investments.holdings[0].trades.push(
    { id: 'trade-rollback', date: '2026-12-05', units: 1, price: 100, sequence: 2 })
  const rollbackId = createOperationId()
  await db.exec('begin')
  await db.exec(`set role authenticated; set test.uid='${A}'; set test.role='authenticated'`)
  try { await db.query(`select public.qsync_write_portfolio_v1('8','${rollbackId}','${quote(JSON.stringify(rollbackDoc))}')`) }
  finally { await db.exec("rollback; reset role; set test.uid=''; set test.role=''") }
  expect((await read(A)).document).toEqual(removed)
  expect((await db.query<{ revision: string }>(`select revision::text from qsync_private.heads where user_id='${A}'`)).rows[0].revision).toBe('8')

  // Revocation hides the capability and blocks new ledger writes without clearing the durable marker.
  await db.query(`select qsync_private.set_portfolio_access('${A}',false)`)
  expect((await read(A)).portfolioSchema).toBeUndefined()
  expect((await read(A)).document).toEqual(removed)
  expect((await db.query<{ portfolio_schema: number }>(`select portfolio_schema from qsync_private.heads where user_id='${A}'`)).rows[0].portfolio_schema).toBe(1)
  expect(await admitPortfolio(A)).toMatchObject({ allowed: false, code: 'QSYNC_PORTFOLIO_ACCESS_DENIED' })
  const revokedPortfolio = structuredClone(removed); revokedPortfolio.investments.pac.monthly = 999
  const revokedWrite = await asA('authenticated', A,
    `select public.qsync_write_portfolio_v1('8','${createOperationId()}','${quote(JSON.stringify(revokedPortfolio))}')`)
  expect(revokedWrite).toMatch(/QSYNC_PORTFOLIO_ACCESS_DENIED/)
  expect((await write(A, 'qsync_write_v2', '8', revokedPortfolio)).value)
    .toMatchObject({ status: 'rejected', code: 'QSYNC_PORTFOLIO_WRITER_REQUIRED' })
  const legacyMovement = structuredClone(removed); legacyMovement.transactions.push({ id: 'tx-after-revoke', amount: -5, date: '2026-12-05' })
  expect((await write(A, 'qsync_write_v2', '8', legacyMovement)).value).toMatchObject({ status: 'applied', revision: '9' })

  // B can read only B's document and still uses the schema-5 writer; it never receives A's ledger/capability.
  expect(await read(B)).toMatchObject({ revision: '2', document: b1 })
  expect((await read(B)).portfolioSchema).toBeUndefined()
  const b2 = structuredClone(b1); b2.investments.holdings[0].manualPrice = 115; b2.investments.deposits[0].amount = 1100
  expect((await write(B, 'qsync_write_v2', '2', b2)).value).toMatchObject({ status: 'applied', revision: '3' })
  const isolated = await asA('authenticated', B, `select data from public.user_data where user_id='${A}'`)
  expect(typeof isolated).not.toBe('string')
  expect(isolated.rows).toEqual([])
  expect(await asA('authenticated', B, `update public.user_data set data='{}' where user_id='${A}'`)).toMatch(/permission denied|not have permission/)
  expect(await asA('authenticated', B, 'select * from qsync_private.heads')).toMatch(/permission denied|not have permission/)
  expect((await db.query<{ auth_exec: boolean; anon_exec: boolean; service_exec: boolean }>(`select
    has_function_privilege('authenticated','public.qsync_write_portfolio_v1(text,uuid,text)','execute') auth_exec,
    has_function_privilege('anon','public.qsync_write_portfolio_v1(text,uuid,text)','execute') anon_exec,
    has_function_privilege('service_role','public.qsync_write_portfolio_v1(text,uuid,text)','execute') service_exec`)).rows[0])
    .toEqual({ auth_exec: true, anon_exec: false, service_exec: false })

  // An unrelated direct SQL insert cannot create a portfolio document outside the versioned RPC context.
  await db.exec(`insert into auth.users(id,email) values ('${D}','d@synthetic.invalid')`)
  await expect(db.query(`insert into public.user_data(user_id,data) values ('${D}','${quote(JSON.stringify(ledger))}'::jsonb)`))
    .rejects.toThrow(/QSYNC_PORTFOLIO_WRITER_REQUIRED/)
  expect((await db.query<{ n: number }>(`select count(*)::int n from public.user_data where user_id='${D}'`)).rows[0].n).toBe(0)

  // Route admission charges the new writer as a write, and the direct SQL hook verifies its synthetic HMAC contract.
  await db.exec(`insert into alpha_http.gateway_key(secret) values (decode(repeat('11',32),'hex'))`)
  expect(await admitPortfolio(B)).toMatchObject({ allowed: false, code: 'QSYNC_PORTFOLIO_ACCESS_DENIED' })
  await db.query(`select qsync_private.set_portfolio_access('${B}',true)`)
  expect((await read(B)).portfolioSchema).toBe(1)
  const route = 'rpc/qsync_write_portfolio_v1', ts = String(Math.floor(Date.now() / 1000)), bytes = '0'
  const canonical = `${ts}\nPOST\n${route}\n${B}\n${bytes}`
  const sig = (await db.query<{ value: string }>(`select encode(extensions.hmac(convert_to('${canonical}','UTF8'),decode(repeat('11',32),'hex'),'sha256'),'hex') value`)).rows[0].value
  const headers = quote(JSON.stringify({ 'x-alpha-ts': ts, 'x-alpha-bytes': bytes, 'x-alpha-signature': sig }))
  await db.exec(`set role authenticated; set test.uid='${B}'; set test.role='authenticated';
    set request.headers='${headers}'; set request.method='POST'; set request.path='${route}'`)
  try { await db.query('select alpha_http.check_request()') }
  finally { await db.exec("reset role; set test.uid=''; set test.role=''") }
  const admitted = await asA('authenticated', B,
    `select public.alpha_admit_request('${route}','${'a'.repeat(64)}') as value`)
  expect(typeof admitted).not.toBe('string')
  expect((admitted as { rows: Record<string, unknown>[] }).rows[0].value).toMatchObject({ allowed: true })
  expect((await db.query<{ hits: number }>(`select hits from alpha_http.requests where scope='write' and key='${B}'`)).rows[0].hits).toBe(1)

  // The updated read-only deployment verifier must require this candidate migration and all effective guards.
  await db.exec(`create schema supabase_migrations;
    create table supabase_migrations.schema_migrations(version text primary key,name text not null);
    insert into supabase_migrations.schema_migrations values
      ('20261020000100','alpha_base'),('20261020000200','revisioned_sync'),('20261020000300','alpha_clean_start_sync_limits'),
      ('20261020000400','avatars'),('20261020000500','alpha_data_api_gate'),('20261020000600','alpha_avatar_canonical_path'),
      ('20261205000700','portfolio_ledger_writer_compat');
    insert into cron.job(jobname,command,schedule) values ('quadriamo_alpha_maintenance','select alpha_http.maintenance()','0 * * * *')`)
  await db.exec(readFileSync('supabase/alpha-clean-start/verify_ready.sql', 'utf8'))
}, 60_000)

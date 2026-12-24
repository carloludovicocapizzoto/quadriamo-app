// La 0034 su un database che parte con i permessi larghi di Supabase: quello che toglie, quello che deve continuare a funzionare.
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { readdirSync, readFileSync } from 'node:fs'
import { afterAll, beforeAll, expect, it } from 'vitest'

const DIR = 'supabase/migrations', FILE = '0034_least_privilege.sql', U = '30000000-0000-4000-8000-00000000000a'
const file = (f: string) => readFileSync(`${DIR}/${f}`, 'utf8')
let db: PGlite
const as = async (role: string, sql: string) => {
  await db.exec(`set role ${role}; set test.uid = '${role === 'anon' ? '' : U}'; set test.role = '${role}'`)
  try { const r = await db.query(sql); return r.affectedRows || r.rows.length } catch (e) { return (e as Error).message } finally { await db.exec(`reset role; set test.uid = ''; set test.role = ''`) }
}
const can = async (what: string) => (await db.query<{ t: string }>(`select c.relname || ':' || r.role as t from pg_class c join pg_namespace n on n.oid = c.relnamespace
  cross join (values ('anon'), ('authenticated')) r(role) where n.nspname = 'public' and c.relkind = 'r' and has_table_privilege(r.role, c.oid, '${what}') order by 1`)).rows.map(x => x.t)

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } })
  await db.exec(readFileSync('tests/db/supabase.sql', 'utf8'))
  await db.exec(`grant usage on schema public, auth, storage to anon, authenticated, service_role;
    alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges for role postgres in schema public grant all on functions to anon, authenticated, service_role;`)
  for (const f of readdirSync(DIR).filter(f => f.endsWith('.sql') && !f.startsWith('0032_') && f < '0034').sort()) await db.exec(file(f))
}, 60_000)
afterAll(() => db.close())

it('prima i permessi sono larghi, dopo nessuno può svuotare una tabella né scrivere in quelle del server', async () => {
  expect((await can('truncate')).length).toBeGreaterThan(10)
  expect(await can('insert')).toContain('admins:authenticated')
  await db.exec(file(FILE)); await db.exec(file(FILE))                     // rieseguirla non cambia niente
  expect(await can('truncate')).toEqual([])
  const writers = await can('insert')
  for (const t of ['admin_keys', 'admins', 'news_items', 'news_sources', 'news_sent', 'push_reminders', 'push_subscriptions', 'research_answers', 'shared_invites', 'storage_trash', 'subscriptions'])
    expect(writers.filter(x => x.startsWith(t + ':'))).toEqual([])
  await db.exec('create table public.futura (id int)')
  expect((await can('truncate')).filter(x => x.startsWith('futura'))).toEqual([])
  await db.exec('drop table public.futura')
})

it('registrazione, notifiche, promemoria, ricerca, inviti, errori ed eliminazione dell’account funzionano ancora', async () => {
  await db.exec(`insert into auth.users (id, email) values ('${U}', 'nuova@synthetic.invalid')`)            // trigger handle_new_user
  expect((await db.query(`select 1 from public.profiles where user_id = '${U}'`)).rows).toHaveLength(1)
  // come in Supabase: chi registra non è superutente e non ha il permesso di chiamare la funzione, il trigger parte lo stesso
  const V = '30000000-0000-4000-8000-00000000000b'
  await db.exec(`create role registra; grant usage on schema auth to registra; grant insert, select on auth.users to registra;
    set role registra; insert into auth.users (id, email) values ('${V}', 'altra@synthetic.invalid'); reset role`)
  expect((await db.query(`select 1 from public.profiles where user_id = '${V}'`)).rows).toHaveLength(1)
  expect(await as('authenticated', 'select public.handle_new_user()')).toMatch(/permission denied/)
  expect(await as('authenticated', `select public.save_push_subscription('https://push.invalid/1', 'p', 'a', gen_random_uuid(), 'it')`)).toBe(1)
  expect(await as('authenticated', `select public.replace_reminders('[]'::jsonb)`)).toBe(1)
  expect(await as('authenticated', `select public.create_shared_invite(public.create_shared_budget('Casa', 'EUR', 'Anna'))`)).toBe(1)
  expect(await as('anon', `insert into public.client_errors (message, stack, route, version, platform) values ('Error', '', '#/', '1', 'x')`)).toBe(1)
  expect(await as('anon', 'select id from public.news_items')).toBe(0)
  expect(await as('anon', 'select public.site_feedback_ready()')).toBe(1)
  expect(await as('authenticated', 'select public.qsync_read()')).toBe(1)
  expect(await as('authenticated', 'select public.delete_my_account()')).toBe(1)
  expect((await db.query(`select 1 from auth.users where id = '${U}'`)).rows).toHaveLength(0)
})

it('si torna indietro con lo script di annullamento', async () => {
  await db.exec(readFileSync('supabase/checks/0034_undo.sql', 'utf8'))
  expect(await can('insert')).toEqual(expect.arrayContaining(['news_items:anon', 'subscriptions:authenticated']))
})

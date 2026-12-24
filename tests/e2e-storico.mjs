// Il passaggio degli account storici come avverrà davvero, in Chrome: stesso indirizzo, telefoni con l'app online oggi
// (codice di main) che ricevono la nuova dopo le migrazioni 0029, 0030, 0031 e 0033, e poi il ritorno alla vecchia.
// Il database è Postgres vero (PGlite) con le nostre migrazioni; accesso e indirizzi di Supabase sono imitati.
// Solo dati inventati, niente rete esterna. Uso: npm run e2e:storico   (OLD_REF per un'altra versione di partenza)
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { execFileSync, spawn } from 'node:child_process'
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openChrome, sleep } from '../tools/chrome.mjs'
import { startFakeAlpha, USERS } from './fake-alpha.mjs'

const root = resolve(fileURLToPath(import.meta.url), '../..'), OLD_REF = process.env.OLD_REF ?? '9ce3af1'
const PORT = 4196, ORIGIN = `http://127.0.0.1:${PORT}`, id = USERS.A.id
const tmp = mkdtempSync(join(tmpdir(), 'quadriamo-storico-e2e-')), OLD = join(tmp, 'vecchia'), NEW = join(tmp, 'nuova')

// ---------- le due app ----------
const env = { ...process.env, BASE_PATH: '/', VITE_SUPABASE_URL: ORIGIN, VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_e2e_local', VITE_SUPABASE_ANON_KEY: '', VITE_FLAGS: '', VITE_VAPID_PUBLIC_KEY: 'BAAA' }
const src = join(tmp, 'src'); mkdirSync(src)
execFileSync('tar', ['-x', '-C', src], { input: execFileSync('git', ['archive', OLD_REF], { cwd: root, maxBuffer: 1 << 30 }) })
symlinkSync(join(root, 'node_modules'), join(src, 'node_modules'))
const build = (cwd, out) => new Promise((ok, bad) => spawn(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', out, '--logLevel', 'error'], { cwd, env, stdio: 'inherit' })
  .once('exit', code => code ? bad(Error(`build ${cwd}: ${code}`)) : ok()))
await Promise.all([build(src, OLD), build(root, NEW)])
// il ritorno alla vecchia app va pubblicato anche con il nome che cercano i telefoni già aggiornati (docs/SYNC_RELEASE.md)
const BACK = join(tmp, 'ritorno'); cpSync(OLD, BACK, { recursive: true }); copyFileSync(join(BACK, 'sw.js'), join(BACK, 'sw-account-v2.js'))

// ---------- database ----------
const db = new PGlite({ extensions: { pgcrypto } }), sql = f => readFileSync(join(root, f), 'utf8'), M = 'supabase/migrations/'
await db.exec(sql('tests/db/supabase.sql'))
await db.exec(`grant usage on schema public, auth, storage to anon, authenticated, service_role;
  alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges for role postgres in schema public grant all on functions to anon, authenticated, service_role;`)
const files = readdirSync(join(root, M)).filter(f => f.endsWith('.sql')).sort()
for (const f of files) if (f < '0029') await db.exec(sql(M + f))
for (const u of [USERS.A, USERS.B]) await db.query('insert into auth.users (id, email) values ($1, $2)', [u.id, u.email])
let queue = Promise.resolve()
const as = (uid, text, params) => queue = queue.catch(() => {}).then(async () => {
  await db.exec(`set role ${uid ? 'authenticated' : 'anon'}; set test.uid = '${uid ?? ''}'; set test.role = '${uid ? 'authenticated' : 'anon'}'`)
  try { return (await db.query(text, params)).rows } finally { await db.exec(`reset role; set test.uid = ''; set test.role = ''`) }
})
const refused = []
/** PostgREST ridotto a quello che le due app chiedono: un documento, l'upsert e le funzioni. */
async function data({ method, path, url, uid, body, object }) {
  try {
    if (path.startsWith('rpc/')) {
      const name = path.slice(4), args = body ?? {}, keys = Object.keys(args)
      if (![name, ...keys].every(x => /^\w+$/.test(x))) return { status: 400, body: {} }
      return { status: 200, body: (await as(uid, `select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`)}) as v`, keys.map(k => args[k])))[0]?.v ?? null }
    }
    if (path === 'user_data' && method === 'GET') {
      const rows = await as(uid, 'select data from public.user_data where user_id = $1', [url.searchParams.get('user_id')?.replace('eq.', '')])
      return object ? rows[0] ? { status: 200, body: rows[0] } : { status: 406, body: { code: 'PGRST116', message: 'no rows', details: 'The result contains 0 rows' } } : { status: 200, body: rows }
    }
    if (path === 'user_data' && method === 'POST') {
      const r = Array.isArray(body) ? body[0] : body
      await as(uid, `insert into public.user_data (user_id, data, updated_at) values ($1, $2, $3)
        on conflict (user_id) do update set user_id = excluded.user_id, data = excluded.data, updated_at = excluded.updated_at`, [r.user_id, JSON.stringify(r.data), r.updated_at])
      return { status: 201, body: undefined }
    }
    return object ? { status: 406, body: { code: 'PGRST116', message: 'no rows', details: 'The result contains 0 rows' } } : { status: 200, body: [] }
  } catch (e) { if (/QSYNC/.test(e.message)) refused.push(e.message); return { status: 409, body: { code: e.code ?? 'P0001', message: e.message, details: null } } }
}
const server = await startFakeAlpha({ port: PORT, fixtures: { vecchia: OLD, nuova: NEW, ritorno: BACK }, data,
  signup: u => db.query('insert into auth.users (id, email) values ($1, $2)', [u.id, u.email]) })
const serve = name => fetch(`${ORIGIN}/__e2e/root`, { method: 'POST', headers: { 'x-e2e-token': server.controlToken }, body: JSON.stringify({ fixture: name }) })
const amounts = async (who = id) => ((await db.query('select data from public.user_data where user_id = $1', [who])).rows[0]?.data.transactions ?? []).map(t => t.amount).sort((a, b) => a - b)
const isProtected = async () => (await db.query('select protected from qsync_private.heads where user_id = $1', [id])).rows[0]?.protected === true

// ---------- telefoni ----------
const devices = []; let n = 0
const done = async code => { for (const d of devices) await d.close().catch(() => {}); await server.close(); await db.close(); rmSync(tmp, { recursive: true, force: true }); process.exit(code) }
async function device(name, port) {
  let watch = () => {}
  const c = await openChrome({ port, onEvent: m => watch(m), args: ['--lang=it-IT', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'], waitMs: 45_000 }); devices.push(c)
  await c.cdp('Emulation.setDeviceMetricsOverride', { width: 412, height: 919, deviceScaleFactor: 1, mobile: true })
  await c.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }); await c.cdp('Network.enable')
  const d = { name, ...c, watch: f => { watch = f }, type: async t => { for (const ch of t) await c.cdp('Input.insertText', { text: ch }) }, click: sel => c.js(`(() => { const el = ${sel}; el?.click(); return !!el })()`),
    text: () => c.js('document.body.innerText'), offline: on => c.cdp('Network.emulateNetworkConditions', { offline: on, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }),
    open: async () => { await c.cdp('Page.navigate', { url: 'about:blank' }); await c.cdp('Page.navigate', { url: `${ORIGIN}/app/` }); await sleep(1500) } }
  await d.open(); await c.js(`localStorage.setItem('quadriamo.lang', 'it'); localStorage.setItem('quadriamo.tour.home', '1')`); await d.open()
  return d
}
const until = async (d, expr, ms = 10_000) => { for (let i = 0; i < ms / 200; i++) { if (typeof expr === 'function' ? await expr() : await d.js(expr)) return true; await sleep(200) } return false }
async function step(d, name, action, check, ms) {
  n++
  let why = 'condizione non vera'
  try { if (action) await action(); if (await until(d, check, ms)) { console.log(`  ✓ ${n}. ${d.name}: ${name}`); return } } catch (e) { why = e.message }
  console.error(`  ✗ ${n}. ${d.name}: ${name}\n    ${why}\n    database: ${JSON.stringify(await amounts())} protetto: ${await isProtected().catch(() => 'n/d')} rifiuti: ${refused.length}\n    pagina: ${(await d.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 900)}`)
  await done(1)
}
const ready = `!!document.querySelector('.tabbar')`
// la nuova app conserva i dati in un archivio con un altro nome: è il segno di quale versione sta girando
const isNew = `(async () => (await (await fetch(document.querySelector('script[type=module]').src)).text()).includes('quadriamo.data.v2') || [...document.querySelectorAll('link[rel=modulepreload]')].length > 0 && (await Promise.all([...document.querySelectorAll('script[src],link[rel=modulepreload]')].map(async e => (await (await fetch(e.src || e.href)).text()).includes('quadriamo.data.v2')))).some(Boolean))()`
async function signIn(d, who = USERS.A) {
  for (const sel of ['.gate-cta', '.inst-skip']) if (await until(d, `!!document.querySelector('${sel}')`, 2000)) { await d.click(`document.querySelector('${sel}')`); await sleep(700) }
  const link = `[...document.querySelectorAll('button')].find(b => /^(Accedi|Ho già un account)/.test(b.textContent.trim()))`
  if (!await d.js(`!!document.querySelector('input[type=email]')`)) { await d.click(link); await sleep(600) }
  await d.js(`document.querySelector('input[type=email]')?.focus()`); await d.type(who.email)
  if (!await d.js(`!!document.querySelector('input[type=password]')`)) { await d.click(`document.querySelector('form .btn.primary')`); await sleep(600) }
  await d.js(`document.querySelector('input[type=password]')?.focus()`); await d.type(who.password); await d.click(`document.querySelector('form .btn.primary')`)
}
async function add(d, amount) {
  await d.click(`document.querySelector('.tab-add')`)
  if (!await until(d, `!!document.querySelector('.tx-sheet .amount-input')`)) throw Error('foglio non aperto')
  await d.js(`document.querySelector('.tx-sheet .amount-input').focus()`); await d.type(String(amount))
  await d.click(`document.querySelector('.cat-pick button')`); await d.click(`document.querySelector('.tx-sheet button[type=submit]')`)
  if (!await until(d, `!document.querySelector('.tx-sheet')`)) throw Error('spesa non salvata')
}
const saved = (...list) => async () => JSON.stringify(await amounts()) === JSON.stringify(list)
const local = (key, amount) => `new Promise(r => { const q = indexedDB.open('keyval-store'); q.onsuccess = () => { const t = q.result.transaction('keyval').objectStore('keyval'), k = t.getAllKeys(), v = t.getAll(); v.onsuccess = () => { r(k.result.some((x, i) => String(x).startsWith('${key}') && JSON.stringify(v.result[i]).includes('"amount":${amount},'))); q.result.close() } }; q.onerror = () => r(false) })`

console.log(`App online oggi (${OLD_REF})`)
const a = await device('telefono A', 9471)
await step(a, 'accesso', () => signIn(a), `!!document.querySelector('.onboarding, .tabbar')`)
const setUp = async d => {
  if (!await d.js(`!!document.querySelector('.persona-row')`)) { await d.click(`document.querySelector('.onboarding .btn.primary')`); await sleep(700) }
  await d.click(`document.querySelector('.persona-row')`); await sleep(500)
  for (let i = 0; i < 14 && !await d.js(ready); i++) { await d.click(`document.querySelector('.step-nav .btn.primary')`); await sleep(450) }
}
await step(a, 'configurazione', () => setUp(a), ready)
await step(a, 'segna 11 € e arriva al database', () => add(a, 11), saved(11))
const b = await device('telefono B', 9472)
await step(b, 'accesso con lo stesso account, vede il budget', () => signIn(b), ready)
await step(b, 'offline segna 22 €: resta solo sul telefono', async () => { await sleep(2500); await b.offline(true); await add(b, 22) }, local('quadriamo.data.v1', 22))

console.log('Migrazioni 0029, 0030, 0031, 0033 mentre la vecchia app è ancora online')
for (const f of files) if (f >= '0029' && !f.startsWith('0032')) await db.exec(sql(M + f))
await db.exec(sql('supabase/checks/0033_historical_verify.sql'))
await db.exec(sql(M + '0034_least_privilege.sql'))   // permessi minimi: da qui in poi tutto deve funzionare lo stesso
await step(a, 'la vecchia app segna 33 € e salva come prima', () => add(a, 33), async () => await saved(11, 33)() && !await isProtected())

console.log('Pubblicazione della nuova app allo stesso indirizzo')
await serve('nuova')
await step(a, 'riaprendo l’app installata arriva la nuova versione', async () => { for (let i = 0; i < 4 && !await a.js(isNew); i++) { await a.open(); await sleep(2500) } }, isNew)
await step(a, 'resta dentro l’account e ritrova il budget', null, ready)
await step(a, 'segna 44 €: l’account passa al nuovo sistema senza perdere niente', () => add(a, 44), async () => await saved(11, 33, 44)() && await isProtected())
await step(b, 'la vecchia app torna in rete: non può sovrascrivere, e i suoi 22 € restano sul telefono', async () => { await b.offline(false); await b.js(`window.dispatchEvent(new Event('online'))`); await sleep(3000) },
  async () => refused.some(x => x.includes('QSYNC_UPGRADE_REQUIRED')) && await saved(11, 33, 44)() && await b.js(local('quadriamo.data.v1', 22)))
await step(b, 'riaprendo arriva la nuova versione', async () => { for (let i = 0; i < 4 && !await b.js(isNew); i++) { await b.open(); await sleep(2500) } }, isNew)
await step(b, 'vede i dati dell’account e trova la copia con i 22 € mai inviati', null, `${ready} && !!document.querySelector('.storage-notices .link-btn') && await ${local('quadriamo.legacy.v2', 22)}`.replace(/^(.*)$/, '(async () => $1)()'))
await step(b, 'segna 55 €', () => add(b, 55), saved(11, 33, 44, 55))

console.log('Notifiche: solo per l’account collegato')
// Il servizio di consegna di Google qui non c'è: l'iscrizione è finta, ma il service worker, le notifiche e il database sono veri.
const c = await device('telefono C', 9473)
const versions = new Map(); c.watch(m => { if (m.method === 'ServiceWorker.workerRegistrationUpdated') for (const r of m.params.registrations) versions.set(r.registrationId, r) })
await c.cdp('ServiceWorker.enable'); await c.cdp('Browser.grantPermissions', { origin: ORIGIN, permissions: ['notifications'] })
await c.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `{ const K = 'e2e.sub', make = e => ({ endpoint: e, toJSON: () => ({ keys: { p256dh: 'p', auth: 'a' } }), unsubscribe: async () => { localStorage.removeItem(K); return true } })
  PushManager.prototype.getSubscription = async () => { const e = localStorage.getItem(K); return e ? make(e) : null }
  PushManager.prototype.subscribe = async () => { const e = 'https://push.invalid/' + crypto.randomUUID(); localStorage.setItem(K, e); return make(e) } }` })
await c.open()
const subs = async () => (await db.query('select user_id, last_active from public.push_subscriptions')).rows
// Chrome senza finestra non elenca le notifiche mostrate: si guarda il centro notifiche, scritto solo dopo averle mostrate
const shown = `new Promise(r => { const q = indexedDB.open('keyval-store'); q.onsuccess = () => { const t = q.result.transaction('keyval').objectStore('keyval'), k = t.getAllKeys(), v = t.getAll(); v.onsuccess = () => { r(k.result.flatMap((x, i) => String(x).endsWith('quadriamo.inbox') ? v.result[i].map(n => n.title) : [])); q.result.close() } } })`
const deliver = async payload => { const r = [...versions.values()].filter(x => !x.isDeleted && x.scopeURL === `${ORIGIN}/`).at(-1); await c.cdp('ServiceWorker.deliverPushMessage', { origin: ORIGIN, registrationId: r.registrationId, data: JSON.stringify(payload) }); await sleep(1200) }
const tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10), forA = { kind: 'reminder', u: id, lang: 'it', day: tomorrow, titles: ['Affitto'], url: `${ORIGIN}/app/#/analysis/calendar` }
await step(c, 'accesso e pagina Notifiche: l’interruttore c’è', async () => { await signIn(c); await until(c, ready); await c.js(`location.hash = '#/profile/notifications'`) }, `!!document.querySelector('.notif-page [role=switch]')`)
await step(c, 'accende le notifiche: sul server sono di questo account', () => c.click(`document.querySelector('.notif-page [role=switch]')`), async () => { const r = await subs(); return r.length === 1 && r[0].user_id === id })
await step(c, 'riaprendo l’app restano accese', async () => { await c.open(); await until(c, ready); await sleep(1500) }, `!!localStorage.getItem('e2e.sub')`)
await step(c, 'crea un evento con un promemoria: arriva sul server', async () => {
  await c.js(`location.hash = '#/analysis/calendar'`); await sleep(1500)
  await c.click(`[...document.querySelectorAll('button')].find(b => /Nuovo evento/.test(b.textContent + (b.getAttribute('aria-label') ?? '')))`); await sleep(900)
  await c.click(`[...document.querySelectorAll('.event-form .ev-kinds button')].find(b => b.textContent.trim() === 'Promemoria')`)
  await c.js(`{ const i = document.querySelector('.event-form input:not([type=date]):not([type=time])'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'Prova'); i.dispatchEvent(new Event('input', { bubbles: true })) }`)
  await c.click(`document.querySelector('.event-form .ev-custom')`); await sleep(300)
  await c.js(`{ const i = document.querySelector('.event-form input[type=datetime-local]'), d = new Date(Date.now() + 15 * 6e4), p = n => String(n).padStart(2, '0'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes())); i.dispatchEvent(new Event('input', { bubbles: true })) }`)
  await c.click(`document.querySelector('.event-form > .btn.primary, .event-form .btn.primary.wide')`); await sleep(3500)
}, async () => (await db.query('select titles from public.push_reminders where user_id = $1', [id])).rows.some(r => r.titles.includes('Prova')))
await step(c, 'arriva un promemoria per questo account: si vede', () => deliver(forA), async () => (await c.js(shown)).some(x => x.includes('Affitto')))
await step(c, 'uno per un altro account: non si vede', () => deliver({ ...forA, u: USERS.B.id, titles: ['Privato'] }), async () => { const l = await c.js(shown); return l.length === 1 && !l.join().includes('Privato') })
await step(c, 'esce: iscrizione annullata', async () => { await c.js(`location.hash = '#/profile/security'`); await sleep(900); await c.click(`[...document.querySelectorAll('button')].find(b => /^Esci(?! dagli)/.test(b.textContent.trim()))`); await sleep(1500) },
  `!localStorage.getItem('e2e.sub')`)
await step(c, 'dopo l’uscita un promemoria del vecchio account non si vede', () => deliver({ ...forA, titles: ['Dopo'] }), async () => { const l = await c.js(shown); return l.length === 1 && !l.join().includes('Dopo') })

console.log('Iscrizione di una persona nuova')
const e = await device('telefono D', 9474), NEWCOMER = { email: 'nuova@example.test', password: 'Prova-Nuova-2026' }
const press = re => `[...document.querySelectorAll('.login-screen button')].find(b => ${re}.test(b.textContent.trim()))`
const fill = async (sel, text) => { await e.js(`document.querySelector('${sel}').focus()`); await e.type(text) }
const codeScreen = `!!document.querySelector('.login-screen .code-input')`, submit = () => e.click(`document.querySelector('.login-screen form .btn.primary')`)
const newcomer = async () => (await db.query('select id from auth.users where email = $1', [NEWCOMER.email])).rows[0]?.id
await step(e, 'nome, email, password e consenso: chiede il codice', async () => {
  for (const sel of ['.gate-cta', '.inst-skip']) if (await until(e, `!!document.querySelector('${sel}')`, 2000)) { await e.click(`document.querySelector('${sel}')`); await sleep(700) }
  await e.click(press('/^Crea account/')); await sleep(400)
  await fill('input[autocomplete=given-name]', 'Nuova'); await fill('input[autocomplete=family-name]', 'Persona'); await submit(); await sleep(400)
  await fill('input[type=email]', NEWCOMER.email); await submit(); await sleep(400)
  await fill('input[type=password]', NEWCOMER.password); await e.click(`document.querySelector('.login-screen input[type=checkbox]')`); await submit()
}, codeScreen)
await step(e, 'chiude l’app prima del codice e prova ad accedere: torna al codice, con uno nuovo', async () => {
  await e.open(); await signIn(e, NEWCOMER)
}, async () => await e.js(codeScreen) && server.state.mails.join() === 'resend')
await step(e, 'codice sbagliato: lo dice e resta lì', async () => { await fill('.code-input', '000000'); await submit() }, `${codeScreen} && /Codice errato/.test(document.querySelector('.login-screen [role=alert]')?.textContent ?? '')`)
await step(e, 'codice giusto: entra', async () => { await e.js(`document.querySelector('.code-input').select()`); await fill('.code-input', '123456'); await submit() }, `!!document.querySelector('.persona-row')`)
await step(e, 'configurazione', () => setUp(e), ready)
await step(e, 'segna 12 € e arriva al database, solo nel suo account', () => add(e, 12), async () => JSON.stringify(await amounts(await newcomer())) === '[12]' && !(await amounts()).includes(12))
await step(e, 'riaprendo l’app è ancora dentro', () => e.open(), ready)

console.log('Ritorno alla vecchia app')
await db.exec(sql('supabase/checks/0033_historical_reopen.sql')); await serve('ritorno')
await step(a, 'riaprendo torna la vecchia versione', async () => { for (let i = 0; i < 4 && await a.js(isNew); i++) { await a.open(); await sleep(2500) } }, `(async () => !(await ${isNew}))()`)
await step(a, 'segna 66 € e ritrova anche quello scritto con la nuova', async () => { if (!await until(a, ready, 5000)) await signIn(a); if (!await until(a, ready)) throw Error('app non pronta'); await sleep(2500); await add(a, 66) }, saved(11, 33, 44, 55, 66))
console.log(`\n${n} passi: tutto a posto`); await done(0)

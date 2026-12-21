import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const source = process.env.ALPHA_SUPABASE_URL
const key = process.env.ALPHA_SUPABASE_PUBLISHABLE_KEY
const expected = process.env.ALPHA_EXPECTED_PROJECT_REF
const origin = process.env.ALPHA_FRONTEND_ORIGIN
const local = process.env.ALPHA_LOCAL_BUILD === '1'
if (!source || !key || !expected || !origin) throw Error('Alpha URL, public key, project ref and frontend origin are required')
const url = new URL(source)
const site = new URL(origin)
if (url.pathname !== '/' || url.search || url.hash || site.pathname !== '/' || site.search || site.hash) throw Error('Alpha endpoints must be origins without paths or queries')
if (local) {
  if (!['127.0.0.1', 'localhost'].includes(url.hostname) || !['127.0.0.1', 'localhost'].includes(site.hostname)
      || expected !== 'local-lab') throw Error('Local Alpha build must use only localhost and local-lab')
} else if (url.protocol !== 'https:' || url.hostname !== `${expected}.supabase.co` || site.protocol !== 'https:'
    || site.hostname === url.hostname || site.hostname.endsWith('.github.io')) {
  throw Error('Alpha cloud build requires a reviewed new Supabase ref and separate HTTPS origin')
}
if (key.startsWith('sb_secret_')) throw Error('A private Supabase key cannot enter a frontend bundle')
if (!key.startsWith('sb_publishable_')) {
  try {
    const claims = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString('utf8'))
    if (claims.role !== 'anon') throw Error('not an anon key')
  } catch { throw Error('Alpha frontend key must be publishable or an anon JWT') }
}

// Funzioni del server riaccese nell'Alpha (src/features.ts), solo dopo che il server le serve: oggi solo le Notizie.
const CLOUD = ['news']
const cloud = (process.env.ALPHA_CLOUD_FEATURES ?? '').split(',').map(f => f.trim()).filter(Boolean)
for (const f of cloud) if (!CLOUD.includes(f)) throw Error(`ALPHA_CLOUD_FEATURES: ${f} cannot be switched on in the Alpha`)

if (cloud.includes('news') && process.env.ALPHA_NEWS_BACKEND_READY !== '1') throw Error('News requires an explicitly verified Alpha backend')

if ((process.env.VITE_FLAGS ?? '').split(',').includes('monthly-plan') && process.env.ALPHA_MONTHLY_PLAN_APPROVED !== '1') throw Error('Monthly plan requires joint product approval before a release build')

const env = { ...process.env, BASE_PATH: '/', VITE_SUPABASE_URL: url.origin,
  VITE_SUPABASE_PUBLISHABLE_KEY: key, VITE_SUPABASE_ANON_KEY: '', VITE_FLAGS: [...(process.env.VITE_FLAGS ?? '').split(',').filter(f => f && !f.startsWith('cloud:')), ...cloud.map(f => `cloud:${f}`)].join(','), VITE_VAPID_PUBLIC_KEY: '' }
for (const args of [
  ['node_modules/typescript/bin/tsc', '-b'],
  ['node_modules/vite/bin/vite.js', 'build', '--mode', 'alpha', '--outDir', 'dist-alpha'],
]) {
  const run = spawnSync(process.execPath, args, { cwd: root, env, stdio: 'inherit', windowsHide: true })
  if (run.error) throw run.error
  if (run.status !== 0) process.exit(run.status ?? 1)
}
// Solo il dominio Alpha ufficiale dichiara l'associazione con l'APK di prova.
if (!local && site.origin === 'https://quadriamo-alpha.pages.dev') {
  const dir = resolve(root, 'dist-alpha/.well-known')
  mkdirSync(dir, { recursive: true })
  copyFileSync(new URL('./assetlinks.json', import.meta.url), resolve(dir, 'assetlinks.json'))
}
process.stdout.write('Alpha build ready for review; no publication performed.\n')

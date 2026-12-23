// L'iscrizione alle notifiche appartiene a un account: si tiene solo finché è lui quello collegato.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ store: new Map<string, unknown>(), session: null as string | null, rpc: vi.fn(async (_n: string, _a: unknown) => ({ error: null as unknown })), hold: null as Promise<void> | null }))
vi.mock('idb-keyval', () => ({ get: async (k: string) => h.store.get(k), set: async (k: string, v: unknown) => { h.store.set(k, v) }, del: async (k: string) => { h.store.delete(k) } }))
vi.mock('../sync/offlineSession', () => ({ storedAuthSession: () => h.session ? { user: { id: h.session } } : null }))
vi.mock('../sync/client', () => ({ AUTH_KEY: 'k', AUTH_NAMESPACE: 'n', supabase: {} }))
vi.mock('../sync/scopedClient', () => ({ scopedClient: (l: { assert: () => void }) => { l.assert(); return { rpc: async (n: string, a: unknown) => { const r = h.rpc(n, a); if (h.hold) await h.hold; l.assert(); return r } } } }))

const SCOPE = 'http://synthetic.invalid/'
let sub: { endpoint: string; unsubscribe: () => Promise<boolean>; toJSON: () => object } | null, count = 0, close: ReturnType<typeof vi.fn>
const memory = new Map<string, string>()

beforeEach(() => {
  h.store.clear(); h.rpc.mockClear(); h.hold = null; memory.clear(); sub = null; count = 0; close = vi.fn()
  const reg = { scope: SCOPE, active: { scriptURL: SCOPE + 'sw-account-v2.js' }, waiting: null, installing: null, unregister: async () => true,
    getNotifications: async () => [{ close }],
    pushManager: { getSubscription: async () => sub, subscribe: async () => (sub = { endpoint: `https://push.invalid/${++count}`, unsubscribe: async () => { sub = null; return true }, toJSON: () => ({ keys: { p256dh: 'p', auth: 'a' } }) }) } }
  vi.stubGlobal('location', { origin: 'http://synthetic.invalid' })
  vi.stubGlobal('navigator', { onLine: true, serviceWorker: { getRegistrations: async () => [reg], getRegistration: async () => reg, ready: Promise.resolve(reg) } })
  vi.stubGlobal('localStorage', { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => { memory.set(k, v) }, removeItem: (k: string) => { memory.delete(k) } })
  vi.stubGlobal('Notification', { permission: 'granted', requestPermission: async () => 'granted' }); vi.stubGlobal('PushManager', class {})
})
afterEach(() => { vi.unstubAllGlobals(); vi.resetModules() })

async function load() {
  const { ENV } = await import('../env')
  Object.assign(ENV, { name: 'production', vapidKey: 'AAAA', supabase: { url: 'https://db.invalid', key: 'k', ref: 'db' } })
  const push = await import('./push'), scope = await import('../store/scope')
  const go = async (owner: string | null, kind: 'account' | 'guest' = owner ? 'account' : 'guest') => { h.session = owner; scope.activateScope({ environment: 'production', backend: 'https://db.invalid', kind, owner }); await push.quarantinePersonalPush() }
  return { ...push, ...scope, go }
}
const binding = () => h.store.get('quadriamo.push') as { owner: string } | undefined

it('accendendole l’iscrizione è legata all’account e arriva al server', async () => {
  const p = await load(); await p.go('A')
  expect(await p.enablePush('it')).toBe(true)
  expect(binding()?.owner).toBe('A')
  expect(h.rpc.mock.calls[0][0]).toBe('save_push_subscription')
  expect(await p.pushEnabled()).toBe(true)
})

it('riaprire l’app con lo stesso account non annulla l’iscrizione, neanche nel passaggio prima dell’accesso', async () => {
  const p = await load(); await p.go('A'); await p.enablePush('it')
  const endpoint = sub!.endpoint; close.mockClear()
  p.activateScope({ environment: 'locked', backend: 'none', kind: 'guest', owner: null }); await p.quarantinePersonalPush()
  await p.go('A')
  expect(sub?.endpoint).toBe(endpoint); expect(binding()?.owner).toBe('A'); expect(close).not.toHaveBeenCalled()
})

it('uscendo si annulla tutto; rientrando si riaccendono da sole', async () => {
  const p = await load(); await p.go('A'); await p.enablePush('it'); close.mockClear()
  await p.go(null)
  expect(sub).toBeNull(); expect(binding()).toBeUndefined(); expect(close).toHaveBeenCalled()
  await p.go('A'); await p.syncPush('it')
  expect(binding()?.owner).toBe('A'); expect(sub?.endpoint).toBe('https://push.invalid/2')
})

it('un altro account sullo stesso telefono non eredita le notifiche', async () => {
  const p = await load(); await p.go('A'); await p.enablePush('it')
  await p.go('B'); await p.syncPush('it')
  expect(sub).toBeNull(); expect(binding()).toBeUndefined(); expect(await p.pushEnabled()).toBe(false)
})

it('se l’account cambia durante un controllo già partito, il controllo si ripete per quello nuovo', async () => {
  const p = await load(); await p.go('A'); await p.enablePush('it')
  const running = p.quarantinePersonalPush()
  h.session = 'B'; p.activateScope({ environment: 'production', backend: 'https://db.invalid', kind: 'account', owner: 'B' })
  await running; await p.quarantinePersonalPush()
  expect(sub).toBeNull(); expect(binding()).toBeUndefined()
})

it('se si cambia account mentre si stanno accendendo, non resta nessuna iscrizione', async () => {
  const p = await load(); await p.go('A')
  let release!: () => void; h.hold = new Promise(r => { release = r })
  const enabling = p.enablePush('it').catch(() => false)
  await vi.waitFor(() => expect(h.rpc).toHaveBeenCalled())
  await p.go('B'); release()
  expect(await enabling).toBe(false); await p.quarantinePersonalPush()
  expect(sub).toBeNull(); expect(binding()).toBeUndefined()
})

it('spegnendole si cancellano dal server e non si riaccendono da sole', async () => {
  const p = await load(); await p.go('A'); await p.enablePush('it'); await p.disablePush()
  expect(h.rpc.mock.calls.at(-1)![0]).toBe('remove_push_subscription')
  expect(sub).toBeNull(); await p.syncPush('it'); expect(sub).toBeNull()
})

it('se il server rifiuta, non resta un’iscrizione a metà', async () => {
  const p = await load(); await p.go('A'); h.rpc.mockResolvedValueOnce({ error: { message: 'no' } })
  await expect(p.enablePush('it')).rejects.toBeTruthy()
  expect(sub).toBeNull(); expect(binding()).toBeUndefined()
})

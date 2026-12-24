// Il service worker mostra una notifica solo se è per l'account collegato adesso su questo telefono.
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'
import { ISOLATION_PUSH_SCRIPT } from '../src/pushProtocol'

const A = { owner: 'A', prefix: 'q.v2/A/', endpoint: 'https://push.invalid/a' }, B = { owner: 'B', prefix: 'q.v2/B/', endpoint: 'https://push.invalid/b' }
// domani sull'orologio del telefono: in UTC, da mezzanotte all'una (o alle due), sarebbe ancora oggi
const t = new Date(Date.now() + 864e5), day = [t.getFullYear(), t.getMonth() + 1, t.getDate()].map(n => String(n).padStart(2, '0')).join('-')

function worker(store: Record<string, unknown>) {
  const handlers = new Map<string, (event: unknown) => void>()
  const shown: { title: string; body: string; tag: string; data: { url: string; id: string; u: string }; closed: boolean; close: () => void }[] = []
  const navigate = vi.fn(), openWindow = vi.fn(), postMessage = vi.fn()
  const hooks = { onShow: () => {} }
  const request = (result: unknown) => { const r = { result, onsuccess: null as null | (() => void) }; queueMicrotask(() => r.onsuccess?.()); return r }
  const objectStore = { get: (k: string) => request(store[k]), put: (v: unknown, k: string) => { store[k] = v; return request(k) } }
  runInNewContext(readFileSync('public/' + ISOLATION_PUSH_SCRIPT, 'utf8'), {
    indexedDB: { open: () => request({ transaction: () => ({ objectStore: () => objectStore }), close() {} }) },
    self: {
      addEventListener: (kind: string, fn: (e: unknown) => void) => handlers.set(kind, fn),
      registration: {
        scope: 'https://synthetic.invalid/',
        showNotification: async (title: string, o: { body: string; tag: string; data: never }) => {
          const n = { title, ...o, closed: false, close() { n.closed = true } }; shown.push(n); hooks.onShow()
        },
        getNotifications: async () => shown.filter(n => !n.closed),
      },
      location: { origin: 'https://synthetic.invalid' },
      clients: { matchAll: async () => [{ focus: vi.fn(), navigate, postMessage }], openWindow },
    }, URL, console, Intl, Promise,
  })
  const fire = async (kind: string, event: object) => {
    let pending: Promise<unknown> = Promise.resolve()
    handlers.get(kind)!({ ...event, waitUntil: (p: Promise<unknown>) => { pending = p } }); await pending
  }
  return { shown, hooks, navigate, push: (data: unknown) => fire('push', { data: { json: () => data } }), click: (data: unknown) => fire('notificationclick', { notification: { close() {}, data } }) }
}
const visible = (w: ReturnType<typeof worker>) => w.shown.filter(n => !n.closed)
const reminder = (u?: string) => ({ kind: 'reminder', u, lang: 'it', day, titles: ['Affitto'], url: 'https://synthetic.invalid/app/#/analysis/calendar' })

it('mostra il promemoria dell’account collegato, con l’importo preso solo dal suo archivio', async () => {
  const store: Record<string, unknown> = { 'quadriamo.push': A, 'q.v2/A/quadriamo.reminders': { lang: 'it', currency: 'EUR', amounts: { Affitto: 650 } },
    'q.v2/B/quadriamo.reminders': { lang: 'it', currency: 'EUR', amounts: { Affitto: 999 } } }
  const w = worker(store)
  await w.push(reminder('A'))
  expect(visible(w)).toHaveLength(1)
  expect(w.shown[0].title).toContain('Affitto')
  expect(w.shown[0].body).toMatch(/650/)
  expect(store['q.v2/A/quadriamo.inbox']).toHaveLength(1)
  expect(store['q.v2/B/quadriamo.inbox']).toBeUndefined()
})

it.each([['di un altro account', 'B'], ['senza destinatario', undefined]])('non mostra né conserva una notifica %s', async (_n, u) => {
  for (const kind of ['reminder', 'morning', 'nudge', 'news', 'message']) {
    const store: Record<string, unknown> = { 'quadriamo.push': A }
    const w = worker(store)
    await w.push({ ...reminder(u), kind, title: 'privato', body: 'privato' })
    expect(w.shown).toHaveLength(0)
    expect(Object.keys(store)).toEqual(['quadriamo.push'])
  }
})

it('non mostra niente se nessun account ha acceso le notifiche', async () => {
  const w = worker({}); await w.push(reminder('A')); expect(w.shown).toHaveLength(0)
})

it('se l’account cambia mentre la notifica arriva, la ritira', async () => {
  const store: Record<string, unknown> = { 'quadriamo.push': A }
  const w = worker(store)
  w.hooks.onShow = () => { store['quadriamo.push'] = B }
  await w.push(reminder('A'))
  expect(visible(w)).toHaveLength(0)
})

it('mattino e slancio usano i numeri dell’account collegato', async () => {
  const w = worker({ 'quadriamo.push': A, 'q.v2/A/quadriamo.morning': { lang: 'it', currency: 'EUR', end: day, items: [{ name: 'Vita', free: 40 }], streak: 5 } })
  await w.push({ kind: 'morning', u: 'A' }); await w.push({ kind: 'nudge', u: 'A' })
  expect(w.shown[0].body).toMatch(/Vita 20,00/)
  expect(w.shown[1].body).toContain('5 giorni')
})

it('il tocco apre la pagina giusta solo per il proprietario e solo dentro il sito', async () => {
  const w = worker({ 'quadriamo.push': A })
  const url = 'https://synthetic.invalid/app/#/analysis/calendar'
  await w.click({ url, id: '1', u: 'A' }); expect(w.navigate).toHaveBeenLastCalledWith(url)
  await w.click({ url, id: '1', u: 'B' }); expect(w.navigate).toHaveBeenLastCalledWith('./app/')
  await w.click({ url: 'https://altrove.invalid/', id: '1', u: 'A' }); expect(w.navigate).toHaveBeenLastCalledWith('./app/')
})

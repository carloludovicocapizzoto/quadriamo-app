import { afterEach, expect, it, vi } from 'vitest'
vi.mock('react-dom', () => ({ flushSync: (f: () => void) => f() }))
vi.mock('../../app/prefs', async original => ({ ...await original<object>(), getPrefs: () => ({ motion: 'full', haptics: false }) }))
import { turnPage } from './motion'

afterEach(() => vi.unstubAllGlobals())

// il browser può saltare la dissolvenza (scheda nascosta, un'altra subito dopo): la pagina cambia lo stesso, senza errori
it('una dissolvenza saltata non diventa un errore non gestito', async () => {
  const seen: unknown[] = [], on = (e: unknown) => seen.push(e)
  const node = (globalThis as unknown as { process: { on: (e: string, f: typeof on) => void; off: (e: string, f: typeof on) => void } }).process
  node.on('unhandledRejection', on)
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  vi.stubGlobal('document', { documentElement: { dataset: {} }, startViewTransition: (cb: () => void) => {
    cb()
    const skipped = () => Promise.reject(new DOMException('skipped', 'AbortError'))
    return { ready: skipped(), finished: skipped(), updateCallbackDone: Promise.resolve() }
  } })
  const update = vi.fn()
  turnPage(update, 'back')
  await new Promise(r => setTimeout(r, 20))
  node.off('unhandledRejection', on)
  expect(update).toHaveBeenCalledOnce()
  expect(seen).toEqual([])
})

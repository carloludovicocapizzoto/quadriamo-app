import { beforeEach, expect, test } from 'vitest'
import { deviceId, setStatsConsent, statsConsent, statsId } from './device'

const m = new Map<string, string>()
globalThis.localStorage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } as unknown as Storage
beforeEach(() => m.clear())

test('senza risposta non c’è consenso', () => { expect(statsConsent()).toBeNull() })

test('la risposta resta, con data e ora', () => {
  setStatsConsent('yes')
  expect(statsConsent()).toBe('yes')
  expect(Date.parse(JSON.parse(m.get('quadriamo.stats.v3')!).at)).toBeGreaterThan(0)
})

test('richiesta di prima: il sì si chiede di nuovo, il no resta no', () => {
  m.set('quadriamo.stats.v2', 'yes'); expect(statsConsent()).toBeNull()
  m.set('quadriamo.stats.v2', 'no'); expect(statsConsent()).toBe('no')
})

test('il codice delle statistiche non è quello del dispositivo e un no lo cancella', () => {
  setStatsConsent('yes')
  const id = statsId()
  expect(id).not.toBe(deviceId())
  expect(statsId()).toBe(id)
  setStatsConsent('no')
  expect(m.has('quadriamo.statsId')).toBe(false)
})

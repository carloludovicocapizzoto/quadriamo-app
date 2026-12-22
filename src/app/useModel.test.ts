import { afterEach, expect, it, vi } from 'vitest'
import { todayIso } from '../engine'
import { watchDayChange } from './useModel'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('aggiorna il giorno locale a mezzanotte e dopo più giorni in sospensione', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 59))
  vi.stubGlobal('document', new EventTarget())
  const dates: string[] = []
  const stop = watchDayChange(() => dates.push(todayIso()))
  vi.advanceTimersByTime(1000)
  expect(dates).toEqual(['2027-01-01'])
  vi.setSystemTime(new Date(2027, 0, 4, 23, 59, 59))
  document.dispatchEvent(new Event('visibilitychange'))
  vi.advanceTimersByTime(1000)
  expect(dates).toEqual(['2027-01-01', '2027-01-04', '2027-01-05'])
  stop()
  expect(vi.getTimerCount()).toBe(0)
  document.dispatchEvent(new Event('visibilitychange'))
  expect(dates).toHaveLength(3)
})

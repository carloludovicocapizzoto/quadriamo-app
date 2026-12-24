import { afterEach, expect, it, vi } from 'vitest'
import { downloadFile } from './download'

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

it('il nome del file porta il giorno del telefono, anche subito dopo mezzanotte', () => {
  vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 24, 0, 30))
  const a = { href: '', download: '', click: vi.fn() }
  vi.stubGlobal('document', { createElement: () => a })
  vi.stubGlobal('URL', { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} })
  downloadFile('quadriamo', 'json', '{}', 'application/json')
  expect(a.download).toBe('quadriamo-2026-12-24.json')
})

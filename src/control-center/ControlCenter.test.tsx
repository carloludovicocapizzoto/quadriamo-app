import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ControlCenter } from './ControlCenter'

describe('Control Center Alpha', () => {
  it('anteprima: cinque schede, dati inventati, nessun importo', () => {
    const h = renderToString(<ControlCenter />)
    for (const x of ['Control Center Alpha', 'Rilascio', 'Tester', 'Portafoglio', 'Salute', 'Registro', 'Backup cifrato', 'dati inventati']) expect(h).toContain(x)
    expect(h).not.toMatch(/€|\$/)
  })
})

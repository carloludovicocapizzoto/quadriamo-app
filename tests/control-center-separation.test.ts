// Il Control Center resta separabile: pagina solo locale, fuori dalle build, mai importato da app o admin.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('Control Center separato', () => {
  it('resta separato: nessuna build lo include e l’app e l’admin non lo importano', () => {
    const vite = readFileSync('vite.config.ts', 'utf8')
    expect(vite).not.toMatch(/centro|control-center/)
    for (const f of ['src/admin/AdminApp.tsx', 'src/app/AppShell.tsx', 'src/main.tsx']) expect(readFileSync(f, 'utf8')).not.toMatch(/control-center|ControlCenter/)
  })
  it('la pagina monta solo l’anteprima con dati inventati', () => {
    const main = readFileSync('src/control-center/main.tsx', 'utf8')
    expect(main).toMatch(/<ControlCenter \/>/)
    expect(main).not.toMatch(/<ControlCenterLive|supabase/)
  })
})

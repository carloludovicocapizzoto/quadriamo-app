// La cookie policy deve elencare tutto quello che app e sito salvano nel browser, in ogni lingua:
// una chiave nuova nel codice senza la sua riga nella pagina fa fallire questo test.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'

const ADMIN_ONLY = ['q.adminKey', 'q.setupManual']
// nomi che non salvano niente: il blocco tra schede (Web Locks)
const NOT_STORED = ['quadriamo.auth/']
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(f =>
  f.isDirectory() ? files(join(dir, f.name)) : /\.(ts|tsx|js)$/.test(f.name) && !f.name.includes('.test.') ? [join(dir, f.name)] : [])

test('la cookie policy elenca tutte le chiavi salvate nel browser, nelle 4 lingue', () => {
  const code = [...files('src'), ...files('public')].map(f => readFileSync(f, 'utf8')).join('\n')
    .replace(/new BroadcastChannel\([^)]*\)/g, '')   // un canale tra le schede aperte non salva niente
  const keys = [...new Set([...code.matchAll(/['"]((?:q|quadriamo)\.[A-Za-z]+(?:\.[A-Za-z0-9]+)?)['"]/g)].map(m => m[1]))]
    .filter(k => !ADMIN_ONLY.includes(k))
  // chiavi composte (es. 'q.auth.v1/' + account): nella pagina stanno come «q.auth.v1/…»
  const prefixes = [...new Set([...code.matchAll(/['"`]((?:q|quadriamo)\.[A-Za-z0-9.]+\/)/g)].map(m => m[1]))].filter(k => !NOT_STORED.includes(k))
  expect(prefixes).toEqual(expect.arrayContaining(['q.auth.v1/', 'q.v2/', 'quadriamo.data.v2/']))
  expect(keys.length).toBeGreaterThan(20)
  const page = readFileSync('public/cookie.html', 'utf8')
  for (const lang of ['it', 'en', 'fr', 'es']) {
    const section = page.split(`<section data-lang="${lang}">`)[1]?.split('</section>')[0] ?? ''
    const listed = section.split(/[\s,<>]+/)
    expect(keys.filter(k => !listed.includes(k)), lang).toEqual([])
    expect(prefixes.filter(k => !listed.includes(`${k}…`)), lang).toEqual([])
  }
})

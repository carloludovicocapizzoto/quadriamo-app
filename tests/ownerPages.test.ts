import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

// Partita IVA, REA e PEC possono mancare: ogni campo sta con la sua etichetta in un blocco che pages.js nasconde se è vuoto.
it.each(['privacy', 'terms', 'recesso', 'cookie'])('%s: i dati facoltativi del titolare spariscono con l’etichetta', page => {
  const html = readFileSync(`public/${page}.html`, 'utf8')
  const all = html.match(/data-owner="(vat|rea|pec)"/g) ?? []
  const wrapped = html.match(/<span data-if-owner="(vat|rea|pec)">[^<]+<span data-owner="\1">[^<]*<\/span><\/span>/g) ?? []
  expect(wrapped).toHaveLength(all.length)
})

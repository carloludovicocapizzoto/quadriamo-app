import { describe, expect, it, vi } from 'vitest'
import en from './en'
import es from './es'
import fr from './fr'
import itDict from './it'
import { detectLang, moneyFormat, preferredLang } from './core'

describe('i18n', () => {
  it('every language has every key, none empty', () => {
    for (const d of [itDict, fr, es]) {
      expect(Object.keys(d).sort()).toEqual(Object.keys(en).sort())
      expect(Object.values(d).every(v => v.trim().length > 0)).toBe(true)
    }
  })
  it('Profile streak has distinct singular and plural forms in all four languages', () => {
    for (const d of [itDict, en, fr, es]) {
      expect(d['prof.streakLineOne'].replace('{n}', '1')).not.toBe(d['prof.streakLine'].replace('{n}', '1'))
      expect(d['prof.streakLine'].replace('{n}', '2')).toContain('2')
    }
  })
  // regola del progetto: solo regole, mai «intelligenza artificiale» né la parola nell'interfaccia, in nessuna lingua
  it('no text says AI / IA / artificial intelligence', () => {
    // maiuscole: la sigla (AI, IA), non la preposizione italiana «ai» («Vai ai movimenti»)
    const banned = (v: string) => /\b(AI|IA)\b/.test(v) || /intelligen(za|ce|cia) artifici/i.test(v)
    for (const d of [itDict, en, fr, es]) {
      const hits = Object.entries(d).filter(([, v]) => banned(v))
      expect(hits.map(([k]) => k)).toEqual([])
    }
  })
  it('picks the browser language, falls back to English', () => {
    expect(detectLang(['it-IT', 'en'])).toBe('it')
    expect(detectLang(['fr-CA'])).toBe('fr')
    expect(detectLang(['de-DE', 'es-ES'])).toBe('es')
    expect(detectLang(['de-DE'])).toBe('en')
  })
  it('ignora preferenze corrotte che non sono nomi di dizionari', () => {
    vi.stubGlobal('localStorage', { getItem: () => 'constructor' })
    vi.stubGlobal('navigator', { languages: ['es-ES'] })
    try { expect(preferredLang()).toBe('es') } finally { vi.unstubAllGlobals() }
  })
  it('riusa il formato degli importi solo per la stessa lingua e valuta', () => {
    expect(moneyFormat('it', 'EUR')).toBe(moneyFormat('it', 'EUR'))
    expect(moneyFormat('it', 'EUR').format(1234.56)).toContain('1.234,56')
    expect(moneyFormat('en', 'EUR').format(1234.56)).toContain('1,234.56')
    expect(moneyFormat('it', 'JPY').resolvedOptions().maximumFractionDigits).toBe(0)
  })
})

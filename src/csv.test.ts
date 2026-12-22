import { describe, expect, it } from 'vitest'
import { csvCell } from './csv'

describe('csvCell', () => {
  it('neutralizes formula-like text after control, whitespace, BOM and zero-width prefixes', () => {
    for (const value of ['=1+1', '  =1+1', '\u0000@SUM(A1)', '\uFEFF-1+1', '\u200B+1', '\ttext']) {
      expect(csvCell(value)).toBe(`'${value}`)
    }
  })

  it('keeps negative numbers numeric and quotes CSV delimiters', () => {
    expect(csvCell(-12.5)).toBe('-12.5')
    expect(csvCell('a,b')).toBe('"a,b"')
    expect(csvCell('a;b', ';')).toBe('"a;b"')
    expect(csvCell('a"b')).toBe('"a""b"')
  })
})

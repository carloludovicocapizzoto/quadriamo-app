/** CSV cells containing user text are prefixed so spreadsheet apps treat formulas as text. */
export function csvCell(value: unknown, separator: ',' | ';' = ',') {
  const raw = value == null ? '' : String(value)
  const startsWithFormula = typeof value === 'string' && (() => {
    const first = raw.charCodeAt(0)
    if (first === 9 || first === 10 || first === 13) return true
    let i = 0
    while (i < raw.length) {
      const code = raw.charCodeAt(i)
      if (code <= 0x20 || code === 0xfeff || code === 0x200b) { i++; continue }
      const char = raw[i]
      return char === '=' || char === '+' || char === '-' || char === '@'
    }
    return false
  })()
  const text = startsWithFormula ? `'${raw}` : raw
  return text.includes('"') || text.includes('\r') || text.includes('\n') || text.includes(',') || text.includes(';') || text.includes(separator)
    ? `"${text.replace(/"/g, '""')}"`
    : text
}

/** CSV cells containing user text are prefixed so spreadsheet apps treat formulas as text. */
export function csvCell(value: unknown, separator: ',' | ';' = ',') {
  const raw = value == null ? '' : String(value)
  const text = typeof value === 'string' && /^(?:[\u0000-\u0020\uFEFF\u200B]*[=+\-@]|[\t\r\n])/.test(raw) ? `'${raw}` : raw
  return /["\r\n,;]/.test(text) || text.includes(separator)
    ? `"${text.replace(/"/g, '""')}"`
    : text
}

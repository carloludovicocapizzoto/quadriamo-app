import { makeDate } from '../../engine/dates'

/** Fa scaricare un file creato sul momento; al nome si aggiunge la data di oggi. */
export function downloadFile(name: string, ext: 'csv' | 'json', content: string, type: string) {
  const now = new Date()
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([content], { type }))
  a.download = `${name}-${makeDate(now.getFullYear(), now.getMonth() + 1, now.getDate())}.${ext}`
  a.click()
  URL.revokeObjectURL(a.href)
}

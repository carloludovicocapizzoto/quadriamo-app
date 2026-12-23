import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../i18n'
import dict from '../../i18n/it'
import { Legacy } from './NewsScreen'

const html = (items: null | undefined) => renderToStaticMarkup(<I18nProvider start={{ lang: 'it', dict }}><Legacy items={items} now={0} /></I18nProvider>)
afterEach(() => vi.unstubAllGlobals())

it('chiede la connessione solo quando manca davvero', () => {
  vi.stubGlobal('navigator', { onLine: false })
  expect(html(null)).toContain(dict['news.offHint'])
  vi.stubGlobal('navigator', { onLine: true })
  expect(html(null)).toContain(dict['news.none'])
  expect(html(null)).not.toContain(dict['news.offHint'])
})

it('mentre cerca nelle testate mostra il caricamento, non un errore', () => {
  vi.stubGlobal('navigator', { onLine: true })
  expect(html(undefined)).toContain('news-loading')
  expect(html(undefined)).not.toContain(dict['news.none'])
})

import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { I18nProvider } from '../i18n'
import dict from '../i18n/it'
import { NewsPage } from './NewsPage'
import { NewsScreen } from '../ui/screens/NewsScreen'

vi.mock('../env', () => ({ ENV: { name: 'alpha', base: '/', flags: { cloud: new Set(['news']) } } }))
vi.mock('../sync/client', () => { throw Error('Il sito pubblico non deve avviare una sessione') })

it('mostra i consigli pubblici senza sessione, anche con le notizie attive per gli invitati', () => {
  const html = renderToStaticMarkup(<I18nProvider start={{ lang: 'it', dict }}><NewsPage /></I18nProvider>)
  expect(html).toContain('href="/app/"')
  expect(html).toContain('news-tips')
  expect(html).not.toContain('news-loading')
})

it('conserva il caricamento del feed per la schermata interna abilitata', () => {
  const html = renderToStaticMarkup(<I18nProvider start={{ lang: 'it', dict }}>
    <NewsScreen isolatedPreview={false} onAction={() => {}} />
  </I18nProvider>)
  expect(html).toContain('news-loading')
})

import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { I18nProvider } from '../i18n'
import { languageError, preferredLang, prepareI18n } from '../i18n/core'

/** Lo stesso avvio per app e Notizie. Se manca il primo modulo della lingua
 * non c'è ancora un provider da cui leggere il messaggio di errore. */
export function renderLocalized(children: ReactNode) {
  const root = createRoot(document.getElementById('root')!)
  const lang = preferredLang()
  document.documentElement.lang = lang
  void prepareI18n(lang).then(start => {
    root.render(<StrictMode><I18nProvider start={start}>{children}</I18nProvider></StrictMode>)
  }, () => {
    const reload = () => window.location.reload()
    window.addEventListener('online', reload, { once: true })
    const [message, retry] = languageError[lang]
    root.render(<main className="gate">
      <section className="gate-hero" role="alert">
        <h1 className="gate-word">Quadriamo<span>.</span></h1>
        <p>{message}</p>
        <button className="btn primary big-btn" onClick={reload}>{retry}</button>
      </section>
    </main>)
  })
}

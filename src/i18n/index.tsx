import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { I18nContext, LANG_KEY, languageError, moneyFormat, prepareI18n, type I18n, type I18nStart, type Lang } from './core'
import { local } from '../storage'
import { shownAmount } from '../engine/bankNumbers'

function dateFormatter(lang: Lang): I18n['date'] {
  const formats = new Map<string, Intl.DateTimeFormat>()
  return (iso, opts = { day: 'numeric', month: 'short' }) => {
    const key = JSON.stringify(opts)
    let format = formats.get(key)
    if (!format) {
      format = new Intl.DateTimeFormat(lang, { ...opts, timeZone: 'UTC' })
      formats.set(key, format)
    }
    return format.format(new Date(iso + 'T00:00:00Z'))
  }
}

export function I18nProvider({ start, children }: { start: I18nStart; children: ReactNode }) {
  const [{ lang, dict }, setCurrent] = useState(start)
  const request = useRef(0)
  const [failed, setFailed] = useState(false)
  useEffect(() => { document.documentElement.lang = lang }, [lang])
  useEffect(() => {
    if (!failed) return
    const timer = setTimeout(() => setFailed(false), 5000)
    return () => clearTimeout(timer)
  }, [failed])
  const value = useMemo<I18n>(() => ({
    lang,
    setLang: l => {
      const id = ++request.current
      setFailed(false)
      // Solo l'ultima scelta, una volta disponibile, vale anche per le aperture successive.
      void prepareI18n(l).then(next => {
        if (request.current !== id) return
        local.set(LANG_KEY, l)
        setCurrent(next)
      }, () => { if (request.current === id) setFailed(true) })
    },
    t: (key, vars) => {
      let s: string = dict[key] ?? ''
      for (const [k, v] of Object.entries(vars ?? {})) s = s.replaceAll(`{${k}}`, String(v))
      return s
    },
    // separatore delle migliaia anche a 4 cifre (1.330,11 €), come nelle app delle banche
    // il meno è quello tipografico (−), come nei movimenti e nei testi, non il trattino di Intl; zero è sempre zero, mai «−0,00 €»
    money: (n, currency) => moneyFormat(lang, currency)
      .formatToParts(shownAmount(n, currency)).map(p => p.type === 'minusSign' ? '−' : p.value).join(''),
    date: dateFormatter(lang),
  }), [lang, dict])
  return <I18nContext.Provider value={value}>
    {children}
    {failed && <div className="toast" role="alert">{languageError[lang][0]}</div>}
  </I18nContext.Provider>
}

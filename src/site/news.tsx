// Pagina Notizie del sito (/notizie/): lo stesso componente delle Notizie dell'app (sezioni, filtri, ricerca, podcast, consigli),
// dentro l'intestazione del sito. Le azioni dei consigli portano all'app. Stesso design system, stesso sfondo della sezione.
import '../styles/index.css'
import { applyPrefs } from '../app/prefs'
import { renderLocalized } from '../app/start'
import { NewsPage } from './NewsPage'

applyPrefs()
document.documentElement.dataset.section = 'news'

renderLocalized(<NewsPage />)

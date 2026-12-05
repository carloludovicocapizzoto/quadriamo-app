import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../design/index.css'
import './admin.css'

// l'admin ha lo sfondo del Profilo (grafite, ardesia): è la parte "di servizio" dello stesso prodotto
document.documentElement.dataset.section = 'profile'
import { AdminApp } from './AdminApp'

createRoot(document.getElementById('root')!).render(<StrictMode><AdminApp /></StrictMode>)

// Control Center Alpha, pagina a sé (/centro/ in npm run dev). Per ora solo dati inventati: ControlCenterLive esiste ed è
// provato, ma non si monta finché non ci sono il portale separato, l'accesso con MFA e le funzioni cc_* sul server.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../design/index.css'
import '../admin/admin.css'
import './control-center.css'
import { ControlCenter } from './ControlCenter'

document.documentElement.dataset.section = 'profile'
createRoot(document.getElementById('root')!).render(<StrictMode><ControlCenter /></StrictMode>)

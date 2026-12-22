// La mappa del Profilo: sezioni e voci, in ordine. La schermata principale si disegna da qui, e il titolo di ogni pagina
// è l'etichetta della sua voce. Una funzione nuova (Face ID, autenticazione a due fattori, sessioni) è una riga in più,
// e compare solo quando `when` dice che funziona davvero su questo dispositivo/account.
import type { ProfilePage } from '../../profile/pages'
import type { Dict } from '../../i18n/en'
import type { Prefs } from '../../app/prefs'
import { cloudFeature } from '../../features'
import { ENV } from '../../env'

export interface Ctx {
  signedIn: boolean
  isAdmin: boolean
  prefs: Prefs
  contactEmail: string
  version: string
  unread: number                    // notifiche non lette nel centro notifiche
  notifyPaused: boolean             // notifiche personali sospese (Alpha)
  privacyUrl: string
  termsUrl: string
  t: (k: keyof Dict) => string
  invite: () => void
  openAdmin: () => void
}

export type Item = { label: keyof Dict; when?: (c: Ctx) => boolean; danger?: boolean; detail?: (c: Ctx) => string } & (
  | { page: ProfilePage; value?: (c: Ctx) => string | null }
  | { href: (c: Ctx) => string }
  | { toggle: (c: Ctx) => { on: boolean; onChange: (on: boolean) => void } }
  | { action: (c: Ctx) => void }
  | { info: (c: Ctx) => string }
)

// Tre sezioni corte: il budget, l'account con le preferenze, i dati con l'aiuto. Le pagine che non stanno in elenco
// (when: () => false) si aprono da dentro un'altra: Regole dal Budget, Notifiche dal Centro notifiche, Segnala dall'Aiuto,
// Licenze, privacy e termini dalla riga in fondo al Profilo.
// Le funzioni che usano un servizio del server compaiono solo dove l'ambiente lo serve (features.ts): nell'Alpha
// niente Budget comune, inviti e pagamento.
export const SECTIONS: { title: keyof Dict; items: Item[] }[] = [
  { title: 'prof.sec.budget', items: [
    { page: 'budget', label: 'prof.budget' },
    { page: 'capital', label: 'prof.capital' },
    { page: 'recurring', label: 'prof.recurring' },
    { page: 'yearCost', label: 'yc.title', when: () => false },   // si apre da Abbonamenti
    { page: 'goals', label: 'prof.goalsPage' },
    { page: 'documents', label: 'prof.documents' },
    { page: 'rules', label: 'prof.rules', when: () => false },     // dentro Budget, regola e categorie
    { page: 'shared', label: 'prof.shared', when: () => cloudFeature('shared') },
  ] },
  { title: 'prof.sec.app', items: [
    { page: 'personal', label: 'prof.personal' },
    { page: 'security', label: 'prof.security', when: c => c.signedIn },
    // nell'Alpha il pagamento non c'è: il piano è una riga sola, senza pagina
    { page: 'plan', label: 'prof.plan', when: () => ENV.name !== 'alpha' },
    { info: () => 'Free', label: 'prof.plan', detail: c => c.t('pro.notReady'), when: () => ENV.name === 'alpha' },
    { page: 'appearance', label: 'prof.appearance', value: c => c.t(`theme.${c.prefs.theme}`) },
    { page: 'language', label: 'prof.language' },
    { page: 'inbox', label: 'prof.notifications', value: c => c.unread ? String(c.unread) : c.notifyPaused ? c.t('prof.notifPaused') : null },
    { page: 'notifications', label: 'prof.notifySettings', when: () => false },   // dal Centro notifiche
    { page: 'accessibility', label: 'prof.accessibility' },
    { page: 'motion', label: 'prof.motion', when: () => false },  // dentro Accessibilità
    { page: 'legal', label: 'prof.legal', when: () => false },    // privacy e termini: dalla riga in fondo
  ] },
  { title: 'prof.sec.more', items: [
    { page: 'data', label: 'prof.exportImport' },
    { page: 'quadrino', label: 'prof.quadrino' },
    { page: 'help', label: 'prof.help', when: () => false },          // da Chiedi a Quadrino
    { page: 'feedback', label: 'prof.feedback', when: () => false },  // dal Centro assistenza
    { href: c => `mailto:${c.contactEmail}`, label: 'prof.contact', when: c => !!c.contactEmail },
    { action: c => c.invite(), label: 'beta.invite', when: () => cloudFeature('invite') },
    { page: 'licenses', label: 'prof.licenses', when: () => false },  // dalla riga in fondo
    { action: c => c.openAdmin(), label: 'admin.open', when: c => c.isAdmin },
    { page: 'delete', label: 'prof.delete', danger: true, when: c => c.signedIn },
    { page: 'delete', label: 'prof.deleteLocal', danger: true, when: c => !c.signedIn },
  ] },
]

/** Titolo di una pagina: l'etichetta della voce che la apre (i giorni di fila non sono in elenco: si aprono dalla riga con la fiamma). */
export function pageLabel(page: ProfilePage, signedIn: boolean): keyof Dict {
  if (page === 'progress') return 'prof.streak'
  if (page === 'delete') return signedIn ? 'prof.delete' : 'prof.deleteLocal'
  for (const s of SECTIONS) for (const i of s.items) if ('page' in i && i.page === page) return i.label
  return 'nav.profile'
}

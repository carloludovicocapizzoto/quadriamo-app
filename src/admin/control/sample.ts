// Dati inventati per l'anteprima del Control Center (/admin/?centro=1): nessun dato reale, nessun importo.
import { RELEASE_STEPS, type ControlState, type Health } from './model'

const at = (daysAgo: number, h = 10) => new Date(Date.UTC(2026, 11, 5 - daysAgo, h, 15)).toISOString()

export function sampleControl(): ControlState {
  return {
    steps: RELEASE_STEPS.map(s => ({ ...s, done_at: null, done_by: null, note: null })),
    testers: [
      { email: 'tester.a@esempio.it', last_seen: at(0, 9), app_version: '0.21.0', sync: 'ok' },
      { email: 'tester.b@esempio.it', last_seen: at(1, 18), app_version: '0.21.0', sync: 'ok' },
      { email: 'tester.c@esempio.it', last_seen: at(3, 12), app_version: '0.20.4', sync: 'upgrade' },
      { email: 'tester.d@esempio.it', last_seen: at(9, 20), app_version: '0.19.2', sync: 'blocked' },
      { email: 'tester.e@esempio.it', last_seen: null, app_version: null, sync: 'ok' },
    ],
    portfolio: [],
    audit: [],
  }
}

export const sampleHealth: Health = { day: '2026-12-05', rejected: 3, upgrade_required: 2, near_limit: 1,
  reasons: { 'Versione dell’app troppo vecchia': 2, 'Revisione non aggiornata (riprova)': 1 } }

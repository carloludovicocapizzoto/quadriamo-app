import { navigatorLock } from '@supabase/supabase-js'

// Serializza il rinnovo della stessa generazione tra schede. Dopo logout o cambio
// account il nuovo client non deve attendere la vecchia richiesta di rete.
// Il CAS di authStorage resta separato e rifiuta le risposte tardive.
export function authLock(storage: { generation: () => string | null }) {
  if (typeof window === 'undefined' || !navigator.locks) return {}
  return {
    lock: <T,>(name: string, timeout: number, run: () => Promise<T>) => {
      const generation = storage.generation()
      if (!generation) return run()
      // Solo l'identificatore casuale, mai credenziali o dati dell'utente nel nome del lock.
      const id = /^[\da-f-]{36}$/i.test(generation) ? generation : 'legacy'
      return navigatorLock(name + '/' + id, timeout, run)
    },
    lockAcquireTimeout: -1,
  }
}

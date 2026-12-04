// Gli stati di Quadrino: gli stessi nomi e le stesse durate della «scheda per l'artista 3D» (tabella «Pose e animazioni»,
// colonna «Nome nel file»). Della scheda manca qui solo `spin`, la giravolta facoltativa (tolta: il disegno di oggi è
// solo di fronte).
// È l'unico elenco: il disegno di oggi (QuadrinoArt.tsx + quadrino.css, classi `act-<id>` e `is-<id>`) e il file che
// consegnerà l'artista (Rive o Lottie) si richiamano con questi nomi, così il cambio di disegno non tocca il resto dell'app.
// Nessun testo qui: le frasi le scrive l'app, in quattro lingue.

/** Gesti: partono dal riposo e ci tornano. `ms` = durata (dalla scheda). */
export const GESTURES = {
  wave: 1700,      // Saluto
  toss: 1600,      // Lancio della moneta
  look: 1800,      // Guarda lontano
  march: 1600,     // Marcia sul posto
  dance: 2000,     // Balletto
  scratch: 1800,   // Si gratta la testa
  stretch: 1800,   // Stiracchiata
  jump: 900,       // Salto
  party: 1800,     // Festa: due salti di gioia, la moneta che gira
  nod: 900,        // Annuisce (oggi solo la testina della pillola)
} as const
export type QuadrinoGesture = keyof typeof GESTURES

/** Pose che si tengono finché servono. `rest` è il riposo (respira e sbatte gli occhi); `worried` resta finché c'è un
 *  problema vero nel mese (nella pagina di Quadrino a figura intera, nelle pillole solo la testina). */
export const POSES = ['rest', 'think', 'point', 'party', 'worried'] as const
export type QuadrinoPose = typeof POSES[number]

/** Quelli che fa da solo ogni pochi secondi, e quelli con cui reagisce a un tocco (la giravolta no: il disegno è solo di fronte). */
export const IDLE_GESTURES = ['wave', 'toss', 'look', 'march', 'dance', 'scratch', 'stretch'] as const satisfies readonly QuadrinoGesture[]
export const POKE_GESTURES = ['jump', 'toss', 'wave', 'dance'] as const satisfies readonly QuadrinoGesture[]


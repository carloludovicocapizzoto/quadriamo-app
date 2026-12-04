// Quadrino, il nostro omino: disegnato da zero (nessun personaggio esistente), giacca blu, ciuffo castano e la moneta
// d'oro con le quattro parti. Solo vettoriale, niente immagini. È uno «scheletro» con le articolazioni vere: spalle,
// gomiti, anche e ginocchia ruotano ognuna attorno al suo punto (styles/features/quadrino.css), così può usare braccia e
// gambe come una persona. La faccia cambia: sorriso, bocca aperta, «oh», sopracciglia che si alzano.
// I colori sono fissi: è un personaggio, non cambia con il tema.
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { reducedMotion } from '../../app/prefs'
import { GESTURES, IDLE_GESTURES, POKE_GESTURES, type QuadrinoPose } from './states'

const SKIN = '#F3C2A0', SKIN_D = '#E0A47F', HAIR_D = '#2F1D10'
const JACKET = '#3B5BDB', JACKET_D = '#2C46B5', JACKET_DD = '#22379A'
const PANTS = '#2F3440', PANTS_D = '#23272F'
const G = (id: string) => `url(#qd-g-${id})`

/**
 * Luci e ombre morbide (la «via di mezzo» grafica, 3 dicembre 2026): sfumature per pelle, capelli, giacca, moneta e
 * scarpe, con la luce che arriva da in alto a sinistra. Si disegnano una volta sola per tutta l'app (AppShell): ogni
 * Quadrino le usa per nome. L'SVG è minuscolo ma non nascosto, altrimenti il browser non mostra le sfumature.
 */
export function QuadrinoDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }} aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="qd-g-skin" cx=".38" cy=".3" r=".85"><stop offset="0" stopColor="#FFDCC6"/><stop offset=".55" stopColor="#F3C2A0"/><stop offset="1" stopColor="#D9996F"/></radialGradient>
        <linearGradient id="qd-g-hair" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stopColor="#71492C"/><stop offset=".5" stopColor="#4A2F1B"/><stop offset="1" stopColor="#2A190D"/></linearGradient>
        <linearGradient id="qd-g-jacket" x1="0" y1="0" x2="1" y2=".35"><stop offset="0" stopColor="#7590F4"/><stop offset=".45" stopColor="#3B5BDB"/><stop offset="1" stopColor="#263DA3"/></linearGradient>
        <radialGradient id="qd-g-coin" cx=".34" cy=".3" r=".8"><stop offset="0" stopColor="#FFF1BE"/><stop offset=".5" stopColor="#F2B93B"/><stop offset="1" stopColor="#B07816"/></radialGradient>
        <linearGradient id="qd-g-shoe" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFFFFF"/><stop offset="1" stopColor="#D9D3C8"/></linearGradient>
        <radialGradient id="qd-g-ground" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#000" stopOpacity=".32"/><stop offset="1" stopColor="#000" stopOpacity="0"/></radialGradient>
        <radialGradient id="qd-g-shine" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#fff" stopOpacity=".55"/><stop offset="1" stopColor="#fff" stopOpacity="0"/></radialGradient>
      </defs>
    </svg>
  )
}

/** Un pezzo di braccio o di gamba con volume: il colore, una riga di luce sul lato sinistro e una d'ombra sul destro. */
function Limb({ d, w, color, light, dark }: { d: [number, number, number, number]; w: number; color: string; light: string; dark: string }) {
  const [x1, y1, x2, y2] = d
  const len = Math.hypot(x2 - x1, y2 - y1) || 1
  const px = (-(y2 - y1) / len) * w * .27, py = ((x2 - x1) / len) * w * .27   // perpendicolare, verso sinistra
  const line = (ox: number, oy: number) => `M${x1 + ox} ${y1 + oy} L${x2 + ox} ${y2 + oy}`
  return <g>
    <path d={line(0, 0)} stroke={color} strokeWidth={w} strokeLinecap="round"/>
    <path d={line(-px, -py)} stroke={dark} strokeWidth={w * .32} strokeLinecap="round" opacity=".85"/>
    <path d={line(px, py)} stroke={light} strokeWidth={w * .22} strokeLinecap="round" opacity=".7"/>
  </g>
}

function Head() {
  return (
    <g>
      {/* orecchie e viso, con un lato in ombra */}
      <ellipse cx="86" cy="84" rx="6" ry="9" fill={SKIN}/><ellipse cx="154" cy="84" rx="6" ry="9" fill={SKIN_D}/>
      <ellipse cx="87" cy="85" rx="2.6" ry="4.5" fill={SKIN_D}/><ellipse cx="153" cy="85" rx="2.6" ry="4.5" fill="#C98E6B"/>
      <path d="M86 80 C86 54 100 42 120 42 C140 42 154 54 154 80 C154 104 140 118 120 118 C100 118 86 104 86 80 Z" fill={G('skin')}/>
      <path d="M140 52 C150 62 154 72 154 82 C154 104 140 118 120 118 C134 108 142 92 140 52 Z" fill="#D9996F" opacity=".45"/>
      <ellipse cx="108" cy="62" rx="12" ry="7" fill={G('shine')}/>
      {/* capelli: ciuffo all'insù che rimbalza */}
      <g className="qd-hair">
        <path d="M85 74 C82 44 104 30 124 32 C146 33 160 48 156 76 C150 64 142 58 132 60 C134 50 126 44 118 50 C110 46 100 52 98 60 C92 62 88 66 85 74 Z" fill={G('hair')}/>
        <path d="M118 33 C124 20 138 18 146 22 C136 24 130 30 128 38 Z" fill={G('hair')}/>
        <path d="M132 60 C142 58 150 64 156 76 C158 62 154 50 146 42 C146 52 140 58 132 60 Z" fill={HAIR_D}/>
        <path d="M104 40 q10-6 22-4" stroke="#6B4428" strokeWidth="2.5" strokeLinecap="round" fill="none" opacity=".8"/>
      </g>
      <g className="qd-brows">
        <path className="qd-brow-l" d="M100 70 q7-5 14-1" stroke="#3A2414" strokeWidth="3" strokeLinecap="round" fill="none"/>
        <path className="qd-brow-r" d="M126 69 q7-4 14 1" stroke="#3A2414" strokeWidth="3" strokeLinecap="round" fill="none"/>
      </g>
      <g className="qd-eyes">
        <ellipse cx="107" cy="82" rx="6.5" ry="7.5" fill="#fff"/><ellipse cx="133" cy="82" rx="6.5" ry="7.5" fill="#fff"/>
        <g className="qd-pupils">
          <circle cx="108.5" cy="83" r="4" fill="#5A3A22"/><circle cx="134.5" cy="83" r="4" fill="#5A3A22"/>
          <circle cx="108.5" cy="83" r="2" fill="#17181A"/><circle cx="134.5" cy="83" r="2" fill="#17181A"/>
          <circle cx="110" cy="81.4" r="1.3" fill="#fff"/><circle cx="136" cy="81.4" r="1.3" fill="#fff"/>
        </g>
      </g>
      <path d="M120 86 q-3 8 1 10 q3 1 5-1" stroke="#D18F69" strokeWidth="2.4" strokeLinecap="round" fill="none"/>
      <circle cx="99" cy="96" r="6" fill="#F08C7A" opacity=".35"/><circle cx="141" cy="96" r="6" fill="#F08C7A" opacity=".35"/>
      {/* quattro bocche: si vede quella dello stato (sorriso di base) */}
      <g className="qd-m-smile">
        <path d="M108 101 Q120 113 132 101 Q120 106 108 101 Z" fill="#7A2E22"/>
        <path d="M112 102.6 Q120 106 128 102.6 L127 104.6 Q120 107.6 113 104.6 Z" fill="#fff"/>
      </g>
      <g className="qd-m-open">
        <path d="M106 99 Q120 120 134 99 Q120 104 106 99 Z" fill="#7A2E22"/>
        <path d="M110 100.6 Q120 104 130 100.6 L129 103 Q120 106 111 103 Z" fill="#fff"/>
        <ellipse cx="120" cy="110.5" rx="6" ry="3.2" fill="#E0675A"/>
      </g>
      <g className="qd-m-worry"><path d="M110 105 q5-4 10 0 t10 0" stroke="#7A2E22" strokeWidth="3" strokeLinecap="round" fill="none"/></g>
      <g className="qd-m-o"><ellipse cx="121" cy="104" rx="4.5" ry="5.5" fill="#7A2E22"/><ellipse cx="121" cy="106" rx="2.6" ry="2" fill="#E0675A"/></g>
    </g>
  )
}

/** Gli occhi seguono il dito o il mouse (le pupille si spostano di un paio di punti verso il puntatore). */
function useEyes(ref: RefObject<SVGSVGElement | null>) {
  useEffect(() => {
    const el = ref.current
    if (!el || reducedMotion()) return
    let frame = 0
    const move = (e: PointerEvent) => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const b = el.getBoundingClientRect()
        const dx = e.clientX - (b.left + b.width / 2), dy = e.clientY - (b.top + b.height * (el.classList.contains('qd-head') ? .5 : .2))
        const d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 240)
        el.style.setProperty('--ex', `${(dx / d) * 2.2 * k}px`); el.style.setProperty('--ey', `${(dy / d) * 1.8 * k}px`)
      })
    }
    window.addEventListener('pointermove', move, { passive: true })
    return () => { window.removeEventListener('pointermove', move); cancelAnimationFrame(frame) }
  }, [ref])
}

/** Solo la testa (per le pillole e le risposte); con `follow` ti guarda. */
export function QuadrinoHead({ size = 40, className = '', follow = false, worried = false }: { size?: number; className?: string; follow?: boolean; worried?: boolean }) {
  if (worried) className += ' is-worried'
  return follow ? <FollowHead size={size} className={className} />
    : <svg className={`qd-head ${className}`} viewBox="80 26 80 96" width={size} height={size * 1.2} aria-hidden="true"><Head /></svg>
}
function FollowHead({ size, className }: { size: number; className: string }) {
  const ref = useRef<SVGSVGElement>(null)
  useEyes(ref)
  return <svg ref={ref} className={`qd-head ${className}`} viewBox="80 26 80 96" width={size} height={size * 1.2} aria-hidden="true"><Head /></svg>
}

const Hand = ({ x, y, flip = false }: { x: number; y: number; flip?: boolean }) => (
  <g>
    <circle cx={x} cy={y} r="7.5" fill={G('skin')}/>
    <ellipse cx={x + (flip ? -5.5 : 5.5)} cy={y - 4} rx="3" ry="4.4" fill={SKIN} stroke={SKIN_D} strokeWidth="1"/>
    <path d={`M${x - 4} ${y + 3} q4 3 8 0`} stroke={SKIN_D} strokeWidth="1.2" strokeLinecap="round" fill="none"/>
  </g>
)
const Shoe = ({ x, y, dir }: { x: number; y: number; dir: 1 | -1 }) => (
  <g>
    <path d={`M${x - 8 * dir} ${y - 6} q${-2 * dir} 14 ${6 * dir} 16 h${22 * dir} q${7 * dir} 0 ${5 * dir} -7 q${-3 * dir} -9 ${-18 * dir} -10 z`} fill={G('shoe')}/>
    <path d={`M${x - 6 * dir} ${y + 8} h${26 * dir}`} stroke="#D8D2C6" strokeWidth="3" strokeLinecap="round"/>
    <path d={`M${x - 3 * dir} ${y + 2} l${12 * dir} 1`} stroke="#DD5A12" strokeWidth="3" strokeLinecap="round"/>
  </g>
)

/** Le pose (dalla scheda per l'artista: ui/quadrino/states.ts). */
export type QuadrinoMood = QuadrinoPose
type Act = typeof IDLE_GESTURES[number] | typeof POKE_GESTURES[number]
const pick = <T,>(list: readonly T[], not?: T) => { const l = list.filter(x => x !== not); return l[Math.floor(Math.random() * l.length)] }

/**
 * La figura intera. A riposo sta in piedi con la moneta in mano; da solo, ogni pochi secondi, fa un gesto (saluta,
 * lancia la moneta, si guarda intorno, marcia sul posto, balla, si gratta la testa, si stiracchia); con gli occhi segue
 * il dito o il mouse. Ogni volta che `poke` cambia (un tocco) reagisce (salto, lancio, saluto o balletto: niente
 * giravolte, il disegno è solo di fronte). `think`: guarda la moneta e ci pensa; `point`: indica la risposta;
 * `party`: festa (due salti); `worried`: preoccupato (testa giù, braccia basse). Con «riduci movimento» sta fermo.
 */
export function QuadrinoFigure({ height = 200, className = '', mood = 'rest', poke = 0, lively = true }: {
  height?: number; className?: string; mood?: QuadrinoMood; poke?: number; lively?: boolean
}) {
  const ref = useRef<SVGSVGElement>(null)
  const [act, setAct] = useState<Act | null>(null)
  const last = useRef<Act | null>(null)
  const timer = useRef(0)
  const play = useCallback((a: Act) => {
    last.current = a; setAct(a)
    window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setAct(null), GESTURES[a])
  }, [])
  // un gesto ogni 3–6 secondi, il primo è un saluto
  useEffect(() => {
    if (!lively || reducedMotion()) return
    let id = window.setTimeout(function next() {
      play(last.current ? pick(IDLE_GESTURES, last.current) : 'wave')
      id = window.setTimeout(next, 3200 + Math.random() * 3000)
    }, 700)
    return () => { window.clearTimeout(id); window.clearTimeout(timer.current) }
  }, [lively, play])
  // un tocco: una reazione a caso (diversa dall'ultima)
  useEffect(() => { if (poke && !reducedMotion()) play(pick(POKE_GESTURES, last.current ?? undefined)) }, [poke, play])
  useEyes(ref)
  const shown = mood === 'rest' ? act : null
  return (
    <svg ref={ref} className={`qd-figure is-${mood}${shown ? ` act-${shown}` : ''} ${className}`} viewBox="-10 0 270 420"
      height={height} width={height * 270 / 420} aria-hidden="true">
      <ellipse className="qd-shadow" cx="120" cy="404" rx="62" ry="9" fill={G('ground')}/>
      <g className="qd-body">
        {/* gamba sinistra e destra: coscia, ginocchio, scarpa */}
        <g className="qd-leg qd-th-l">
          <Limb d={[108, 226, 104, 300]} w={19} color={PANTS} light="#4A5162" dark={PANTS_D} />
          <g className="qd-sh-l">
            <Limb d={[104, 300, 102, 366]} w={17} color={PANTS} light="#4A5162" dark={PANTS_D} />
            <path d="M96 352 h13" stroke={PANTS_D} strokeWidth="4" strokeLinecap="round"/>
            <Shoe x={102} y={370} dir={-1} />
          </g>
        </g>
        <g className="qd-leg qd-th-r">
          <Limb d={[132, 226, 136, 300]} w={19} color={PANTS_D} light="#3A404D" dark="#16181D" />
          <g className="qd-sh-r">
            <Limb d={[136, 300, 138, 366]} w={17} color={PANTS_D} light="#3A404D" dark="#16181D" />
            <path d="M132 352 h13" stroke="#1A1D23" strokeWidth="4" strokeLinecap="round"/>
            <Shoe x={138} y={370} dir={1} />
          </g>
        </g>
        <path d="M92 230 Q120 240 148 230 L148 238 Q120 246 92 238 Z" fill="#000" opacity=".22"/>
        {/* braccio sinistro, dietro al busto */}
        <g className="qd-ua-l">
          <Limb d={[94, 138, 90, 184]} w={14} color={JACKET_D} light="#4F6CE0" dark="#1D2F86" />
          <g className="qd-fa-l">
            <Limb d={[90, 184, 88, 222]} w={13} color={JACKET_D} light="#4F6CE0" dark="#1D2F86" />
            <path d="M88.4 218 L88 224" stroke={JACKET_DD} strokeWidth="14" strokeLinecap="round"/>
            <Hand x={88} y={231} flip />
          </g>
        </g>
        {/* busto: giacca con colletto, cerniera, taschino con le quattro parti, cintura */}
        <path d="M92 132 Q120 120 148 132 L151 226 Q120 234 89 226 Z" fill={G('jacket')}/>
        <path d="M128 124 Q140 126 148 132 L151 226 Q140 230 130 231 Z" fill={JACKET_D} opacity=".55"/>
        <ellipse cx="104" cy="140" rx="12" ry="6" fill={G('shine')}/>
        <path d="M108 128 Q120 136 132 128 Q120 132 108 128 Z" fill="#000" opacity=".18"/>
        <path d="M100 150 Q104 190 98 222" stroke="#5B77E8" strokeWidth="3" strokeLinecap="round" fill="none" opacity=".7"/>
        <path d="M110 124 L120 142 L130 124 Q120 120 110 124 Z" fill="#F5F3EE"/>
        <path d="M108 124 L120 146 L104 138 Z M132 124 L120 146 L136 138 Z" fill={JACKET_DD}/>
        <path d="M120 142 V230" stroke={JACKET_DD} strokeWidth="2"/>
        <rect x="128" y="162" width="14" height="14" rx="3" fill={JACKET_D}/>
        <rect x="130" y="164" width="4.5" height="4.5" rx="1" fill="#DD5A12"/><rect x="136" y="164" width="4.5" height="4.5" rx="1" fill="#C93F8E"/>
        <rect x="130" y="170" width="4.5" height="4.5" rx="1" fill="#0E96A3"/><rect x="136" y="170" width="4.5" height="4.5" rx="1" fill="#9FB2FF"/>
        <path d="M89 216 Q120 224 151 216 L151 228 Q120 236 89 228 Z" fill={JACKET_DD}/>
        <rect x="114" y="112" width="12" height="16" rx="5" fill={SKIN_D}/>
        <g className="qd-headg"><Head /></g>
        {/* braccio destro, davanti, con la moneta in mano */}
        <g className="qd-ua-r">
          <Limb d={[146, 138, 150, 184]} w={14} color={JACKET} light="#7590F4" dark={JACKET_D} />
          <g className="qd-fa-r">
            <Limb d={[150, 184, 152, 222]} w={13} color={JACKET} light="#7590F4" dark={JACKET_D} />
            <path d="M151.6 218 L152 224" stroke={JACKET_DD} strokeWidth="14" strokeLinecap="round"/>
            <g className="qd-coin">
              <circle cx="160" cy="242" r="17" fill={G('coin')}/>
              <path d="M160 225 a17 17 0 0 1 0 34 a20 20 0 0 0 0-34z" fill="#B07816" opacity=".55"/>
              <ellipse cx="154" cy="234" rx="5" ry="3" fill="#fff" opacity=".6" transform="rotate(-30 154 234)"/>
              <circle cx="160" cy="242" r="12" fill="none" stroke="#B9811A" strokeWidth="1.8"/>
              <rect x="153" y="235" width="6" height="6" rx="1.4" fill="#DD5A12"/><rect x="161" y="235" width="6" height="6" rx="1.4" fill="#C93F8E"/>
              <rect x="153" y="243" width="6" height="6" rx="1.4" fill="#0E96A3"/><rect x="161" y="243" width="6" height="6" rx="1.4" fill="#3B5BDB"/>
              <path className="qd-spark" d="M180 228 l5-4 M183 242 l7 0 M174 218 l2-6" stroke="#F2B93B" strokeWidth="2.5" strokeLinecap="round"/>
            </g>
            <Hand x={152} y={231} />
          </g>
        </g>
      </g>
    </svg>
  )
}

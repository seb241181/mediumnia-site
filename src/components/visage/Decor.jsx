import { teinte } from '../../lib/visageGuide.js'

// Décors en brume, peints par le navigateur : la couleur ressentie teinte tout.
const hasard = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x) }

function Foret({ t }) {
  const arbres = [...Array(18)].map((_, i) => {
    const loin = i < 7
    const cote = i % 2
    const x = loin ? 12 + i * 62 : (cote ? 300 : -12) + ((i - 7) >> 1) * 19 + hasard(i) * 8
    return { x, l: loin ? 7 + hasard(i) * 5 : 8 + hasard(i + 3) * 9, c: loin ? t[2] : t[3], o: loin ? 0.4 : 0.55, h: loin ? 60 : 0, p: (hasard(i + 9) - 0.5) * 16 }
  })
  return (
    <>
      {[...Array(15)].map((_, i) => <ellipse key={`f${i}`} cx={hasard(i + 40) * 420 - 10} cy={hasard(i + 60) * 130} rx={50 + hasard(i) * 40} ry={30 + hasard(i + 5) * 26} fill={i % 3 ? t[1] : t[2]} opacity=".5" filter="url(#vg-flou)" />)}
      {arbres.map((a, i) => <path key={i} d={`M${a.x} 500 L${a.x + a.l * 0.22 + a.p} ${a.h} L${a.x + a.l * 0.78 + a.p} ${a.h} L${a.x + a.l} 500Z`} fill={a.c} opacity={a.o} filter="url(#vg-doux)" />)}
    </>
  )
}
function Mer({ t }) {
  return (
    <>
      <circle cx="318" cy="128" r="70" fill="#fff" opacity=".9" filter="url(#vg-flou)" />
      <rect x="-10" y="262" width="420" height="250" fill={t[2]} opacity=".55" filter="url(#vg-doux)" />
      {[...Array(26)].map((_, i) => <ellipse key={i} cx={hasard(i) * 400} cy={272 + i * 8.5} rx={26 + hasard(i + 8) * 58} ry={1.4 + i * 0.09} fill={i % 3 ? '#fff' : t[3]} opacity={i % 3 ? 0.7 : 0.3} />)}
    </>
  )
}
function Montagne({ t }) {
  return (
    <>
      <path d="M-10 250 L55 130 L92 178 L150 72 L214 180 L262 118 L330 40 L420 190 L420 500 L-10 500Z" fill={t[1]} opacity=".8" filter="url(#vg-doux)" />
      <path d="M126 115 L150 72 L179 122 L166 115 L157 128 L147 113 L138 124Z M301 81 L330 40 L356 81 L344 76 L336 92 L326 77 L314 90Z" fill="#fff" opacity=".75" filter="url(#vg-doux)" />
      <path d="M-10 330 L40 218 L98 300 L160 240 L240 330 L322 206 L420 320 L420 500 L-10 500Z" fill={t[2]} opacity=".62" filter="url(#vg-doux)" />
      <path d="M-10 420 L70 330 L150 410 L260 360 L350 312 L420 380 L420 500 L-10 500Z" fill={t[3]} opacity=".34" filter="url(#vg-doux)" />
    </>
  )
}
function Etoiles({ t }) {
  return (
    <>
      <rect width="400" height="500" fill="url(#vg-nuit)" />
      <path d="M-20 210 C80 120 160 170 230 90 S360 10 430 40" stroke="#fff" strokeWidth="52" opacity=".28" fill="none" filter="url(#vg-flou)" />
      {[...Array(80)].map((_, i) => <circle key={i} cx={hasard(i) * 400} cy={hasard(i + 200) ** 1.2 * 420} r={0.7 + hasard(i + 90) * 1.9} fill="#fff" opacity={0.55 + hasard(i + 7) * 0.45} />)}
      {[[52, 70], [342, 118], [366, 250], [28, 236]].map(([x, y]) => <path key={x} d={`M${x} ${y - 11} L${x + 2} ${y - 2} L${x + 11} ${y} L${x + 2} ${y + 2} L${x} ${y + 11} L${x - 2} ${y + 2} L${x - 11} ${y} L${x - 2} ${y - 2}Z`} fill={t[0]} />)}
    </>
  )
}
function Lumiere({ t }) {
  return (
    <>
      <circle cx="200" cy="245" r="215" fill="url(#vg-aura)" />
      {[...Array(24)].map((_, i) => <path key={i} d="M200 245 L196 -40 L204 -40Z" fill="#fff" opacity={i % 2 ? 0.3 : 0.5} transform={`rotate(${i * 15 + hasard(i) * 6} 200 245)`} filter="url(#vg-doux)" />)}
      <ellipse cx="200" cy="385" rx="92" ry="150" fill="#fff" opacity=".85" filter="url(#vg-flou)" />
      <ellipse cx="200" cy="205" rx="52" ry="66" fill="#fff" filter="url(#vg-flou)" />
      <ellipse cx="200" cy="205" rx="34" ry="46" fill="#fffdf4" filter="url(#vg-flou)" />
      {[...Array(34)].map((_, i) => <circle key={`p${i}`} cx={hasard(i + 3) * 400} cy={hasard(i + 33) * 480} r={0.8 + hasard(i) * 2.2} fill={i % 3 ? '#fff' : t[3]} opacity=".8" />)}
    </>
  )
}
const LIEUX = { foret: Foret, mer: Mer, montagne: Montagne, etoiles: Etoiles }

export default function Decor({ couleur, lieux, cote, lumiere }) {
  const t = teinte(couleur)
  // Le ciel étoilé se peint derrière l'autre lieu ; deux paysages se fondent au milieu.
  const [Un, Deux] = [...lieux].sort((a, b) => (b === 'etoiles') - (a === 'etoiles')).map((l) => LIEUX[l])
  const x = cote === 'gauche' ? 96 : cote === 'droite' ? 304 : 200
  return (
    <svg viewBox="0 0 400 500" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-hidden="true">
      <defs>
        <filter id="vg-flou" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="16" /></filter>
        <filter id="vg-doux" x="-30%" y="-10%" width="160%" height="120%"><feGaussianBlur stdDeviation="2.4" /></filter>
        <linearGradient id="vg-ciel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={t[1]} /><stop offset=".55" stopColor={t[0]} /><stop offset="1" stopColor="#fff" /></linearGradient>
        <linearGradient id="vg-nuit" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={t[3]} /><stop offset=".6" stopColor={t[2]} /><stop offset="1" stopColor={t[1]} /></linearGradient>
        <radialGradient id="vg-aura"><stop offset="0" stopColor="#fff" /><stop offset=".45" stopColor={t[0]} stopOpacity=".85" /><stop offset="1" stopColor={t[1]} stopOpacity="0" /></radialGradient>
        <radialGradient id="vg-halo"><stop offset="0" stopColor="#fff" /><stop offset=".64" stopColor="#fff" stopOpacity=".96" /><stop offset=".83" stopColor="#fff" stopOpacity=".55" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
        <radialGradient id="vg-rayon"><stop offset="0" stopColor={t[1]} stopOpacity=".9" /><stop offset="1" stopColor={t[1]} stopOpacity="0" /></radialGradient>
        <linearGradient id="vg-fondu"><stop offset=".34" stopColor="#000" /><stop offset=".66" stopColor="#fff" /></linearGradient>
        <mask id="vg-moitie" maskUnits="userSpaceOnUse" x="-20" y="-20" width="440" height="560"><rect x="-20" y="-20" width="440" height="560" fill="url(#vg-fondu)" /></mask>
        <linearGradient id="vg-brume" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#fff" /></linearGradient>
      </defs>
      <rect width="400" height="500" fill="url(#vg-ciel)" />
      {Un && <Un t={t} />}
      {Deux && <g mask="url(#vg-moitie)"><Deux t={t} /></g>}
      <circle cx={x} cy="110" r="190" fill="url(#vg-rayon)" opacity=".7" />
      {lumiere
        ? <Lumiere t={t} />
        : <ellipse cx="200" cy="318" rx="170" ry="232" fill="url(#vg-halo)" />}
      <rect y="380" width="400" height="120" fill="url(#vg-brume)" />
    </svg>
  )
}

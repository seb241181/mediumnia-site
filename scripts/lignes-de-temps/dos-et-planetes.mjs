import { GOLD } from './pinceaux.mjs'

const f = (v) => Math.round(v * 10) / 10

// Dos du jeu, blanc et doré : la ChronoSphère et ses 58 étoiles.
export function dos(c) {
  c.add(`<rect width="600" height="900" fill="${c.lin([[0, '#fffefa'], [0.5, '#fbf3dd'], [1, '#f3e2b4']], 0, 0, 1, 1)}"/>`)
  c.orb(300, 450, 420, '#ffffff', 1)
  let filet = ''
  for (let i = -10; i < 26; i += 1) filet += `M${i * 40} 0L${i * 40 + 900} 900M${i * 40} 900L${i * 40 + 900} 0`
  c.add(`<path d="${filet}" stroke="${GOLD}" stroke-width=".8" opacity=".28"/>`)
  c.orb(300, 450, 330, '#fffdf6', 1)
  c.add(`<rect x="26" y="26" width="548" height="848" rx="26" fill="none" stroke="${GOLD}" stroke-width="5"/><rect x="42" y="42" width="516" height="816" rx="18" fill="none" stroke="${GOLD}" stroke-width="1.6"/>`)
  for (const [x, y] of [[66, 66], [534, 66], [66, 834], [534, 834]]) c.spark(x, y, 26, '#d9a83e', '#ffe9a8')
  c.chrono(300, 450, 218, { n: 12, opacity: 0.95 })
  c.add(`<circle cx="300" cy="450" r="150" fill="${c.rad([[0, '#ffffff'], [0.6, '#fdf4d8'], [1, '#e8cd86']], 0.36, 0.3, 0.8)}" stroke="${GOLD}" stroke-width="3"/>`)
  for (let i = 0; i < 58; i += 1) { const r = 136 * Math.sqrt((i + 0.6) / 58); const a = i * 2.399963; c.add(`<circle cx="${f(300 + Math.cos(a) * r)}" cy="${f(450 + Math.sin(a) * r)}" r="${i % 7 ? 3 : 5}" fill="#c2912f"/>`) }
  for (const turn of [-24, 24]) c.add(`<ellipse cx="300" cy="450" rx="238" ry="70" fill="none" stroke="${GOLD}" stroke-width="3.4" transform="rotate(${turn} 300 450)"/>`)
  for (const [x, y, r] of [[82, 546, 11], [518, 354, 15], [517, 547, 9], [82, 354, 8]]) c.add(`<circle cx="${x}" cy="${y}" r="${r}" fill="${GOLD}" stroke="#a97b22" stroke-width="1.4"/>`)
  c.spark(300, 150, 44, '#d9a83e', '#ffe9a8'); c.spark(300, 750, 44, '#d9a83e', '#ffe9a8')
}

const ASTRES = {
  soleil: { tones: ['#fffbe0', '#ffd860', '#ef9a26'], bands: '#fff2a8', freq: '0.03 0.03', halo: '#ffd55a' },
  lune: { tones: ['#ffffff', '#dfe3ee', '#9aa3bd'], bands: '#7f89a8', freq: '0.03 0.03' },
  mercure: { tones: ['#f1e8dc', '#b9a792', '#6f6257'], bands: '#5a4e45', freq: '0.045 0.045' },
  venus: { tones: ['#fff6dc', '#efc98a', '#b87b3e'], bands: '#fff3d0', freq: '0.012 0.04' },
  terre: { tones: ['#d8f3ff', '#3f96d8', '#163f86'], bands: '#4fae6c', freq: '0.022 0.024' },
  mars: { tones: ['#ffd9b8', '#d9683e', '#7c2c20'], bands: '#7a2f22', freq: '0.025 0.035' },
  jupiter: { tones: ['#fff3dc', '#dfae7c', '#8f5a3a'], bands: '#a1603c', freq: '0.006 0.075', spot: '#c65a3a' },
  saturne: { tones: ['#fff4d2', '#e6c37c', '#9c6f30'], bands: '#b98a45', freq: '0.005 0.08', ring: true },
  uranus: { tones: ['#f0ffff', '#8fdce0', '#3b8fa6'], bands: '#e9ffff', freq: '0.006 0.03' },
  neptune: { tones: ['#d9ecff', '#4f7fe6', '#1f3a9c'], bands: '#a8d0ff', freq: '0.007 0.045' },
  pluton: { tones: ['#fff1e2', '#cfa98c', '#6d5348'], bands: '#fff6ea', freq: '0.02 0.026' },
}

export const NOMS_ASTRES = Object.keys(ASTRES)

// Un astre sur fond transparent, éclairé par la gauche ; viewBox 300 × 300.
export function astre(nom) {
  const { tones, bands, freq, halo, spot, ring } = ASTRES[nom]
  const r = ring ? 84 : halo ? 100 : 132
  const [br, bg, bb] = [1, 3, 5].map((i) => f(parseInt(bands.slice(i, i + 2), 16) / 2.55) / 100)
  const anneau = (d) => `<g transform="rotate(-18 150 150)" fill="none"><path d="${d}" stroke="url(#or)" stroke-width="17" opacity=".95"/><path d="${d}" stroke="#fff6da" stroke-width="2.4" transform="translate(0 -1)"/></g>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300" width="300" height="300"><defs>
<radialGradient id="corps" cx=".34" cy=".3" r=".82"><stop offset="0" stop-color="${tones[0]}"/><stop offset=".5" stop-color="${tones[1]}"/><stop offset="1" stop-color="${tones[2]}"/></radialGradient>
<radialGradient id="ombre" cx=".32" cy=".3" r=".86"><stop offset=".5" stop-color="${tones[2]}" stop-opacity="0"/><stop offset="1" stop-color="${tones[2]}" stop-opacity="${halo ? 0.1 : 0.85}"/></radialGradient>
<radialGradient id="halo"><stop offset=".55" stop-color="${halo || '#fff'}" stop-opacity=".9"/><stop offset="1" stop-color="${halo || '#fff'}" stop-opacity="0"/></radialGradient>
<linearGradient id="or"><stop offset="0" stop-color="#caa055"/><stop offset=".5" stop-color="#f7e2ab"/><stop offset="1" stop-color="#b98a3c"/></linearGradient>
<clipPath id="rond"><circle cx="150" cy="150" r="${r}"/></clipPath>
<filter id="sol" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="4" seed="${nom.length * 7}"/><feColorMatrix values="0 0 0 0 ${br} 0 0 0 0 ${bg} 0 0 0 0 ${bb} 3.4 0 0 0 -1.45"/></filter></defs>
${halo ? '<circle cx="150" cy="150" r="149" fill="url(#halo)"/>' : ''}${ring ? anneau('M10 150A140 40 0 0 1 290 150') : ''}
<circle cx="150" cy="150" r="${r}" fill="url(#corps)"/><g clip-path="url(#rond)"><rect width="300" height="300" filter="url(#sol)" opacity=".62" transform="rotate(-12 150 150)"/>${spot ? `<ellipse cx="196" cy="192" rx="28" ry="15" fill="${spot}" opacity=".85" transform="rotate(-12 196 192)"/>` : ''}</g>
<circle cx="150" cy="150" r="${r}" fill="url(#ombre)"/><ellipse cx="${150 - r * 0.38}" cy="${150 - r * 0.45}" rx="${r * 0.26}" ry="${r * 0.16}" fill="#fff" opacity=".45" transform="rotate(-34 ${150 - r * 0.38} ${150 - r * 0.45})"/>
${ring ? anneau('M10 150A140 40 0 0 0 290 150') : ''}</svg>`
}

// Outils de dessin des 58 cartes de l'Oracle des Lignes de Temps.
// Chaque carte est un SVG 600 × 900 dessiné ici : aucune image extérieure.
export const W = 600
export const H = 900
export const GOLD = 'url(#gold)'
export const PALE = '#fff4cf'

const f = (value) => Math.round(value * 10) / 10

export class Toile {
  constructor(seed) {
    this.seed = seed * 7919 + 13
    this.defs = []
    this.body = []
    this.count = 0
  }

  rnd(min = 0, max = 1) {
    this.seed = (this.seed * 1103515245 + 12345) % 2147483648
    return min + (this.seed / 2147483648) * (max - min)
  }

  add(...parts) { this.body.push(...parts); return this }

  grad(kind, stops, attrs = '') {
    const id = `g${this.count += 1}`
    const list = stops.map(([offset, color, opacity = 1]) => `<stop offset="${offset}" stop-color="${color}" stop-opacity="${opacity}"/>`).join('')
    this.defs.push(`<${kind}Gradient id="${id}" ${attrs}>${list}</${kind}Gradient>`)
    return `url(#${id})`
  }
  lin(stops, x1 = 0, y1 = 0, x2 = 0, y2 = 1) { return this.grad('linear', stops, `x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"`) }
  rad(stops, cx = 0.5, cy = 0.5, r = 0.5) { return this.grad('radial', stops, `cx="${cx}" cy="${cy}" r="${r}"`) }

  // Ciel : dégradé, brumes colorées, poussière d'étoiles.
  sky(colors, { mist = [], stars = 90, freq = 0.0055 } = {}) {
    this.add(`<rect width="${W}" height="${H}" fill="${this.lin(colors.map((color, i) => [i / (colors.length - 1), color]))}"/>`)
    mist.forEach(([color, strength = 0.8], index) => {
      const id = `m${this.count += 1}`
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255)
      this.defs.push(`<filter id="${id}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="${freq * (1 + index * 0.45)} ${freq * 0.75}" numOctaves="5" seed="${Math.floor(this.rnd(1, 900))}"/><feColorMatrix values="0 0 0 0 ${f(r * 100) / 100} 0 0 0 0 ${f(g * 100) / 100} 0 0 0 0 ${f(b * 100) / 100} ${2.6 * strength} 0 0 0 ${-1.02 * strength}"/></filter>`)
      this.add(`<rect width="${W}" height="${H}" filter="url(#${id})" style="mix-blend-mode:screen"/>`)
    })
    this.stars(stars)
    return this
  }

  stars(n, y0 = 0, y1 = H, color = '#fff') {
    let out = ''
    for (let i = 0; i < n; i += 1) out += `<circle cx="${f(this.rnd(0, W))}" cy="${f(this.rnd(y0, y1))}" r="${f(this.rnd(0.4, 1.9))}" opacity="${f(this.rnd(0.25, 0.95))}"/>`
    return this.add(`<g fill="${color}">${out}</g>`)
  }

  // Lumière douce.
  orb(x, y, r, color = '#ffe9a8', opacity = 0.9) {
    return this.add(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${this.rad([[0, color, opacity], [0.45, color, opacity * 0.35], [1, color, 0]])}"/>`)
  }
  ell(x, y, rx, ry, color, opacity = 0.8) {
    return this.add(`<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(ry)}" fill="${this.rad([[0, color, opacity], [0.5, color, opacity * 0.4], [1, color, 0]])}"/>`)
  }

  blur(content, size = 8, opacity = 1) {
    return this.add(`<g filter="url(#b${size})" opacity="${opacity}">${content}</g>`)
  }

  // Trait lumineux : un halo flou sous un trait net.
  line(d, w = 3, color = GOLD, glow = '#ffd76a', extra = '') {
    if (glow) this.add(`<path d="${d}" fill="none" stroke="${glow}" stroke-width="${w * 3.2}" stroke-linecap="round" stroke-linejoin="round" opacity=".55" filter="url(#b8)" ${extra}/>`)
    return this.add(`<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`)
  }
  fill(d, color, extra = '') { return this.add(`<path d="${d}" fill="${color}" ${extra}/>`) }
  solid(d, color, glow, size = 18) {
    if (glow) this.add(`<path d="${d}" fill="${glow}" opacity=".7" filter="url(#b${size})"/>`)
    return this.fill(d, color)
  }
  ring(x, y, r, w = 1.4, opacity = 0.8, color = GOLD, extra = '') {
    return this.add(`<circle cx="${x}" cy="${y}" r="${f(r)}" fill="none" stroke="${color}" stroke-width="${w}" opacity="${opacity}" ${extra}/>`)
  }

  spark(x, y, r, color = '#fffbe8', glow = '#ffe08a') {
    this.orb(x, y, r * 1.5, glow, 0.75)
    const k = r * 0.09
    return this.add(`<path d="M${f(x)} ${f(y - r)}Q${f(x + k)} ${f(y - k)} ${f(x + r)} ${f(y)}Q${f(x + k)} ${f(y + k)} ${f(x)} ${f(y + r)}Q${f(x - k)} ${f(y + k)} ${f(x - r)} ${f(y)}Q${f(x - k)} ${f(y - k)} ${f(x)} ${f(y - r)}Z" fill="${color}"/>`)
  }

  rays(x, y, r1, r2, n, { w = 2, color = GOLD, opacity = 0.7, alt = 0.7, turn = 0 } = {}) {
    let d = ''
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2 + turn
      const end = i % 2 ? r1 + (r2 - r1) * alt : r2
      d += `M${f(x + Math.cos(a) * r1)} ${f(y + Math.sin(a) * r1)}L${f(x + Math.cos(a) * end)} ${f(y + Math.sin(a) * end)}`
    }
    return this.add(`<path d="${d}" stroke="${color}" stroke-width="${w}" stroke-linecap="round" opacity="${opacity}"/>`)
  }

  // Signature du jeu : cercles du temps, graduations et étoiles reliées.
  chrono(x, y, r, { n = 12, opacity = 0.55, web = true, turn = -Math.PI / 2, color = GOLD } = {}) {
    const pts = Array.from({ length: n }, (_, i) => [x + Math.cos(turn + (i / n) * 2 * Math.PI) * r, y + Math.sin(turn + (i / n) * 2 * Math.PI) * r])
    let d = ''
    if (web) for (let i = 0; i < n; i += 1) for (const jump of [Math.floor(n / 3), Math.floor(n / 2) - 1]) { const p = pts[i]; const q = pts[(i + jump) % n]; d += `M${f(p[0])} ${f(p[1])}L${f(q[0])} ${f(q[1])}` }
    let ticks = ''
    for (let i = 0; i < 72; i += 1) { const a = (i / 72) * 2 * Math.PI; const k = i % 6 ? 1.035 : 1.06; ticks += `M${f(x + Math.cos(a) * r * 1.015)} ${f(y + Math.sin(a) * r * 1.015)}L${f(x + Math.cos(a) * r * k)} ${f(y + Math.sin(a) * r * k)}` }
    return this.add(`<g opacity="${opacity}" stroke="${color}" fill="none"><path d="${d}" stroke-width=".7" opacity=".6"/><path d="${ticks}" stroke-width="1"/><circle cx="${x}" cy="${y}" r="${f(r)}" stroke-width="1.6"/><circle cx="${x}" cy="${y}" r="${f(r * 1.08)}" stroke-width=".8"/><circle cx="${x}" cy="${y}" r="${f(r * 0.9)}" stroke-width=".7"/><g fill="${PALE}" stroke="none">${pts.map((p) => `<circle cx="${f(p[0])}" cy="${f(p[1])}" r="3.4"/>`).join('')}</g></g>`)
  }

  dust(x, y, spread, n, color = '#ffe08a', max = 3) {
    let out = ''
    for (let i = 0; i < n; i += 1) {
      const a = this.rnd(0, Math.PI * 2); const d = Math.sqrt(this.rnd()) * spread
      out += `<circle cx="${f(x + Math.cos(a) * d)}" cy="${f(y + Math.sin(a) * d)}" r="${f(this.rnd(0.6, max))}" opacity="${f(this.rnd(0.35, 1))}"/>`
    }
    return this.add(`<g fill="${color}">${out}</g>`)
  }

  // Cristal à facettes, pointe en haut.
  crystal(x, y, w, h, tones = ['#ffffff', '#d7ecff', '#9cc4ee', '#6f9bd0'], turn = 0) {
    const [a, b, c, d] = tones
    return this.add(`<g transform="translate(${f(x)} ${f(y)}) rotate(${turn})"><path d="M0 ${-h}L${w} ${-h * 0.62}L${w * 0.8} 0L0 0Z" fill="${c}"/><path d="M0 ${-h}L${-w} ${-h * 0.62}L${-w * 0.8} 0L0 0Z" fill="${b}"/><path d="M0 ${-h}L${w * 0.34} ${-h * 0.6}L${w * 0.28} 0L${-w * 0.3} 0L${-w * 0.36} ${-h * 0.6}Z" fill="${a}" opacity=".85"/><path d="M0 ${-h}L${w} ${-h * 0.62}L${w * 0.34} ${-h * 0.6}ZM0 ${-h}L${-w} ${-h * 0.62}L${-w * 0.36} ${-h * 0.6}Z" fill="${d}" opacity=".45"/></g>`)
  }

  // Main ouverte, doigts vers le haut ; (x, y) = poignet.
  hand(x, y, scale, turn, color, { flip = 1, glow = '#ffe9a8', spread = 1 } = {}) {
    const fingers = [[-34, -92, -52 * spread, -176], [-12, -104, -18 * spread, -208], [11, -104, 16 * spread, -202], [32, -92, 46 * spread, -170]]
    const strokes = fingers.map(([a, b, c, d]) => `M${a} ${b}L${f(c)} ${d}`).join('')
    const palm = 'M-22 40Q-20 -4 -44 -46Q-52 -84 -40 -104Q0 -122 40 -102Q50 -70 38 -36Q24 -4 24 40Z'
    const thumb = 'M34 -34Q62 -56 80 -98'
    const make = (c, extra = 0) => `<g fill="${c}" stroke="${c}" stroke-linecap="round" stroke-linejoin="round"><path d="${palm}" stroke-width="${4 + extra}"/><path d="${strokes}" fill="none" stroke-width="${21 + extra}"/><path d="${thumb}" fill="none" stroke-width="${22 + extra}"/></g>`
    const at = `translate(${x} ${y}) rotate(${turn}) scale(${scale * flip} ${scale})`
    return this.add(`<g transform="${at}" filter="url(#b18)" opacity=".85">${make(glow, 14)}</g>`, `<g transform="${at}">${make(color)}</g>`)
  }

  // Silhouette debout ; (x, y) = pieds.
  body_(x, y, scale, color, { arms = 'down', glow = '#ffe9a8' } = {}) {
    const limbs = { down: 'M-27 -205Q-46 -165 -42 -112M27 -205Q46 -165 42 -112', open: 'M-25 -205Q-62 -190 -88 -150M25 -205Q62 -190 88 -150', up: 'M-25 -205Q-62 -235 -78 -288M25 -205Q62 -235 78 -288' }[arms]
    const make = (c) => `<g fill="${c}" stroke="${c}" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="0" cy="-254" rx="18" ry="23" stroke="none"/><path d="M-7 -236L7 -236L8 -222L30 -210Q27 -160 21 -128Q28 -60 15 0L4 0L0 -104L-4 0L-15 0Q-28 -60 -21 -128Q-27 -160 -30 -210L-8 -222Z" stroke-width="3"/><path d="${limbs}" fill="none" stroke-width="13"/></g>`
    const at = `translate(${x} ${y}) scale(${scale})`
    if (glow) this.add(`<g transform="${at}" filter="url(#b18)" opacity=".9">${make(glow)}</g>`)
    return this.add(`<g transform="${at}">${make(color)}</g>`)
  }

  // Personne assise en tailleur ; (x, y) = milieu du sol.
  seated(x, y, scale, color, glow = '#ffe9a8') {
    const make = (c) => `<g fill="${c}"><ellipse cx="0" cy="-182" rx="23" ry="29"/><path d="M-10 -160L10 -160L12 -144Q44 -138 50 -112Q60 -70 84 -36Q92 -26 78 -24Q56 -28 46 -62L38 -34Q104 -30 108 -8Q90 10 0 8Q-90 10 -108 -8Q-104 -30 -38 -34L-46 -62Q-56 -28 -78 -24Q-92 -26 -84 -36Q-60 -70 -50 -112Q-44 -138 -12 -144Z"/></g>`
    const at = `translate(${x} ${y}) scale(${scale})`
    if (glow) this.add(`<g transform="${at}" filter="url(#b18)" opacity=".9">${make(glow)}</g>`)
    return this.add(`<g transform="${at}">${make(color)}</g>`)
  }

  // Œil : iris en fibres, pupille étoilée.
  eye(x, y, s, { iris = ['#e8fbff', '#58b7d8', '#1c4f86'], lid = '#0d1838', white = '#f4f7ff', night = '#080d24' } = {}) {
    const half = 205 * s; const up = 128 * s; const down = 108 * s; const r = 92 * s
    const id = `e${this.count += 1}`
    const shape = `M${x - half} ${y}C${x - half * 0.5} ${y - up * 1.32} ${x + half * 0.5} ${y - up * 1.32} ${x + half} ${y}C${x + half * 0.5} ${y + down * 1.2} ${x - half * 0.5} ${y + down * 1.2} ${x - half} ${y}Z`
    this.defs.push(`<clipPath id="${id}"><path d="${shape}"/></clipPath>`)
    let fibres = ''
    for (let i = 0; i < 150; i += 1) {
      const a = (i / 150) * Math.PI * 2 + this.rnd(-0.02, 0.02); const a2 = a + this.rnd(-0.07, 0.07)
      const from = r * this.rnd(0.4, 0.5); const to = r * this.rnd(0.72, 0.98)
      fibres += `<path d="M${f(x + Math.cos(a) * from)} ${f(y + Math.sin(a) * from)}L${f(x + Math.cos(a2) * to)} ${f(y + Math.sin(a2) * to)}" stroke="${i % 5 ? iris[0] : '#ffd76a'}" stroke-width="${f(this.rnd(0.6, 2.2) * s)}" opacity="${f(this.rnd(0.3, 0.9))}"/>`
    }
    this.add(`<path d="${shape}" fill="#ffe9a8" filter="url(#b18)" opacity=".55"/>`)
    this.add(`<g clip-path="url(#${id})"><path d="${shape}" fill="${this.rad([[0, white], [0.62, white], [1, '#93a5cc']])}"/><circle cx="${x}" cy="${y - 4 * s}" r="${r}" fill="${this.rad([[0, iris[0]], [0.4, iris[1]], [0.85, iris[2]], [1, lid]])}"/>${fibres}<circle cx="${x}" cy="${y - 4 * s}" r="${r}" fill="none" stroke="${lid}" stroke-width="${5 * s}" opacity=".7"/><circle cx="${x}" cy="${y - 4 * s}" r="${r * 0.44}" fill="${night}"/><path d="${shape}" fill="none" stroke="${lid}" stroke-width="${26 * s}" opacity=".45" filter="url(#b8)"/></g>`)
    for (let i = 0; i < 12; i += 1) { const a = this.rnd(0, 6.28); const k = this.rnd(0, r * 0.36); this.add(`<circle cx="${f(x + Math.cos(a) * k)}" cy="${f(y - 4 * s + Math.sin(a) * k)}" r="${f(this.rnd(0.8, 2.4) * s)}" fill="#fff"/>`) }
    this.add(`<ellipse cx="${x - r * 0.3}" cy="${y - r * 0.42}" rx="${13 * s}" ry="${9 * s}" fill="#fff" opacity=".9"/>`)
    return this.line(shape, 3.4 * s)
  }

  // Les traits ont leur propre dégradé, en coordonnées de la carte : un trait
  // parfaitement droit disparaîtrait avec un dégradé calé sur sa forme.
  svg({ ombre = true } = {}) {
    const blurs = [3, 8, 18, 40].map((size) => `<filter id="b${size}" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="${size * 0.8}"/></filter>`).join('')
    const vignette = this.rad([[0, '#000', 0], [0.7, '#05081c', 0], [1, '#1a1535', ombre ? 0.34 : 0]], 0.5, 0.48, 0.78)
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><defs><linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff6d2"/><stop offset=".35" stop-color="#eccb6c"/><stop offset=".65" stop-color="#c2912f"/><stop offset="1" stop-color="#fbe7a6"/></linearGradient><linearGradient id="trait" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="190" y2="190" spreadMethod="reflect"><stop offset="0" stop-color="#fff3c4"/><stop offset=".4" stop-color="#e9c662"/><stop offset="1" stop-color="#c0902f"/></linearGradient>${blurs}${this.defs.join('')}</defs>${this.body.join('').replaceAll('stroke="url(#gold)"', 'stroke="url(#trait)"')}<rect width="${W}" height="${H}" fill="${vignette}"/></svg>`
  }
}

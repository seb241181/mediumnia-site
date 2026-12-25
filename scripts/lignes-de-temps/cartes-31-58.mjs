import { GOLD, PALE } from './pinceaux.mjs'

const f = (v) => Math.round(v * 10) / 10
const wave = (y, amp, len, phase = 0, x0 = -20, x1 = 620, step = 10) => {
  let d = ''
  for (let x = x0; x <= x1; x += step) d += `${x === x0 ? 'M' : 'L'}${x} ${f(y + Math.sin((x / len) * 6.2832 + phase) * amp)}`
  return d
}

export default {
  // Un immense anneau de plomb flottant dans un ciel noir, cadran laser au centre. (Saturne)
  31(c) {
    c.sky(['#1b2350', '#33407f', '#5a5a9c', '#1c2452'], { mist: [['#8f9bdc', 0.6], ['#e8b78a', 0.25]], stars: 190 }); c.orb(300, 430, 330, '#ffd98f', 0.45)
    const lead = c.lin([[0, '#eef1fb'], [0.25, '#8b93b2'], [0.5, '#c9cee2'], [0.75, '#565d7e'], [1, '#aeb5d0']], 0, 0, 1, 1)
    c.add('<g transform="rotate(-20 300 430)">')
    c.add(`<path d="M20 430A280 92 0 0 1 580 430" fill="none" stroke="${lead}" stroke-width="40" opacity=".85"/>`)
    c.add(`<circle cx="300" cy="430" r="172" fill="${c.rad([[0, '#2b3a7c'], [0.75, '#18224f'], [1, '#0f173b']])}" stroke="${lead}" stroke-width="22"/>`); c.ring(300, 430, 184, 2.4, 1); c.ring(300, 430, 160, 2, 1)
    c.add('</g>')
    for (let i = 0; i < 60; i += 1) { const a = (i / 60) * 6.2832; const k = i % 5 ? 140 : 124; c.add(`<path d="M${f(300 + Math.cos(a) * k)} ${f(430 + Math.sin(a) * k)}L${f(300 + Math.cos(a) * 150)} ${f(430 + Math.sin(a) * 150)}" stroke="${i % 5 ? '#ff9a8a' : '#fff1c4'}" stroke-width="${i % 5 ? 2 : 5}"/>`) }
    c.line('M300 430L300 318', 6, '#fff', '#ff5a4a'); c.line('M300 430L384 478', 6, '#fff', '#ff5a4a'); c.line('M300 430L230 356', 2.4, '#ffd9d2', '#ff5a4a'); c.spark(300, 430, 34, '#fff', '#ff8a6a')
    c.add(`<g transform="rotate(-20 300 430)"><path d="M20 430A280 92 0 0 0 580 430" fill="none" stroke="${lead}" stroke-width="44"/><path d="M8 436A292 108 0 0 0 592 436M42 426A258 74 0 0 0 558 426" fill="none" stroke="${GOLD}" stroke-width="3"/></g>`)
    c.spark(90, 170, 22); c.spark(500, 740, 26)
  },
  // Un horizon doré infini s'ouvrant depuis un temple de cristal. (Jupiter)
  32(c) {
    c.sky(['#7fa6e0', '#c9c9ee', '#ffe1a4', '#ffc861', '#f0a24a'], { mist: [['#ffffff', 0.7]], stars: 0 }); c.orb(300, 470, 400, '#fffbe2', 1); c.rays(300, 470, 80, 620, 56, { opacity: 0.55, color: '#fff' }); c.orb(300, 470, 96, '#ffffff', 1)
    c.fill('M0 500H600V900H0Z', c.lin([[0, '#ffe9a4'], [0.35, '#f2b65a'], [1, '#c57a45']])); for (let i = 0; i < 9; i += 1) c.add(`<path d="M0 ${f(506 + i * i * 4.6)}H600" stroke="#fff6d2" stroke-width="${f(1 + i * 0.4)}" opacity=".6"/>`)
    for (let i = -7; i <= 7; i += 1) c.add(`<path d="M300 500L${300 + i * 90} 900" stroke="#fff6d2" stroke-width="1.8" opacity=".55"/>`)
    const ice = c.lin([[0, '#ffffff', 0.95], [0.5, '#dcebff', 0.8], [1, '#a9c6f0', 0.92]], 0, 0, 1, 0)
    for (const [x, w] of [[14, 62], [104, 40], [456, 40], [524, 62]]) { const h = w > 50 ? 0 : 60; c.fill(`M${x} ${170 + h * 0.6}H${x + w}V${900 - h * 2}H${x}Z`, ice); c.add(`<path d="M${x + w * 0.3} ${180 + h * 0.6}V${890 - h * 2}M${x + w * 0.66} ${180 + h * 0.6}V${890 - h * 2}" stroke="#fff" stroke-width="3" opacity=".8"/>`); c.fill(`M${x - 10} ${152 + h * 0.6}H${x + w + 10}V${172 + h * 0.6}H${x - 10}Z`, GOLD) }
    c.fill('M-10 152L300 20L610 152V100L300 -40L-10 100Z', ice); c.line('M-10 152L300 20L610 152', 5); c.line('M94 188H506', 4); c.body_(300, 780, 0.86, '#6a3f52', { arms: 'open', glow: '#fff3c0' }); c.spark(300, 110, 40)
  },
  // Une épée de fer rougeoyante plantée dans une roche volcanique. (Mars)
  33(c) {
    c.sky(['#5b2440', '#a33d44', '#ef8a4c', '#6d2a3a'], { mist: [['#ffb46a', 0.7]], stars: 20 }); c.orb(300, 440, 380, '#ffc36a', 0.95)
    c.solid('M272 200H328V680L300 730L272 680Z', c.lin([[0, '#ff7a3a'], [0.42, '#ffe2a6'], [0.5, '#ffffff'], [0.58, '#ffc070'], [1, '#e0472a']], 0, 0, 1, 0), '#ff5a2a', 40); c.line('M300 214V650', 3, '#fff6dc', '#ffb03a')
    c.fill('M176 176Q300 214 424 176L434 204Q300 246 166 204Z', GOLD); c.fill('M284 66H316V186H284Z', c.lin([[0, '#5a2a28'], [1, '#b05a3a']], 0, 0, 1, 0)); for (let i = 0; i < 6; i += 1) c.add(`<path d="M282 ${80 + i * 17}L318 ${90 + i * 17}" stroke="${GOLD}" stroke-width="4"/>`)
    c.add(`<circle cx="300" cy="52" r="24" fill="${GOLD}"/><circle cx="300" cy="52" r="11" fill="#ff5a3a"/><circle cx="300" cy="204" r="13" fill="#ff5a3a"/>`)
    c.fill('M0 900V730L90 650L160 690L220 600L270 640L330 610L396 640L450 580L520 670L600 640V900Z', c.lin([[0, '#5a3440'], [1, '#2a1a2a']])); c.fill('M90 650L160 690L130 900H0V730ZM220 600L270 640L250 900H170L160 690ZM450 580L520 670L500 900H420L396 640Z', '#7a4650', 'opacity=".55"')
    c.line('M300 690L268 750L306 800L270 900M300 700L350 760L330 820L380 900M268 750L190 780L150 860M350 760L440 790L470 870', 6, '#ffe39a', '#ff6a2a'); c.dust(300, 480, 280, 90, '#ffd27a', 3.6); c.spark(300, 660, 50, '#fff', '#ffb03a')
  },
  // Deux flux de lumière rose et émeraude s'entrelaçant dans un calme absolu. (Vénus)
  34(c) {
    c.sky(['#f7d3de', '#f3e8ea', '#cfeadd', '#8fcab4'], { mist: [['#ffffff', 0.7]], stars: 0 }); c.orb(300, 440, 360, '#fffdf4', 1); c.chrono(300, 440, 226, { n: 10, opacity: 0.4 })
    const strand = (phase, off) => { let d = ''; for (let i = 0; i <= 90; i += 1) { const t = i / 90; d += `${i ? 'L' : 'M'}${f(300 + Math.sin(t * 9.42 + phase) * (112 - Math.abs(t - 0.5) * 60) + off)} ${f(850 - t * 800)}` } return d }
    for (let k = -4; k <= 4; k += 1) c.add(`<path d="${strand(0, k * 7)}" fill="none" stroke="${k % 2 ? '#ff8fb4' : '#e8517f'}" stroke-width="5" opacity="${0.9 - Math.abs(k) * 0.13}"/>`)
    for (let k = -4; k <= 4; k += 1) c.add(`<path d="${strand(3.14, k * 7)}" fill="none" stroke="${k % 2 ? '#5fdcab' : '#17a574'}" stroke-width="5" opacity="${0.9 - Math.abs(k) * 0.13}"/>`)
    c.line(strand(0, 0), 3, '#fff2f6', '#ff7aa5'); c.line(strand(3.14, 0), 3, '#eefff7', '#2fd39a')
    for (const y of [583, 316]) c.spark(300, y, 46); c.spark(300, 850, 26); c.dust(300, 440, 250, 60, '#ffffff', 3.4); c.line('M300 382C276 344 228 366 240 412C250 446 286 466 300 490C314 466 350 446 360 412C372 366 324 344 300 382Z', 5)
  },
  // Un flux de mercure liquide formant des symboles géométriques dans l'air. (Mercure)
  35(c) {
    c.sky(['#3d6b9c', '#7fb0cf', '#e4e3d6', '#4f7ba8'], { mist: [['#ffffff', 0.7]], stars: 30 }); c.orb(300, 400, 340, '#ffffff', 0.85)
    const merc = c.lin([[0, '#ffffff'], [0.3, '#93a4c6'], [0.5, '#eef4ff'], [0.75, '#6f82ab'], [1, '#dfe8fa']], 0, 0, 1, 1)
    const draw = (d, w) => { c.add(`<path d="${d}" fill="none" stroke="#4a5f8c" stroke-width="${w + 5}" stroke-linecap="round" stroke-linejoin="round" opacity=".5"/>`, `<path d="${d}" fill="none" stroke="${merc}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`, `<path d="${d}" fill="none" stroke="#fff" stroke-width="${w * 0.18}" stroke-linecap="round" stroke-linejoin="round" opacity=".9" transform="translate(${-w * 0.16} ${-w * 0.18})"/>`) }
    draw('M-30 840C120 880 180 760 300 780S500 720 640 800', 40); draw('M300 780C290 720 300 700 300 640', 22); draw('M300 640V500M244 572H356', 22); draw('M300 500A84 84 0 1 1 300.1 500', 22); draw('M222 262Q300 350 378 262', 22)
    draw('M88 250L140 160L192 250Z', 13); draw('M408 190H500V282H408Z', 13); draw('M100 500L140 440L180 500L140 560Z', 13); draw('M470 450A44 44 0 1 1 470.1 450', 13)
    for (let i = 0; i < 26; i += 1) { const x = c.rnd(60, 540); const y = c.rnd(120, 760); const r = c.rnd(4, 13); c.add(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${merc}" stroke="#4a5f8c" stroke-opacity=".4"/><circle cx="${f(x - r * 0.3)}" cy="${f(y - r * 0.3)}" r="${f(r * 0.3)}" fill="#fff"/>`) }
    c.ring(300, 416, 58, 2.4, 1); c.spark(300, 416, 40); c.spark(140, 222, 18); c.spark(454, 236, 18)
  },
  // Une mer d'argent sous une pleine lune, reflétant un ciel étoilé parfaitement net. (La Lune)
  36(c) {
    c.sky(['#1f2f6d', '#46609f', '#8fa6d0'], { mist: [['#cfe0ff', 0.5]], stars: 120 }); c.orb(300, 270, 330, '#f3f7ff', 0.9)
    c.add(`<circle cx="300" cy="270" r="136" fill="${c.rad([[0, '#ffffff'], [0.7, '#f1f1ee'], [1, '#cfd6e8']], 0.4, 0.36, 0.7)}"/>`); for (const [x, y, r] of [[256, 232, 26], [330, 300, 36], [342, 216, 16], [276, 322, 18], [238, 290, 12], [370, 262, 13]]) c.add(`<circle cx="${x}" cy="${y}" r="${r}" fill="#b9c3dd" opacity=".45"/>`); c.ring(300, 270, 150, 2); c.ring(300, 270, 166, 1)
    c.fill('M0 520H600V900H0Z', c.lin([[0, '#c3d1ec'], [0.3, '#7189bd'], [1, '#26397a']])); c.ell(300, 700, 130, 210, '#ffffff', 0.95)
    for (let i = 0; i < 90; i += 1) { const y = 526 + c.rnd() ** 1.4 * 370; const spread = 40 + (y - 520) * 0.6; const x = 300 + c.rnd(-spread, spread) * (i % 3 ? 1 : 2.4); const w = c.rnd(14, 70); c.add(`<path d="M${f(x - w / 2)} ${f(y)}q${f(w / 2)} -5 ${f(w)} 0" stroke="#ffffff" stroke-width="${f(c.rnd(1.4, 4))}" fill="none" opacity="${f(c.rnd(0.35, 0.95))}" stroke-linecap="round"/>`) }
    c.stars(60, 540, 890); c.line('M0 520H600', 2, '#ffffff', '#dfe9ff'); for (const [x, y, r] of [[80, 120, 20], [520, 90, 24], [490, 420, 16], [96, 420, 14], [80, 640, 14], [520, 690, 18]]) c.spark(x, y, r)
  },
  // Une sphère d'or pur émettant des ondes de chaleur et de lumière blanche. (Le Soleil)
  37(c) {
    c.sky(['#ffe9b5', '#ffd27a', '#f9a94e', '#e27f4a'], { mist: [['#ffffff', 0.7]], stars: 0 }); c.orb(300, 430, 430, '#ffffff', 1)
    for (let i = 0; i < 9; i += 1) c.ring(300, 430, 160 + i * 34, 7 - i * 0.6, 0.85 - i * 0.075, '#ffffff'); c.rays(300, 430, 152, 420, 48, { w: 4, opacity: 0.8 })
    for (let i = 0; i < 16; i += 1) { const a = (i / 16) * 360; c.add(`<path transform="rotate(${a} 300 430)" d="M282 284Q${i % 2 ? 330 : 270} 232 300 ${i % 2 ? 176 : 204}Q${i % 2 ? 296 : 330} 240 318 284Z" fill="${GOLD}" opacity=".9"/>`) }
    c.solid('M300 290A140 140 0 1 0 300.1 290Z', c.rad([[0, '#ffffff'], [0.3, '#fff0b0'], [0.7, '#f0bf4a'], [1, '#c98722']], 0.36, 0.32, 0.8), '#fff3b0', 40); c.ring(300, 430, 140, 3, 1); c.add('<ellipse cx="256" cy="372" rx="44" ry="26" fill="#fff" opacity=".7" transform="rotate(-32 256 372)"/>'); c.dust(300, 430, 330, 70, '#ffffff', 3.4)
  },
  // Un éclair bleu électrique brisant un cube de pierre noire. (Uranus)
  38(c) {
    c.sky(['#2c4590', '#4f7fd0', '#a5cdf0', '#2f4b96'], { mist: [['#d8f0ff', 0.8]], stars: 40 }); c.orb(300, 500, 360, '#e9fbff', 0.9); c.rays(300, 510, 60, 420, 30, { color: '#fff', opacity: 0.5 })
    const st = [c.lin([[0, '#5a6080'], [1, '#363a56']]), c.lin([[0, '#30344e'], [1, '#1a1d33']]), c.lin([[0, '#454a68'], [1, '#262a42']])]
    c.add('<g transform="translate(-34 8) rotate(-7 200 560)">'); c.fill('M110 420L282 340L262 410L306 452L280 500L110 420Z', st[0]); c.fill('M110 420L280 500L262 590L300 640L272 748L110 660Z', st[2]); c.line('M282 340L262 410L306 452L280 500L262 590L300 640L272 748', 3, '#c9f4ff', '#39c2ff'); c.line('M110 420L282 340M110 420V660L272 748', 2); c.add('</g>')
    c.add('<g transform="translate(34 -4) rotate(7 400 560)">'); c.fill('M300 334L490 420L320 500L342 452L300 410Z', st[0]); c.fill('M320 500L490 420V660L310 750L338 640L300 590Z', st[1]); c.line('M300 334L300 410L342 452L320 500L300 590L338 640L310 750', 3, '#c9f4ff', '#39c2ff'); c.line('M300 334L490 420V660L310 750', 2); c.add('</g>')
    c.solid('M330 -20L220 270L296 262L232 470L300 458L262 640L322 620L286 860L420 560L344 578L416 390L340 404L430 210L344 224L420 -20Z', c.lin([[0, '#ffffff'], [0.5, '#bff0ff'], [1, '#4fc6ff']]), '#1fa8ff', 40); c.line('M330 -20L220 270L296 262L232 470L300 458L262 640L322 620L286 860', 2.4, '#fff', null)
    for (const [x, y, s] of [[90, 330, 18], [520, 320, 22], [60, 520, 12], [548, 520, 14], [150, 270, 12], [470, 250, 12], [100, 780, 18], [500, 790, 20]]) c.fill(`M${x} ${y - s}L${x + s} ${y - s * 0.4}L${x + s * 0.6} ${y + s}L${x - s} ${y + s * 0.5}Z`, st[2], `stroke="${GOLD}" stroke-width="1.6"`)
  },
  // Une brume éthérée violette se dissolvant dans un vide lumineux. (Neptune)
  39(c) {
    c.sky(['#8f7fd6', '#b9a9ea', '#f2ecff', '#9fb2ee', '#5a63bb'], { mist: [['#ffffff', 0.9], ['#d7b0ff', 0.8]], stars: 30 }); c.orb(300, 400, 330, '#ffffff', 1)
    for (let i = 0; i < 40; i += 1) { let d = ''; for (let k = 0; k <= 70; k += 1) { const t = k / 70; const r = 90 + t * (240 + i * 4); const a = t * 4.4 + i * 0.157; d += `${k ? 'L' : 'M'}${f(300 + Math.cos(a) * r)} ${f(400 + Math.sin(a) * r * 1.15)}` } c.add(`<path d="${d}" fill="none" stroke="${['#7d5fd0', '#a98bea', '#ffffff', '#6f86dc'][i % 4]}" stroke-width="${f(c.rnd(1.5, 9))}" opacity="${f(c.rnd(0.14, 0.45))}" stroke-linecap="round"/>`) }
    c.orb(300, 400, 170, '#ffffff', 1); c.ring(300, 400, 88, 2.4, 1)
    for (let i = 0; i < 4; i += 1) c.line(wave(760 + i * 34, 13, 210, i * 1.3), 3.4 - i * 0.5, '#ffffff', '#c9d6ff'); c.line('M300 330V470M252 344Q254 408 300 410Q346 408 348 344M276 446H324', 5); c.dust(300, 400, 300, 90, '#ffffff', 3.4)
  },
  // Un phénix de cendres s'élevant d'un gouffre noir profond. (Pluton)
  40(c) {
    c.sky(['#f7c27c', '#e07a56', '#8c3a5c', '#3b2148'], { mist: [['#ffe0a6', 0.7]], stars: 20 }); c.orb(300, 330, 380, '#fff1c2', 0.95)
    c.ell(300, 850, 420, 130, '#1a1030', 1); c.add('<ellipse cx="300" cy="856" rx="250" ry="58" fill="#120b24"/>'); c.line('M52 850Q130 800 300 800T548 850', 4, '#ffd27a', '#ff7a2a')
    for (const s of [1, -1]) for (let i = 0; i < 13; i += 1) { const t = i / 12; const a = -1.42 + t * 1.75; const len = 300 - t * 130; const [x0, y0] = [300 + s * (24 + t * 8), 400 + t * 60]; const [x1, y1] = [300 + s * Math.cos(a) * len * 0.98, 400 + Math.sin(a) * len]; const [mx, my] = [(x0 + x1) / 2 + s * 34, (y0 + y1) / 2 + 26]; c.add(`<path d="M${f(x0)} ${f(y0)}Q${f(mx)} ${f(my - 60)} ${f(x1)} ${f(y1)}Q${f(mx + s * 10)} ${f(my + 14)} ${f(x0)} ${f(y0 + 26)}Z" fill="${c.lin([[0, i % 2 ? '#fff1b4' : '#ffd05a'], [1, i % 2 ? '#e2532f' : '#c03a3a']])}" stroke="#fff2c4" stroke-width="1.4" opacity=".95"/>`) }
    c.solid('M300 250C334 250 344 284 334 316C360 370 352 470 300 560C248 470 240 370 266 316C256 284 266 250 300 250Z', c.lin([[0, '#fff6cf'], [0.5, '#ffb84a'], [1, '#d2452f']]), '#ffb03a'); c.fill('M330 270L372 288L332 298Z', GOLD); c.add('<circle cx="316" cy="278" r="5" fill="#3a1530"/>'); c.line('M290 250Q276 214 292 188M300 248Q300 206 320 184M308 252Q326 222 348 214', 4)
    for (const [dx, k] of [[-86, 1], [-40, 0], [0, 1], [40, 0], [86, 1]]) { c.line(`M300 540Q${300 + dx * 0.5} 650 ${300 + dx * 1.3} ${770 - Math.abs(dx) * 0.4}`, k ? 6 : 4, k ? '#ffd27a' : '#ff9a4a', '#ff6a2a'); c.orb(300 + dx * 1.3, 770 - Math.abs(dx) * 0.4, 26, '#ffe08a', 1) }
    c.dust(300, 660, 230, 110, '#6b5570', 5); c.dust(300, 560, 260, 70, '#ffd98a', 3.4)
  },
  // Une clé de cristal cicatrisant une fissure dans une armure d'argent. (Chiron)
  41(c) {
    c.sky(['#4d7f94', '#9cc7c8', '#f0e6cd', '#5a8a9a'], { mist: [['#ffffff', 0.6]], stars: 20 }); c.orb(300, 450, 380, '#fff7da', 0.85)
    const steel = c.lin([[0, '#eef3fd'], [0.3, '#8e9cbc'], [0.55, '#ccd6ea'], [0.8, '#64729a'], [1, '#aab6d2']], 0, 0, 1, 1)
    const plate = 'M176 130Q300 210 424 130L500 176Q536 240 504 330Q494 430 516 540Q500 700 300 810Q100 700 84 540Q106 430 96 330Q64 240 100 176Z'
    c.solid(plate, steel, '#ffffff', 40); c.line(plate, 6); c.add('<path d="M124 320Q200 400 296 384M476 320Q400 400 304 384M112 560Q200 540 300 576Q400 540 488 560M140 650Q230 630 300 664Q370 630 460 650" stroke="#56648c" stroke-width="3.4" fill="none"/>'); for (const [x, y] of [[140, 206], [460, 206], [116, 500], [484, 500], [152, 690], [448, 690]]) c.add(`<circle cx="${x}" cy="${y}" r="9" fill="${GOLD}"/>`)
    c.line('M300 176L266 240L318 300L272 366L322 440L276 520L326 590L282 660L308 780', 11, '#fffbe6', '#ffb52e'); c.line('M318 300L370 330L400 310M272 366L216 390M322 440L380 470L396 520M276 520L214 540L196 590', 4, '#fff3c4', '#ffb52e')
    const glass = c.lin([[0, '#ffffff'], [0.45, '#8fe9f7'], [1, '#2f94c6']], 0, 0, 1, 1); const key = 'M284 366H316V690H284ZM316 596H376V622H350V640H376V668H316Z'; const bow = 'M300 176L372 236L352 336L300 372L248 336L228 236ZM300 226L272 254L280 306L300 322L320 306L328 254Z'
    c.add('<g transform="rotate(24 300 450)">'); c.solid(key, glass, '#5fe6ff', 18); c.solid(bow, glass, '#5fe6ff', 18); c.add(`<path d="${key}${bow}" fill="${glass}" fill-rule="evenodd" stroke="#ffffff" stroke-width="4" stroke-linejoin="round"/><path d="M292 376V684M228 236L272 254M372 236L328 254M248 336L280 306M352 336L320 306M300 176V226" stroke="#fff" stroke-width="3" opacity=".85"/>`); c.add('</g>')
    c.spark(262, 548, 66); c.dust(290, 500, 170, 60, '#fff')
  },
  // Une flamme noire brûlant froidement dans une forêt sauvage. (Lilith)
  42(c) {
    c.sky(['#2f5a5c', '#5f9486', '#c9d3a6', '#27484f'], { mist: [['#d8fff0', 0.7]], stars: 50 }); c.orb(300, 430, 340, '#e9ffe9', 0.85); c.add(`<path d="M352 150A66 66 0 1 0 380 250A52 52 0 1 1 352 150Z" fill="${GOLD}"/>`)
    for (let i = 0; i < 16; i += 1) { const x = i < 8 ? i * 26 - 20 : 600 - (i - 8) * 26 + 20; const w = c.rnd(8, 22); const tone = i % 3 ? '#1f3f42' : '#33605c'; c.fill(`M${f(x - w / 2)} 900Q${f(x - w * 0.3)} 480 ${f(x + c.rnd(-16, 16))} ${f(c.rnd(20, 160))}L${f(x + 5)} 100Q${f(x + w * 0.4)} 480 ${f(x + w / 2)} 900Z`, tone); for (let k = 0; k < 4; k += 1) { const y = c.rnd(180, 620); const s = c.rnd() > 0.5 ? 1 : -1; c.add(`<path d="M${f(x)} ${f(y)}q${f(s * 26)} -14 ${f(s * c.rnd(40, 70))} ${f(-c.rnd(40, 90))}m${f(-s * 24)} 40q${f(s * 6)} -20 ${f(-s * 2)} -46" stroke="${tone}" stroke-width="4" fill="none" stroke-linecap="round"/>`) } }
    c.ell(300, 790, 260, 60, '#dffff0', 0.9); const flame = 'M300 220C330 330 430 390 424 540C420 660 368 740 300 740S180 660 176 540C172 440 246 420 262 330C284 380 312 340 300 220Z'
    c.solid(flame, c.lin([[0, '#2b2350'], [0.6, '#150f30'], [1, '#2a1f55']]), '#c9fff0', 40); c.line(flame, 5, '#eafff8', '#7df0d2'); c.solid('M306 430C330 500 376 530 366 610C360 670 334 700 300 700S238 670 236 610C234 560 284 530 306 430Z', c.lin([[0, '#5a3fa0'], [1, '#1b1440']]), '#9a7bff'); c.line('M306 430C330 500 376 530 366 610C360 670 334 700 300 700S238 670 236 610C234 560 284 530 306 430Z', 2.4)
    for (let i = 0; i < 24; i += 1) { const x = c.rnd(0, 600); c.fill(`M${f(x)} 900Q${f(x - 12)} 850 ${f(x + c.rnd(-26, 26))} ${f(c.rnd(790, 850))}Q${f(x + 10)} 850 ${f(x + 12)} 900Z`, '#1c3a3e') }; c.dust(300, 420, 240, 50, '#f2ffef')
  },
  // Un câble de lumière dorée traversant le chaos vers une étoile lointaine. (Les Nœuds)
  43(c) {
    c.sky(['#2b3a80', '#5668b8', '#c08fb8', '#2f3a7c'], { mist: [['#ffc9a0', 0.55], ['#b8c4ff', 0.7]], stars: 110 }); c.orb(440, 170, 290, '#fff3c6', 0.95)
    for (let i = 0; i < 44; i += 1) { const x = c.rnd(-60, 600); const y = c.rnd(180, 880); const r = c.rnd(40, 190); c.add(`<path d="M${f(x)} ${f(y)}c${f(c.rnd(-r, r))} ${f(c.rnd(-r, r))} ${f(c.rnd(-r, r))} ${f(c.rnd(-r, r))} ${f(c.rnd(-r, r) * 1.4)} ${f(c.rnd(-r, r))}" fill="none" stroke="${['#c3cbff', '#f0b8e2', '#1f2a66', '#ffffff'][i % 4]}" stroke-width="${f(c.rnd(2, 8))}" opacity="${f(c.rnd(0.4, 0.8))}" stroke-linecap="round"/>`) }
    for (const off of [-9, 9]) { let d = ''; for (let i = 0; i <= 80; i += 1) { const t = i / 80; const w = 1 - t * 0.85; d += `${i ? 'L' : 'M'}${f(70 + t * 370 + Math.sin(t * 60) * off * w * 1.3)} ${f(910 - t * 740 + Math.sin(t * 60) * off * w * 0.6)}` } c.line(d, 7, off > 0 ? '#ffe28a' : '#d9a02e', '#ffb52e') }
    c.line('M70 910L440 170', 4, '#fffdf0', '#ffd05a'); c.spark(440, 170, 120); c.ring(440, 170, 62, 2); c.ring(440, 170, 84, 1); 
  },
  // Un prisme blanc pur diffractant une lumière multidimensionnelle. (Alcyone)
  44(c) {
    c.sky(['#4c5fae', '#a9b6e6', '#fff4e2', '#a7b4e4', '#5568b4'], { mist: [['#ffffff', 0.8]], stars: 60 }); c.orb(300, 420, 400, '#ffffff', 1)
    const hues = ['#ff7f8a', '#ffb05a', '#ffe06a', '#7fdc9a', '#66cfee', '#7f93f2', '#c488ee']
    hues.forEach((hue, i) => { const a = 460 + i * 58; c.fill(`M330 ${416 + i * 7}L640 ${a - 40}V${a + 18}L330 ${423 + i * 7}Z`, c.lin([[0, hue, 1], [1, hue, 0.55]], 0, 0, 1, 0)); c.fill(`M270 ${416 + i * 7}L-40 ${a - 40}V${a + 18}L270 ${423 + i * 7}Z`, c.lin([[0, hue, 0.55], [1, hue, 1]], 0, 0, 1, 0)) })
    c.add(`<path d="M282 -20H318L306 300H294Z" fill="#fff"/>`); c.line('M300 -20V300', 9, '#ffffff', '#fff3c0')
    c.solid('M300 220L460 560H140Z', c.lin([[0, '#ffffff'], [0.5, '#f3f6ff'], [1, '#d3def8']], 0, 0, 1, 1), '#ffffff', 40); c.fill('M300 220L340 520L460 560Z', '#c3d1f3', 'opacity=".8"'); c.fill('M140 560L340 520L460 560Z', '#e8eefc'); c.line('M300 220L460 560H140ZM300 220L340 520L460 560M340 520L140 560', 4); c.spark(300, 408, 86, '#ffffff', '#fff1b8')
    const pleiades = [[300, 690], [250, 720], [346, 730], [220, 770], [300, 770], [372, 786], [268, 822]]; c.add(`<path d="M250 720L300 690L346 730L372 786L300 770L250 720L220 770L268 822L300 770" stroke="${GOLD}" stroke-width="1.6" fill="none"/>`); pleiades.forEach(([x, y], i) => c.spark(x, y, i ? 18 : 30))
  },
  // Une étoile d'un bleu profond envoyant des codes géométriques vers la Terre. (Sirius)
  45(c) {
    c.sky(['#1c2f78', '#2f58b0', '#6fa4de', '#24428e'], { mist: [['#9fd4ff', 0.7]], stars: 150 }); c.orb(300, 230, 360, '#7fc4ff', 0.9); c.rays(300, 230, 60, 330, 32, { color: '#dff2ff', w: 3, opacity: 0.7 }); c.spark(300, 230, 180, '#ffffff', '#4fa8ff'); c.solid('M300 172A58 58 0 1 0 300.1 172Z', c.rad([[0, '#ffffff'], [0.35, '#6fb4ff'], [1, '#1238a8']]), '#3f8fff'); c.ring(300, 230, 74, 2.4, 1)
    const shapes = ['M0 -20L18 12H-18Z', 'M-15 -15H15V15H-15Z', 'M0 -20L18 -6L11 16H-11L-18 -6Z', 'M0 -19L17 -9.500V9.500L0 19L-17 9.500V-9.500Z', 'M0 -20L12 0L0 20L-12 0Z']
    for (const [i, x] of [180, 240, 300, 360, 420].entries()) { c.add(`<path d="M300 300L${x} 730" stroke="#e6f6ff" stroke-width="1.2" opacity=".6"/>`); for (let k = 0; k < 5; k += 1) { const t = 0.12 + k * 0.17 + (i % 2) * 0.07; const px = 300 + (x - 300) * t * 1.25; const py = 320 + t * 420; c.add(`<path transform="translate(${f(px)} ${f(py)}) rotate(${(i * 37 + k * 51) % 90}) scale(${f(0.55 + t * 0.6)})" d="${shapes[(i + k) % 5]}" fill="#dff2ff" fill-opacity=".22" stroke="${k % 2 ? GOLD : '#f2fbff'}" stroke-width="2.6"/>`) } }
    c.orb(300, 1010, 400, '#aee2ff', 0.95); c.add(`<circle cx="300" cy="1030" r="290" fill="${c.rad([[0, '#8fe0d0'], [0.6, '#3f9fc8'], [1, '#1c5aa6']], 0.5, 0.15, 0.8)}"/>`); c.fill('M130 800Q190 760 240 782Q250 820 206 842Q160 850 120 880Q100 830 130 800ZM340 760Q420 760 470 810Q440 850 390 836Q350 880 330 840Q310 790 340 760Z', '#7fcf9a', 'opacity=".9"'); c.ring(300, 1030, 291, 4, 1)
  },
  // Un œil serein flottant au-dessus d'une tempête de sable.
  46(c) {
    c.sky(['#7f9fd0', '#cfd8ea', '#f6dfb4', '#d9a565', '#a56a42'], { mist: [['#ffffff', 0.6]], stars: 0 }); c.orb(300, 300, 320, '#fffdf0', 1); c.rays(300, 300, 150, 300, 40, { opacity: 0.6 })
    c.eye(300, 300, 0.98, { iris: ['#fff2c4', '#d9a848', '#7a4a24'], lid: '#4a2f28', night: '#26160f' }); c.ring(300, 300, 214, 1.6, 0.8)
    for (let i = 0; i < 60; i += 1) { const y = 560 + i * 5.8; const k = c.rnd(60, 220); const x = c.rnd(-120, 420); c.add(`<path d="M${f(x)} ${f(y)}c${f(k * 0.5)} ${f(-c.rnd(20, 70))} ${f(k)} ${f(c.rnd(10, 60))} ${f(k * 1.5)} ${f(-c.rnd(0, 26))}s${f(k * 0.4)} -40 ${f(k * 0.7)} -10" fill="none" stroke="${['#fff0cc', '#e9bd7a', '#b9793f', '#f7d79c'][i % 4]}" stroke-width="${f(c.rnd(3, 17))}" opacity="${f(c.rnd(0.35, 0.8))}" stroke-linecap="round"/>`) }
    for (const [x, y, r] of [[140, 700, 70], [420, 740, 90], [300, 830, 60]]) { let d = ''; for (let k = 0; k <= 60; k += 1) { const t = k / 60; d += `${k ? 'L' : 'M'}${f(x + Math.cos(t * 14) * r * t)} ${f(y + Math.sin(t * 14) * r * t * 0.6)}` } c.add(`<path d="${d}" fill="none" stroke="#fff3d6" stroke-width="5" opacity=".75" stroke-linecap="round"/>`) }
    c.dust(300, 720, 330, 150, '#fff1cf', 3)
  },
  // Une couronne de lumière noire et or flottant au-dessus de la tête.
  47(c) {
    c.sky(['#6a4a92', '#a97fbe', '#f2cfa6', '#7a5296'], { mist: [['#fff0dc', 0.7]], stars: 40 }); c.orb(300, 300, 380, '#fff1c0', 1); c.rays(300, 300, 130, 420, 44, { opacity: 0.6 })
    const crown = 'M150 380L118 190L214 282L300 130L386 282L482 190L450 380Q300 420 150 380Z'; c.solid(crown, c.lin([[0, '#463a7c'], [0.5, '#1e1840'], [1, '#3a2f6a']]), '#ffd25a', 40); c.line(crown, 7); c.line('M146 346Q300 388 454 346', 4); for (const [x, y, r] of [[118, 184, 15], [300, 122, 20], [482, 184, 15]]) { c.add(`<circle cx="${x}" cy="${y}" r="${r}" fill="${GOLD}"/>`); c.spark(x, y, r * 2) } for (const [x, y, k] of [[220, 344, '#8f6fff'], [300, 352, '#ffe08a'], [380, 344, '#8f6fff']]) c.add(`<path d="M${x} ${y - 24}L${x + 16} ${y}L${x} ${y + 24}L${x - 16} ${y}Z" fill="${k}" stroke="${GOLD}" stroke-width="2.4"/>`)
    c.solid('M300 470C356 470 386 516 380 576C376 630 352 664 334 682L336 726Q470 750 520 900H80Q130 750 264 726L266 682C248 664 224 630 220 576C214 516 244 470 300 470Z', c.lin([[0, '#fff6d6'], [0.4, '#eab95e'], [1, '#7c4f86']]), '#ffe9a8', 40); c.ell(300, 440, 190, 24, '#ffffff', 0.9); c.dust(300, 440, 230, 60, '#fff')
  },
  // Une vieille peau de serpent se dissolvant dans un feu d'étoiles.
  48(c) {
    c.sky(['#3a2f78', '#8453a0', '#f08f7a', '#5a2f6a'], { mist: [['#ffc79a', 0.7]], stars: 120 }); c.orb(330, 220, 350, '#ffe3a0', 1); c.rays(330, 200, 60, 330, 30, { opacity: 0.4, color: '#fff3cf' })
    const at = (t) => { const p = (k) => [300 + Math.sin(k * 7.6 + 0.4) * 158 * (1 - k * 0.45), 862 - k * 690]; const [x, y] = p(t); const [u, v] = p(t + 0.002); const n = Math.hypot(u - x, v - y); return [x, y, (u - x) / n, (v - y) / n] }
    const width = (t) => 10 + Math.sin(Math.min(t * 1.5 + 0.06, 1.57)) * 48
    for (let i = 0; i <= 170; i += 1) { const t = (i / 170) * 0.66; const [x, y] = at(t); c.add(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(width(t))}" fill="#8f7350"/>`) }
    for (let i = 0; i <= 74; i += 1) { const t = (i / 74) * 0.98; const [x, y, dx, dy] = at(t); const w = width(t); const lost = Math.max(0, (t - 0.42) * 1.9); for (let j = -2; j <= 2; j += 1) { const side = ((j + (i % 2) * 0.5) / 2.4) * w; if (Math.abs(side) > w * 0.98 || c.rnd() < lost * 0.8) continue; const drift = lost * 70; const px = x - dy * side + c.rnd(-drift, drift); const py = y + dx * side + c.rnd(-drift, drift * 0.4); const s = w * 0.27; const a = (Math.atan2(dy, dx) * 180) / Math.PI + c.rnd(-60, 60) * lost; c.add(`<path transform="translate(${f(px)} ${f(py)}) rotate(${f(a)})" d="M${f(s * 1.15)} 0L0 ${f(s)}L${f(-s * 1.15)} 0L0 ${f(-s)}Z" fill="${lost > 0.35 ? '#ffe7a4' : ['#f2e2b4', '#d2b67e', '#e6cf9a'][Math.abs(i + j) % 3]}" stroke="${lost > 0.35 ? '#ffb347' : '#6b5038'}" stroke-width="1.2" opacity="${f(1 - lost * 0.35)}"/>`) } }
    for (let i = 0; i < 15; i += 1) { const x = 330 + (i - 7) * 26; const y = c.rnd(250, 380); const h = c.rnd(120, 250); const k = c.rnd(-34, 34); c.line(`M${x} ${f(y)}C${f(x + k)} ${f(y - h * 0.4)} ${f(x - k)} ${f(y - h * 0.7)} ${f(x + k * 0.6)} ${f(y - h)}`, 2.6, '#fff3c4', '#ff8a3a') }
    for (let i = 0; i < 26; i += 1) c.spark(c.rnd(70, 560), c.rnd(40, 440), c.rnd(7, 26)); c.spark(330, 190, 88)
  },
  // Des milliards de points lumineux reliés par une seule toile dorée.
  49(c) {
    c.sky(['#25408c', '#4c6fc0', '#b7a4de', '#2b4590'], { mist: [['#ffe0c0', 0.5], ['#bcd4ff', 0.6]], stars: 240 }); c.orb(300, 440, 360, '#fff5d0', 0.95)
    const pts = [[300, 440, 0]]; for (let i = 1; i < 190; i += 1) { const r = 24 * Math.sqrt(i) + c.rnd(-6, 6); const a = i * 2.39996; pts.push([300 + Math.cos(a) * r * 0.86, 440 + Math.sin(a) * r * 1.16, i]) }
    let d = ''; pts.forEach(([x, y], i) => { pts.map(([u, v], k) => [Math.hypot(u - x, v - y), k]).filter(([, k]) => k > i).sort((p, q) => p[0] - q[0]).slice(0, 3).forEach(([, k]) => { d += `M${f(x)} ${f(y)}L${f(pts[k][0])} ${f(pts[k][1])}` }) })
    c.line(d, 1.5, '#ffe29a', '#ffc24a'); pts.forEach(([x, y, i]) => c.add(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(i % 9 === 0 ? 7 : c.rnd(2, 4.6))}" fill="${i % 9 === 0 ? '#ffffff' : '#fff0b8'}"/>`)); pts.filter((p) => p[2] % 17 === 0).forEach(([x, y]) => c.spark(x, y, 24)); c.spark(300, 440, 84)
  },
  // Une silhouette humaine sautant d'une falaise pour devenir une étoile.
  50(c) {
    c.sky(['#2e4a9c', '#7f90d6', '#f3b9b0', '#ffdca0'], { mist: [['#ffffff', 0.6]], stars: 90 }); c.orb(400, 250, 330, '#fff5cc', 1); c.fill('M-10 900V560L40 548L110 566L176 556L206 590L190 660L214 720L186 800L210 900Z', c.lin([[0, '#5a4a86'], [1, '#2c2a5c']])); c.line('M-10 560L40 548L110 566L176 556L206 590L190 660L214 720L186 800L210 900', 3)
    c.line('M170 556Q250 400 330 410Q390 400 412 260', 5, '#fff', '#ffcf5a'); const ghosts = [[196, 500, -8, 0.3], [250, 440, 6, 0.55]]
    const leap = (x, y, turn, op, s = 0.95) => c.add(`<g transform="translate(${x} ${y}) rotate(${turn}) scale(${s})" opacity="${op}" fill="#3a3478" stroke="#3a3478" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="24" cy="-104" rx="15" ry="19" transform="rotate(18 24 -104)"/><path d="M4 -84Q28 -84 36 -72Q30 -44 20 -26Q22 -8 16 4L-12 2Q-14 -14 -6 -34Q-10 -62 4 -84Z" stroke-width="3"/><path d="M28 -76Q52 -100 62 -146" fill="none" stroke-width="11"/><path d="M4 -76Q-26 -82 -52 -112" fill="none" stroke-width="11"/><path d="M8 0Q36 6 52 26Q46 54 26 76" fill="none" stroke-width="15"/><path d="M-4 0Q-26 34 -58 54Q-84 66 -112 94" fill="none" stroke-width="14"/></g>`)
    for (const [x, y, a, o] of ghosts) leap(x, y, a, o, 0.8); c.orb(338, 390, 130, '#ffe9a8', 0.9); leap(338, 400, 12, 1); c.spark(418, 236, 150); c.ring(418, 236, 84, 2); c.ring(418, 236, 104, 1); c.dust(400, 300, 170, 80, '#fff', 3.4); c.ell(400, 860, 330, 80, '#ffffff', 0.6)
  },
  // Une vague de lumière montant et descendant en parfaite harmonie.
  51(c) {
    c.sky(['#3f78a8', '#8fc4d6', '#fbf0d2', '#7fb6cf', '#346a9c'], { mist: [['#ffffff', 0.6]], stars: 20 }); c.orb(300, 440, 380, '#fffdf0', 1); c.ring(300, 440, 236, 2); c.ring(300, 440, 250, 1)
    for (let i = 0; i < 26; i += 1) c.add(`<path d="${wave(440 + (i - 12.5) * 7, 128 * Math.cos((i - 12.5) * 0.075), 300, i * 0.05)}" fill="none" stroke="${['#2f8fc4', '#7fd0e6', '#ffffff', '#e9bd5a'][i % 4]}" stroke-width="${i % 4 === 3 ? 3 : 2}" opacity=".8"/>`)
    c.line(wave(440, 132, 300, 0.6), 7, '#fffbe6', '#ffc24a'); for (let i = 0; i < 9; i += 1) { const x = 40 + i * 65; c.spark(x, 440 + Math.sin((x / 300) * 6.2832 + 0.6) * 132, i % 2 ? 20 : 32) } c.add(`<path d="M300 130A34 34 0 1 0 300.1 130Z" fill="${GOLD}"/>`); c.rays(300, 164, 44, 74, 16, { w: 4, opacity: 1, alt: 0.6 }); c.add(`<path d="M312 700A40 40 0 1 0 334 762A32 32 0 1 1 312 700Z" fill="#ffffff" stroke="${GOLD}" stroke-width="3"/>`)
  },
  // Deux diapasons d'or vibrant à l'unisson dans le vide.
  52(c) {
    c.sky(['#4a3f8c', '#8f7fc8', '#f0d4dc', '#5a4a98'], { mist: [['#ffffff', 0.6]], stars: 60 }); c.orb(300, 350, 360, '#fff5d6', 0.95); for (let i = 0; i < 11; i += 1) { c.ring(190, 330, 60 + i * 34, 3 - i * 0.2, 0.75 - i * 0.055, i % 2 ? '#ffffff' : GOLD); c.ring(410, 330, 60 + i * 34, 3 - i * 0.2, 0.75 - i * 0.055, i % 2 ? '#ffffff' : GOLD) }
    for (const [x, turn] of [[190, -7], [410, 7]]) { const fork = `M${x - 46} 200V440Q${x - 46} 520 ${x} 520T${x + 46} 440V200M${x} 520V760`; c.add(`<g transform="rotate(${turn} ${x} 500)">`); c.add(`<path d="${fork}" fill="none" stroke="#ffb52e" stroke-width="44" opacity=".5" filter="url(#b18)"/><path d="${fork}" fill="none" stroke="#8a5f18" stroke-width="29" stroke-linecap="round"/><path d="${fork}" fill="none" stroke="${GOLD}" stroke-width="24" stroke-linecap="round"/><path d="M${x - 52} 204V440Q${x - 50} 500 ${x - 14} 516M${x + 40} 204V440M${x - 5} 540V756" fill="none" stroke="#fffbe6" stroke-width="4" stroke-linecap="round" opacity=".9"/><circle cx="${x}" cy="776" r="21" fill="${GOLD}" stroke="#8a5f18" stroke-width="2.4"/><path d="M${x - 74} 230Q${x - 88} 290 ${x - 74} 350M${x + 74} 230Q${x + 88} 290 ${x + 74} 350" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round"/></g>`) } c.spark(300, 330, 90)
  },
  // Une bulle de silence absolu au milieu d'un ouragan.
  53(c) {
    c.sky(['#5a7396', '#9db3c8', '#dfe6ea', '#5f7898'], { mist: [['#ffffff', 0.8]], stars: 0 })
    for (let i = 0; i < 58; i += 1) { const r = 168 + i * 6.6; const a = c.rnd(0, 6.28); const span = c.rnd(1.2, 3.6); const [x1, y1] = [300 + Math.cos(a) * r, 440 + Math.sin(a) * r * 1.06]; const [x2, y2] = [300 + Math.cos(a + span) * (r + 26), 440 + Math.sin(a + span) * (r + 26) * 1.06]; c.add(`<path d="M${f(x1)} ${f(y1)}A${f(r + 13)} ${f((r + 13) * 1.06)} 0 ${span > 3.14 ? 1 : 0} 1 ${f(x2)} ${f(y2)}" fill="none" stroke="${['#3f5a80', '#ffffff', '#7f99b8', '#c9d6e2'][i % 4]}" stroke-width="${f(c.rnd(3, 16))}" opacity="${f(c.rnd(0.35, 0.8))}" stroke-linecap="round"/>`) }
    c.orb(300, 440, 230, '#fffdf2', 1); c.add(`<circle cx="300" cy="440" r="162" fill="${c.rad([[0, '#fffdf4'], [0.7, '#fff3cf', 0.95], [1, '#e8d9ff', 0.9]])}"/>`); c.ring(300, 440, 162, 4, 1); c.add('<path d="M190 366Q214 316 262 298" stroke="#fff" stroke-width="11" fill="none" stroke-linecap="round"/><path d="M398 536Q380 562 352 576" stroke="#fff" stroke-width="7" fill="none" stroke-linecap="round"/>'); c.seated(300, 520, 0.88, '#4c5f8e', '#ffe9a8'); c.spark(300, 320, 22)
  },
  // Une pluie d'eau dorée dissolvant des chaînes de fer rouillé.
  54(c) {
    c.sky(['#8f9fd0', '#d9cfe0', '#fbdf9f', '#a8805a'], { mist: [['#ffffff', 0.7]], stars: 0 }); c.orb(300, 160, 360, '#fffbe0', 1)
    const link = (x, y, a, o = 1) => c.add(`<g transform="translate(${f(x)} ${f(y)}) rotate(${f(a)})" opacity="${o}" fill="none"><rect x="-42" y="-24" width="84" height="48" rx="24" stroke="#4f2f28" stroke-width="20"/><rect x="-42" y="-24" width="84" height="48" rx="24" stroke="#a2583a" stroke-width="14"/><rect x="-42" y="-27" width="84" height="48" rx="24" stroke="#e09a6a" stroke-width="3"/></g>`)
    for (let i = 0; i < 5; i += 1) { link(10 + i * 58, 330 + i * 48, 40, 1); link(590 - i * 58, 330 + i * 48, -40, 1) } for (let i = 0; i < 4; i += 1) { link(26 + i * 60, 800 - i * 44, -36, 1); link(574 - i * 60, 800 - i * 44, 36, 1) }
    for (let i = 0; i < 110; i += 1) { const x = c.rnd(0, 600); const y = c.rnd(-30, 850); const l = c.rnd(24, 90); c.add(`<path d="M${f(x)} ${f(y)}v${f(l)}" stroke="${i % 4 ? '#f2bd45' : '#ffffff'}" stroke-width="${f(c.rnd(1.6, 5))}" stroke-linecap="round" opacity="${f(c.rnd(0.45, 0.95))}"/>`) }
    c.orb(300, 560, 180, '#fff3bf', 1); c.fill('M300 440Q372 548 372 606A72 72 0 0 1 228 606Q228 548 300 440Z', c.lin([[0, '#fffbe0'], [0.5, '#ffd766'], [1, '#cf8f22']])); c.line('M300 440Q372 548 372 606A72 72 0 0 1 228 606Q228 548 300 440Z', 3.4); c.add('<path d="M254 606Q256 644 286 656" stroke="#fff" stroke-width="8" fill="none" stroke-linecap="round"/>'); c.dust(300, 570, 190, 80, '#ffdf8a', 4.6); for (let i = 0; i < 5; i += 1) c.add(`<ellipse cx="300" cy="830" rx="${50 + i * 52}" ry="${10 + i * 9}" fill="none" stroke="${GOLD}" stroke-width="3" opacity="${1 - i * 0.16}"/>`)
  },
  // Un cœur de cristal rayonnant de mille feux dans la poitrine.
  55(c) {
    c.sky(['#f9c9b4', '#fbe3c6', '#ffd58a', '#e59a78'], { mist: [['#ffffff', 0.7]], stars: 0 }); c.orb(300, 470, 420, '#ffffff', 1); c.solid('M300 90C352 90 382 134 376 190C372 240 350 272 332 290L334 326Q480 350 520 480L560 900H40L80 480Q120 350 266 326L268 290C250 272 228 240 224 190C218 134 248 90 300 90Z', c.lin([[0, '#fff4da', 0.95], [0.5, '#ffd9a0', 0.9], [1, '#f0a878', 0.9]]), '#fff6dc', 40); c.rays(300, 540, 120, 400, 64, { w: 2.6, opacity: 0.8, color: '#fffbe8' }); c.rays(300, 540, 120, 300, 32, { w: 3 })
    const heart = 'M300 460C270 396 176 408 176 496C176 580 260 620 300 690C340 620 424 580 424 496C424 408 330 396 300 460Z'; c.solid(heart, c.lin([[0, '#ffffff'], [0.4, '#ffc9d6'], [1, '#e8557f']]), '#ff9ab0', 40); const facets = [['M300 460L236 430L230 510L300 540Z', '#ffffff', 0.75], ['M300 460L364 430L372 510L300 540Z', '#ffe1ea', 0.8], ['M176 496L236 430L230 510Z', '#ffb5c8', 0.8], ['M424 496L364 430L372 510Z', '#f48aa8', 0.8], ['M230 510L300 540L300 690L214 578Z', '#ff9fb8', 0.7], ['M372 510L300 540L300 690L386 578Z', '#d9486f', 0.6]]
    for (const [d, color, o] of facets) c.fill(d, color, `opacity="${o}" stroke="#fff" stroke-width="1.6"`); c.line(heart, 5); c.spark(300, 530, 80); c.spark(224, 450, 26); c.spark(386, 456, 22); c.dust(300, 530, 240, 80, '#ffffff', 3.4)
  },
  // Une sphère de lumière émeraude et or flottant dans le calme absolu.
  56(c) {
    c.sky(['#cfeee6', '#eaf6e8', '#ffeec4', '#a9d8c4', '#5fa594'], { mist: [['#ffffff', 0.7]], stars: 0 }); c.orb(300, 400, 380, '#ffffff', 1); c.chrono(300, 400, 232, { n: 12, opacity: 0.55, web: false })
    c.solid('M300 224A176 176 0 1 0 300.1 224Z', c.rad([[0, '#ffffff'], [0.35, '#a5f0cb'], [0.75, '#24a678'], [1, '#0b6f55']], 0.36, 0.3, 0.85), '#9dffd4', 40); c.defs.push('<clipPath id="terre"><circle cx="300" cy="400" r="176"/></clipPath>'); c.add('<g clip-path="url(#terre)">')
    c.fill('M150 330Q200 260 270 280Q300 310 262 350Q276 400 232 420Q200 470 180 420Q130 400 150 330ZM330 300Q410 260 460 330Q470 390 420 400Q440 460 390 520Q350 500 356 440Q316 400 340 370Q310 340 330 300ZM220 500Q270 480 290 530Q270 580 230 570Z', GOLD); c.add(`<path d="M124 400Q300 470 476 400M150 310Q300 370 450 310M150 490Q300 560 450 490M300 224Q210 400 300 576M300 224Q390 400 300 576" stroke="#fff7d2" stroke-width="1.6" fill="none" opacity=".75"/>`); c.add('</g>'); c.ring(300, 400, 176, 4, 1); c.add('<ellipse cx="240" cy="306" rx="46" ry="26" fill="#fff" opacity=".65" transform="rotate(-34 240 306)"/>')
    c.add(`<ellipse cx="300" cy="400" rx="262" ry="66" fill="none" stroke="${GOLD}" stroke-width="4" transform="rotate(-16 300 400)" stroke-dasharray="560 260" stroke-dashoffset="-20"/>`); c.spark(548, 330, 30); c.fill('M0 730H600V900H0Z', c.lin([[0, '#e9fbf2', 0.9], [1, '#5fa594', 0.9]])); c.ell(300, 780, 200, 50, '#3fc090', 0.75); for (let i = 0; i < 7; i += 1) c.add(`<path d="M${300 - 60 - i * 34} ${756 + i * 19}H${300 + 60 + i * 34}" stroke="#ffffff" stroke-width="3" opacity="${0.9 - i * 0.1}" stroke-linecap="round"/>`)
  },
  // Un oiseau majestueux dont les ailes forment un H de lumière au-dessus du Cube.
  57(c) {
    c.sky(['#4f7fc4', '#a9cbe8', '#fdf0d0', '#e8b98a'], { mist: [['#ffffff', 0.9]], stars: 0 }); c.orb(300, 330, 390, '#ffffff', 1); c.rays(300, 330, 100, 440, 40, { color: '#fff', opacity: 0.7 })
    const plume = (x, y, deg, len, w, color) => c.add(`<path transform="translate(${f(x)} ${f(y)}) rotate(${f(deg)})" d="M0 0C${w} ${f(-len * 0.25)} ${w} ${f(-len * 0.8)} 0 ${f(-len)}C${-w} ${f(-len * 0.8)} ${-w} ${f(-len * 0.25)} 0 0ZM0 0V${f(-len * 0.9)}" fill="${color}" stroke="#d3a340" stroke-width="1.6"/>`)
    for (const s of [1, -1]) {
      c.add(`<path d="M300 300Q${300 + s * 70} 262 ${300 + s * 172} 290L${300 + s * 172} 380Q${300 + s * 80} 372 300 420Z" fill="${c.lin([[0, '#ffffff'], [1, '#ffe2a0']])}" stroke="#d3a340" stroke-width="2"/>`)
      for (let i = 0; i < 7; i += 1) plume(300 + s * (112 + i * 14), 346, s * (i - 3) * 3.2, 232 - Math.abs(i - 3) * 16, 15, i % 2 ? '#ffffff' : '#ffedbb')
      for (let i = 0; i < 7; i += 1) plume(300 + s * (112 + i * 14), 326, 180 - s * (i - 3) * 3.2, 232 - Math.abs(i - 3) * 16, 15, i % 2 ? '#ffffff' : '#ffedbb')
      for (let row = 0; row < 3; row += 1) for (let i = 0; i < 6; i += 1) plume(300 + s * (30 + i * 26), 322 + row * 20, 180 - s * 14, 46, 13, (i + row) % 2 ? '#ffffff' : '#fff3cf')
      c.line(`M${300 + s * 154} 126V546`, 5, '#fffdf2', '#ffb52e')
    }
    c.line('M146 336H454', 5, '#fffdf2', '#ffb52e'); for (const a of [-22, -8, 8, 22]) plume(300, 440, 180 + a, 150, 14, a % 4 ? '#fff' : '#ffedbb')
    c.solid('M300 214C328 214 338 244 328 270C350 316 344 400 300 474C256 400 250 316 272 270C262 244 272 214 300 214Z', c.lin([[0, '#ffffff'], [1, '#ffe3a0']]), '#fff0b8'); c.add('<path d="M300 214C328 214 338 244 328 270C350 316 344 400 300 474C256 400 250 316 272 270C262 244 272 214 300 214Z" fill="none" stroke="#d3a340" stroke-width="2.4"/>'); c.fill('M291 246H309L300 276Z', '#c98722'); c.add('<circle cx="286" cy="238" r="4.500" fill="#4a3050"/><circle cx="314" cy="238" r="4.500" fill="#4a3050"/>')
    c.fill('M300 640L430 700L300 764L170 700Z', '#7d82a8'); c.fill('M170 700L300 764V890L170 826Z', '#4a4e74'); c.fill('M430 700L300 764V890L430 826Z', '#33365a'); c.line('M300 640L430 700L300 764L170 700ZM170 700V826L300 890L430 826V700M300 764V890', 3); c.dust(300, 330, 260, 60, '#fff')
  },
  // Un processeur de cristal formant un œil humain.
  58(c) {
    c.sky(['#2c4f8c', '#5f8fc4', '#d8e4ee', '#33568f'], { mist: [['#ffffff', 0.55]], stars: 60 }); c.orb(300, 440, 380, '#eaf8ff', 0.95)
    for (let i = 0; i < 9; i += 1) { const p = 148 + i * 38; const n = [[1, -1], [1, 1]]; for (const [, s] of n) { const y0 = 440 + s * 190; const bend = (i - 4) * 14; c.add(`<path d="M${p} ${y0}V${y0 + s * 60}L${p + bend} ${y0 + s * 100}V${y0 + s * (150 + (i % 3) * 40)}" fill="none" stroke="${GOLD}" stroke-width="3.4"/><circle cx="${p + bend}" cy="${y0 + s * (150 + (i % 3) * 40)}" r="6.500" fill="${PALE}" stroke="${GOLD}" stroke-width="2.4"/>`) } } for (let i = 0; i < 9; i += 1) { const p = 288 + i * 38; for (const s of [1, -1]) c.add(`<path d="M${300 + s * 190} ${p}H${300 + s * (226 + (i % 3) * 22)}" stroke="${GOLD}" stroke-width="3.4"/><circle cx="${300 + s * (226 + (i % 3) * 22)}" cy="${p}" r="6" fill="${PALE}" stroke="${GOLD}" stroke-width="2.4"/>`) }
    c.solid('M126 250H474L490 266V614L474 630H126L110 614V266Z', c.lin([[0, '#ffffff', 0.95], [0.5, '#c9e4f6', 0.92], [1, '#8fb8de', 0.95]], 0, 0, 1, 1), '#ffffff', 40); c.line('M126 250H474L490 266V614L474 630H126L110 614V266Z', 5); c.add(`<path d="M140 280H460V600H140ZM140 330L190 280M410 280L460 330M140 550L190 600M410 600L460 550" fill="none" stroke="#5f8fc0" stroke-width="2.4"/>`); c.fill('M126 250L300 250L110 470V266Z', '#fff', 'opacity=".4"')
    c.eye(300, 440, 0.84, { iris: ['#e9fdff', '#5fc2dc', '#235f9c'] }); for (let i = 0; i < 24; i += 1) { const a = (i / 24) * 6.2832; c.add(`<rect x="-4" y="-4" width="8" height="8" transform="translate(${f(300 + Math.cos(a) * 62)} ${f(437 + Math.sin(a) * 62)}) rotate(${i * 15})" fill="${i % 2 ? '#ffe08a' : '#ffffff'}"/>`) } c.spark(300, 250, 26); c.spark(300, 630, 26)
  },
}

import { GOLD, PALE } from './pinceaux.mjs'

const f = (v) => Math.round(v * 10) / 10
const polar = (x, y, r, deg) => [x + Math.cos((deg * Math.PI) / 180) * r, y + Math.sin((deg * Math.PI) / 180) * r]

export default {
  // Un œil cosmique s'ouvrant dans une nuit étoilée.
  1(c) {
    c.sky(['#1b2a63', '#2b3f86', '#141d4b'], { mist: [['#5aa8e0', 0.8], ['#8f6fd6', 0.6]], stars: 170 })
    c.chrono(300, 440, 238, { n: 12 }); c.orb(300, 440, 270, '#7cc6f0', 0.55)
    c.rays(300, 440, 150, 380, 36, { opacity: 0.35, w: 1.2 })
    c.eye(300, 440, 1.12); c.line('M300 60V292M300 590V840', 1.6); c.spark(300, 202, 30); c.spark(300, 678, 24)
  },
  // Une porte de mercure liquide flottant dans un jardin de brume violette.
  2(c) {
    c.sky(['#3d2a78', '#7a5bb5', '#a98bd0', '#4b3585'], { mist: [['#d9b8ff', 0.9], ['#9fb6ff', 0.6]], stars: 60 })
    c.orb(300, 420, 330, '#e8dcff', 0.7)
    const silver = c.lin([[0, '#ffffff'], [0.25, '#aeb9d6'], [0.45, '#f4f8ff'], [0.7, '#8896bd'], [1, '#e8eefc']], 0, 0, 1, 1)
    c.solid('M178 690V400Q178 230 300 230T422 400V690Z', silver, '#f3ecff')
    for (let i = 0; i < 8; i += 1) c.add(`<ellipse cx="300" cy="450" rx="${14 + i * 13}" ry="${24 + i * 25}" fill="none" stroke="#fff" stroke-width="${3 - i * 0.25}" opacity="${0.85 - i * 0.08}"/>`)
    c.line('M160 700V400Q160 208 300 208T440 400V700', 6); c.line('M120 700H480', 4)
    c.spark(300, 208, 30)
    for (let i = 0; i < 26; i += 1) { const x = c.rnd(-20, 620); const h = c.rnd(60, 190); if (x > 150 && x < 450) continue; c.fill(`M${x} 900Q${x - 30} ${860 - h} ${x + c.rnd(-40, 40)} ${800 - h}Q${x + 26} ${860 - h} ${x + 14} 900Z`, '#2d1c5e', 'opacity=".8"') ; c.orb(x, 800 - h, 16, '#f0c6ff', 0.9) }
    c.ell(300, 760, 420, 70, '#e7d3ff', 0.75); c.ell(120, 640, 220, 50, '#cdb2ff', 0.5); c.ell(500, 590, 200, 44, '#cdb2ff', 0.5)
    c.ell(300, 850, 420, 70, '#d9c0ff', 0.8)
  },
  // Une vapeur nacrée où des milliers de chemins lumineux scintillent.
  3(c) {
    c.sky(['#8fa5cf', '#d9d3ea', '#f3dfd6', '#8a93c4'], { mist: [['#ffffff', 0.9], ['#ffd9ee', 0.7]], stars: 40 })
    c.orb(300, 200, 330, '#fffaf0', 0.9)
    for (let i = 0; i < 46; i += 1) {
      const x = 300 + (i - 22.5) * 19; const bend = c.rnd(-150, 150)
      const d = `M300 880C${300 + (x - 300) * 0.15} ${690} ${f(300 + bend)} ${c.rnd(430, 560)} ${f(300 + (x - 300) * 0.9)} ${f(c.rnd(280, 420))}S${f(x + bend * 0.2)} ${f(c.rnd(170, 230))} ${f(x)} ${f(c.rnd(10, 130))}`
      c.add(`<path d="${d}" fill="none" stroke="${i % 3 ? '#ffffff' : '#d9a63a'}" stroke-width="${f(c.rnd(0.8, 2.4))}" opacity="${f(c.rnd(0.45, 0.95))}"/>`)
    }
    c.line('M300 880C290 690 392 560 330 420S290 230 300 120', 5)
    for (let i = 0; i < 17; i += 1) c.spark(c.rnd(50, 550), c.rnd(80, 640), c.rnd(8, 20), '#fff', '#ffdf8f')
    c.spark(300, 120, 44); c.body_(300, 850, 0.62, '#4b4a86', { glow: '#ffffff' })
  },
  // Une pellicule grise déchirée par une main de lumière.
  4(c) {
    c.sky(['#ffe9b0', '#ffd67a', '#f7b95a'], { mist: [['#ffffff', 0.8]], stars: 0 }); c.orb(300, 430, 380, '#ffffff', 1)
    c.rays(300, 450, 40, 520, 44, { opacity: 0.55, color: '#fff' })
    const tear = 'M286 62L320 150L292 214L352 292L334 360L404 430L370 520L418 604L352 690L362 760L300 850L270 758L214 700L238 610L176 520L214 424L190 346L252 286L240 200Z'
    const grey = c.lin([[0, '#8b90a6'], [0.5, '#5c6178'], [1, '#7c8198']], 0, 0, 1, 1)
    c.add(`<path d="M0 0H600V900H0Z${tear}" fill="${grey}" fill-rule="evenodd"/>`)
    for (let i = 0; i < 40; i += 1) { const y = i * 23; c.add(`<path d="M0 ${y}Q150 ${y + c.rnd(-26, 26)} 300 ${y}T600 ${y}" stroke="${i % 2 ? '#a8adc2' : '#474b61'}" stroke-width="1.4" fill="none" opacity=".35" clip-path="url(#torn)"/>`) }
    c.defs.push(`<clipPath id="torn"><path d="M0 0H600V900H0Z${tear}" clip-rule="evenodd"/></clipPath>`)
    c.line(tear, 5, '#fff6d8', '#ffd05a')
    c.hand(300, 640, 1.32, 4, c.lin([[0, '#ffffff'], [0.6, '#fff1c0'], [1, '#ffd876']]), { glow: '#ffb732' })
    c.dust(300, 450, 260, 60, '#fff')
  },
  // Un temple de cristal blanc plongé dans un silence absolu sous l'océan.
  5(c) {
    c.sky(['#7fd6e4', '#2f8fb5', '#1a5a8d', '#143a6b'], { mist: [['#9fe8f0', 0.7]], stars: 0 })
    for (let i = 0; i < 7; i += 1) c.add(`<path d="M${120 + i * 60} -20L${-40 + i * 100} 900H${60 + i * 105}L${150 + i * 60} -20Z" fill="${c.lin([[0, '#eaffff', 0.5], [1, '#eaffff', 0]])}"/>`)
    c.ell(300, 830, 460, 130, '#cfeff0', 0.65); c.orb(300, 500, 300, '#ffffff', 0.75)
    const ice = c.lin([[0, '#ffffff'], [1, '#bfe2f2']]); const shade = c.lin([[0, '#e4f6ff'], [1, '#86b9d6']])
    c.solid('M110 392L300 250L490 392Z', ice, '#ffffff'); c.fill('M300 250L490 392H300Z', shade, 'opacity=".75"'); c.fill('M100 392H500V424H100Z', ice)
    for (let i = 0; i < 6; i += 1) { const x = 128 + i * 62; c.fill(`M${x} 424H${x + 34}V716H${x}Z`, ice); c.fill(`M${x + 21} 424H${x + 34}V716H${x + 21}Z`, shade) }
    c.fill('M96 716H504V742H96Z', ice); c.fill('M72 742H528V770H72Z', shade); c.fill('M46 770H554V800H46Z', ice)
    c.line('M110 392L300 250L490 392Z', 2.6); c.orb(300, 350, 44, '#ffe08a', 0.95); c.ring(300, 350, 18, 2.4)
    c.crystal(80, 830, 22, 90); c.crystal(530, 836, 26, 110); c.crystal(486, 850, 16, 60); c.crystal(126, 850, 15, 54)
    for (let i = 0; i < 26; i += 1) c.ring(f(c.rnd(40, 560)), f(c.rnd(60, 760)), c.rnd(2, 9), 1.3, 0.7, '#f2ffff')
  },
  // Un visage d'argile se craquelant pour révéler un soleil intérieur.
  6(c) {
    c.sky(['#5b2f4e', '#a4555a', '#e09a62', '#6d3850'], { mist: [['#ffcf8a', 0.7]], stars: 40 })
    c.rays(300, 440, 200, 470, 40, { opacity: 0.6, w: 2.4 }); c.orb(300, 440, 380, '#ffdf8a', 0.95)
    const clay = c.lin([[0, '#e8c3a4'], [0.5, '#c08a6b'], [1, '#8b5745']], 0, 0, 1, 1)
    const face = 'M300 170C420 170 466 270 456 400C450 520 400 640 300 706C200 640 150 520 144 400C134 270 180 170 300 170Z'
    c.solid(face, clay, '#ffca5a', 40); c.fill('M300 170C420 170 466 270 456 400C450 520 400 640 300 706C360 560 380 300 300 170Z', '#6b3b34', 'opacity=".28"')
    c.add('<path d="M186 386Q226 420 272 390M328 390Q374 420 414 386" stroke="#5b2f2b" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M176 340Q222 312 274 338M326 338Q378 312 424 340" stroke="#7a463c" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M296 380Q286 470 272 492Q300 512 326 492" stroke="#7a463c" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M250 572Q300 550 350 572Q300 612 250 572Z" fill="#8f4a40"/>')
    const hole = 'M322 176L352 232L330 270L382 318L366 366L430 420L454 400C462 280 426 178 322 176Z'
    c.fill(hole, c.rad([[0, '#ffffff'], [0.5, '#ffe58f'], [1, '#ffb43c']])); c.orb(400, 286, 130, '#fff6cf', 1)
    c.line('M322 176L352 232L330 270L382 318L366 366L430 420', 4, '#fff8dc', '#ffc43a')
    c.line('M330 270L286 300L300 352L262 420M366 366L340 452L372 520L330 610M262 420L206 460L190 520M340 452L300 470', 3, '#fff3c0', '#ffb52e')
    for (const [x, y, r] of [[470, 214, 18], [500, 300, 12], [486, 160, 11], [524, 244, 9], [446, 138, 10]]) c.fill(`M${x} ${y - r}L${x + r} ${y}L${x + r * 0.2} ${y + r}L${x - r} ${y + r * 0.3}Z`, clay)
  },
  // Un escalier en colimaçon de lumière se transformant en ligne droite.
  7(c) {
    c.sky(['#2b2a6e', '#3f4aa0', '#7565b8', '#2a2a66'], { mist: [['#8fa4ff', 0.7], ['#ffcf9a', 0.35]], stars: 110 })
    c.orb(300, 150, 240, '#fff1c2', 0.85); c.ell(300, 800, 330, 90, '#ffdf8a', 0.7)
    const n = 74; const steps = []
    for (let i = 0; i < n; i += 1) {
      const t = i / (n - 1); const a = t * Math.PI * 7.2; const r = 205 * (1 - t) ** 0.85 + 2; const y = 805 - t * 470
      steps.push([Math.sin(a), 300 + Math.cos(a) * r, y + Math.sin(a) * r * 0.26, 300 + Math.cos(a) * r * 0.42, y + Math.sin(a) * r * 0.11, t])
    }
    steps.sort((p, q) => p[0] - q[0])
    for (const [z, x1, y1, x2, y2, t] of steps) c.add(`<path d="M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}" stroke="${z > 0 ? '#fff3c4' : '#d9a83e'}" stroke-width="${f(12 - t * 8)}" stroke-linecap="round" opacity="${z > 0 ? 1 : 0.65}"/>`)
    let d = ''
    for (let i = 0; i <= 260; i += 1) { const t = i / 260; const a = t * Math.PI * 7.2; const r = 205 * (1 - t) ** 0.85 + 2; d += `${i ? 'L' : 'M'}${f(300 + Math.cos(a) * r)} ${f(805 - t * 470 + Math.sin(a) * r * 0.26)}` }
    c.line(d, 3.4); c.line('M300 340V120', 6, '#fff8dc'); c.spark(300, 110, 60)
  },
  // Une ancre géante en émeraude plongée dans le cœur de la Terre.
  8(c) {
    c.sky(['#cfe9d2', '#8fcfae', '#5d8f6d'], { mist: [['#ffffff', 0.6]], stars: 0 })
    const strata = ['#7b8f55', '#a3794b', '#8a5a3c', '#6c4133', '#53302f', '#3f2430']
    strata.forEach((color, i) => c.fill(`M0 ${250 + i * 92}Q150 ${230 + i * 92 - i * 6} 300 ${262 + i * 96}T600 ${250 + i * 92}V900H0Z`, color))
    c.orb(300, 760, 300, '#ffb03a', 1); c.orb(300, 770, 140, '#fff3b8', 1)
    for (let i = 0; i < 40; i += 1) c.add(`<circle cx="${f(c.rnd(0, 600))}" cy="${f(c.rnd(300, 860))}" r="${f(c.rnd(1, 5))}" fill="#ffdf9a" opacity="${f(c.rnd(0.2, 0.7))}"/>`)
    const em = c.lin([[0, '#d9ffe6'], [0.3, '#3fd08d'], [0.7, '#0f8f5f'], [1, '#07593f']], 0, 0, 1, 1)
    const anchor = 'M278 262H322V330H398L412 352L398 374H322V640Q408 622 438 530L402 546L454 448L500 556L464 542Q430 704 300 740Q170 704 136 542L100 556L146 448L198 546L162 530Q192 622 278 640V374H202L188 352L202 330H278Z'
    c.solid(anchor, em, '#6dffc0', 40); c.fill('M278 262H300V740Q170 704 136 542L162 530Q192 622 278 640V374H202L188 352H278Z', '#dcffe9', 'opacity=".28"'); c.line(anchor, 2.6)
    c.add(`<circle cx="300" cy="206" r="50" fill="none" stroke="${em}" stroke-width="24"/>`); c.ring(300, 206, 63, 2.4, 1); c.ring(300, 206, 37, 2.4, 1); c.spark(300, 352, 34)
  },
  // Un vent électrique traversant une forêt de symboles dorés.
  9(c) {
    c.sky(['#1f4f7c', '#2f86a8', '#7cc7c4', '#1c4b6e'], { mist: [['#b8fff2', 0.8]], stars: 40 }); c.orb(380, 360, 330, '#e6fff4', 0.6)
    const glyphs = ['M0 -16V16M-12 -4H12', 'M-13 10L0 -15L13 10Z', 'M-12 0A12 12 0 1 1 12 0A12 12 0 1 1 -12 0M0 -5V5', 'M-12 -12L12 12M12 -12L-12 12', 'M-13 -8Q0 -20 13 -8Q0 4 -13 -8M0 -2V16', 'M0 -16L14 0L0 16L-14 0Z']
    for (let i = 0; i < 15; i += 1) {
      const x = 10 + i * 42 + c.rnd(-10, 10); const back = i % 2; const w = back ? 5 : 11
      c.add(`<path d="M${f(x)} 900Q${f(x + c.rnd(-14, 14))} 520 ${f(x + c.rnd(-10, 26))} ${back ? 220 : 90}" stroke="${back ? '#c79c3c' : GOLD}" stroke-width="${w}" fill="none" opacity="${back ? 0.6 : 1}"/>`)
      if (!back) for (const [dy, side] of [[190, 1], [260, -1], [350, 1], [430, -1]]) c.add(`<path d="M${f(x + 8)} ${dy + 60}Q${f(x + side * 30)} ${dy + 40} ${f(x + side * 48)} ${dy - 20}" stroke="${GOLD}" stroke-width="5" fill="none" stroke-linecap="round"/>`)
      for (let k = 0; k < 5; k += 1) { const y = c.rnd(90, 480); const s = back ? 0.8 : 1.25; c.add(`<path transform="translate(${f(x + c.rnd(-26, 30))} ${f(y)}) scale(${s})" d="${glyphs[Math.floor(c.rnd(0, 6))]}" fill="none" stroke="${PALE}" stroke-width="2.4" opacity="${back ? 0.65 : 1}"/>`) }
    }
    for (let i = 0; i < 9; i += 1) { const y = 250 + i * 48; c.line(`M-20 ${y + 40}C140 ${y - 90} 240 ${y + 120} 390 ${y}S560 ${y - 70} 620 ${y - 30}`, i % 3 ? 1.8 : 4, '#f2ffff', '#38e0ff') }
    c.line('M60 430L130 400L118 440L210 392L198 436L300 396', 3, '#ffffff', '#4fe8ff')
  },
  // Une surface noire polie reflétant la vérité sans compromis.
  10(c) {
    c.sky(['#6a5a86', '#a58aa6', '#d9b98f', '#574670'], { mist: [['#ffe3b8', 0.6]], stars: 30 }); c.orb(300, 430, 390, '#ffe9bb', 0.8)
    c.add(`<ellipse cx="300" cy="430" rx="206" ry="286" fill="${GOLD}"/>`)
    for (let i = 0; i < 36; i += 1) { const [x, y] = [300 + Math.cos(i / 36 * 6.283) * 206, 430 + Math.sin(i / 36 * 6.283) * 286]; c.add(`<circle cx="${f(x)}" cy="${f(y)}" r="${i % 3 ? 7 : 13}" fill="${GOLD}"/>`) }
    c.add(`<ellipse cx="300" cy="430" rx="180" ry="258" fill="${c.lin([[0, '#454b6c'], [0.35, '#14162a'], [0.7, '#1b1d36'], [1, '#3b3f62']], 0, 0, 1, 1)}"/>`)
    c.defs.push('<clipPath id="obs"><ellipse cx="300" cy="430" rx="180" ry="258"/></clipPath>')
    c.add('<g clip-path="url(#obs)">'); c.orb(300, 400, 190, '#ffcf6a', 0.55); c.body_(300, 770, 1.45, c.lin([[0, '#fff2c0'], [0.5, '#d9a441'], [1, '#5a4668']]), { glow: '#ffc24a' })
    c.fill('M110 120L230 90L130 760L20 760Z', '#fff', 'opacity=".13"'); c.fill('M270 90L300 86L196 760L166 760Z', '#fff', 'opacity=".1"'); c.add('</g>')
    c.spark(300, 128, 34); c.line('M300 716V800M250 800H350', 6); c.ell(300, 830, 220, 26, '#fff2cf', 0.7)
  },
  // Une silhouette assise en tailleur devant une porte qui s'ouvre d'elle-même.
  11(c) {
    c.sky(['#28406f', '#4c6c9c', '#8aa2b8', '#2b3b66'], { mist: [['#cfe2ff', 0.6]], stars: 90 })
    c.orb(300, 400, 380, '#ffe9b0', 0.9)
    c.fill('M196 690V330Q196 210 300 210T404 330V690Z', c.lin([[0, '#fffdf2'], [0.6, '#ffe9a6'], [1, '#ffcf66']])); c.fill('M196 690H404L560 900H40Z', c.lin([[0, '#ffe08a', 0.85], [1, '#ffe08a', 0]]))
    const wood = c.lin([[0, '#54679b'], [1, '#2b3766']], 0, 0, 1, 0)
    c.fill('M196 690V330Q196 262 230 234L128 190V748Z', wood); c.fill('M404 690V330Q404 262 370 234L472 190V748Z', wood); c.line('M196 690V330Q196 262 230 234L128 190V748ZM404 690V330Q404 262 370 234L472 190V748Z', 3)
    c.line('M178 690V330Q178 190 300 190T422 330V690', 5); c.rays(300, 380, 60, 300, 28, { opacity: 0.5, color: '#fff' }); c.ring(170, 470, 8, 4, 1); c.ring(430, 470, 8, 4, 1)
    c.ell(300, 800, 210, 34, '#1d2850', 0.8); c.seated(300, 790, 1.2, '#1f2a55', '#fff0b8'); c.spark(300, 150, 28)
  },
  // Une tour de lumière blanche guidant des navires d'argent.
  12(c) {
    c.sky(['#1f3573', '#4a64ad', '#e6a98a', '#f7d9a5', '#3b5f96', '#1f3a70'], { mist: [['#ffd9b8', 0.45]], stars: 60 })
    c.add(`<path d="M300 250L-60 120V330ZM300 250L660 120V330Z" fill="${c.rad([[0, '#fffbe0', 1], [1, '#ffeaa0', 0]])}"/>`); c.orb(300, 250, 210, '#fff7d0', 1)
    c.fill('M0 610H600V900H0Z', c.lin([[0, '#7f9cc9'], [0.4, '#3a5f9c'], [1, '#1b3570']]))
    for (let i = 0; i < 46; i += 1) { const y = c.rnd(620, 890); const x = c.rnd(-20, 560); c.add(`<path d="M${f(x)} ${f(y)}h${f(c.rnd(20, 90))}" stroke="#fff3cf" stroke-width="2" opacity="${f(c.rnd(0.15, 0.65))}"/>`) }
    c.ell(300, 760, 70, 200, '#fff6cc', 0.75); c.fill('M150 660Q190 600 250 602H350Q420 606 456 660Q300 692 150 660Z', '#28406f')
    c.solid('M262 616L276 306H324L338 616Z', c.lin([[0, '#ffffff'], [0.55, '#f4f6ff'], [1, '#a9b7da']], 0, 0, 1, 0), '#ffffff'); c.fill('M264 560h72l2 26h-76zM270 450h60l1.500 26h-63zM275 350h50l1 22h-52z', GOLD)
    c.fill('M260 288H340V306H260Z', GOLD); c.fill('M274 224H326V288H274Z', '#fffbe0'); c.fill('M264 224Q300 170 336 224Z', GOLD); c.spark(300, 254, 70)
    for (const [x, y, s] of [[110, 720, 1.1], [488, 700, 0.9], [420, 800, 1.35]]) c.add(`<g transform="translate(${x} ${y}) scale(${s})"><path d="M-46 0H48Q38 26 18 28H-22Q-40 24 -46 0Z" fill="#e8eefb"/><path d="M0 -84V0H-38Q-6 -36 0 -84ZM6 -70Q34 -36 40 0H6Z" fill="#ffffff"/><path d="M0 -92V4" stroke="#c9a84c" stroke-width="3"/><path d="M-46 0H48" stroke="#93a3c8" stroke-width="3"/></g>`)
  },
  // Une vaste étendue de sable de quartz sous un ciel de diamants.
  13(c) {
    c.sky(['#5a5fae', '#a48fc9', '#f0c3b8', '#fbe6c4'], { mist: [['#ffffff', 0.5]], stars: 70 })
    for (let i = 0; i < 24; i += 1) { const x = c.rnd(30, 570); const y = c.rnd(40, 380); const s = c.rnd(6, 20); c.orb(x, y, s * 2.4, '#ffffff', 0.7); c.add(`<path d="M${f(x)} ${f(y + s)}L${f(x - s)} ${f(y - s * 0.25)}L${f(x - s * 0.5)} ${f(y - s * 0.8)}H${f(x + s * 0.5)}L${f(x + s)} ${f(y - s * 0.25)}Z" fill="#fff" stroke="#b9c9f0" stroke-width="1.2"/><path d="M${f(x - s)} ${f(y - s * 0.25)}H${f(x + s)}M${f(x - s * 0.35)} ${f(y - s * 0.25)}L${f(x)} ${f(y + s)}L${f(x + s * 0.35)} ${f(y - s * 0.25)}" stroke="#9fb3e6" stroke-width="1" fill="none"/>`) }
    c.orb(300, 520, 240, '#fff7dd', 0.95)
    const dunes = [['M0 560Q150 480 300 545T600 520V900H0Z', '#fff2de', '#e3b99a'], ['M0 640Q200 560 380 650T600 610V900H0Z', '#fff8ea', '#d9ac92'], ['M0 760Q180 640 330 720T600 720V900H0Z', '#ffffff', '#cf9f8c']]
    for (const [d, a, b] of dunes) { c.fill(d, c.lin([[0, a], [1, b]])); c.add(`<path d="${d.replace(/V900.*/, '')}" stroke="${GOLD}" stroke-width="2.4" fill="none"/>`) }
    c.crystal(130, 730, 24, 130); c.crystal(166, 740, 15, 78, undefined, 14); c.crystal(100, 742, 14, 70, undefined, -14); c.crystal(470, 690, 20, 104, undefined, 6); c.crystal(498, 700, 12, 60, undefined, 18)
    c.line('M300 880Q340 800 290 740T330 640T300 545', 2.6); c.dust(300, 760, 300, 70, '#ffffff', 2.4)
  },
  // Deux mains de lumière reliées par un fil d'or scintillant.
  14(c) {
    c.sky(['#54357f', '#96599f', '#f0a59a', '#5b3b86'], { mist: [['#ffd0c0', 0.6]], stars: 90 }); c.chrono(300, 440, 215, { n: 10, opacity: 0.5 }); c.orb(300, 440, 300, '#ffe8b8', 0.85)
    const skin = c.lin([[0, '#ffffff'], [1, '#ffdf9a']])
    c.hand(56, 610, 1.18, 52, skin, { glow: '#ffd98a' }); c.hand(544, 270, 1.18, -128, skin, { glow: '#ffd98a' })
    c.line('M212 520C250 420 330 520 300 440S356 380 388 360', 4.5); c.line('M206 500C300 560 270 380 340 420S380 330 392 380M226 480C200 380 380 480 372 344', 2.4)
    c.spark(300, 440, 58); c.dust(300, 440, 170, 60)
  },
  // Une clé ancienne en or massif flottant devant une serrure de lumière.
  15(c) {
    c.sky(['#2c3f86', '#5a6fc0', '#c9a6d6', '#33407f'], { mist: [['#e7d2ff', 0.6]], stars: 90 }); c.rays(300, 390, 120, 460, 48, { opacity: 0.45, color: '#fff7d6' })
    c.orb(300, 400, 340, '#fff3c6', 0.95); c.ring(300, 400, 196, 3); c.ring(300, 400, 208, 1.2)
    c.solid('M300 260A84 84 0 0 1 344 416L372 560H228L256 416A84 84 0 0 1 300 260Z', c.rad([[0, '#ffffff'], [0.7, '#fff6d6'], [1, '#ffe08a']]), '#ffffff', 40)
    c.line('M300 260A84 84 0 0 1 344 416L372 560H228L256 416A84 84 0 0 1 300 260Z', 4)
    c.add(`<g transform="rotate(-32 300 610) translate(0 40)"><g filter="url(#b18)" opacity=".7"><path d="M290 480H310V760H290Z" fill="#ffb52e"/></g><path d="M288 470H312V766H288ZM312 690H356V712H336V726H312ZM312 734H350V758H312Z" fill="${GOLD}"/><path d="M288 470H296V766H288Z" fill="#fff8dc" opacity=".8"/><path d="M274 456H326V478H274ZM280 494H320V506H280Z" fill="${GOLD}"/><g fill="none" stroke="${GOLD}"><circle cx="300" cy="398" r="40" stroke-width="15"/><circle cx="244" cy="398" r="26" stroke-width="12"/><circle cx="356" cy="398" r="26" stroke-width="12"/><circle cx="300" cy="342" r="26" stroke-width="12"/></g><circle cx="300" cy="398" r="13" fill="#6ec4ff"/></g>`)
    c.spark(420, 330, 26); c.spark(178, 300, 20); c.dust(300, 420, 280, 50)
  },
  // Une flamme violette transmutant du plomb en or liquide.
  16(c) {
    c.sky(['#3b1f63', '#6a35a0', '#b86ab8', '#45235f'], { mist: [['#f0a8ff', 0.6]], stars: 50 }); c.orb(300, 400, 380, '#e79bff', 0.75)
    const flames = [['M300 90C360 220 470 300 452 460C444 570 380 620 300 620S156 570 148 460C130 300 250 250 300 90Z', '#8c3fe0', '#c88bff'], ['M306 190C346 300 422 350 410 470C402 560 358 600 300 600S198 560 192 470C184 360 280 320 306 190Z', '#b15cf5', '#ebb8ff'], ['M296 300C326 380 370 410 362 490C356 556 332 584 300 584S244 556 238 490C232 420 286 390 296 300Z', '#f2d2ff', '#ffffff']]
    for (const [d, a, b] of flames) c.solid(d, c.lin([[0, a], [1, b]]), a, 18)
    c.fill('M244 420L356 420L372 478H228Z', c.lin([[0, '#a3a9bb'], [1, '#5d6378']])); c.fill('M244 420L356 420L346 408H256Z', '#c9cedd'); c.line('M252 478Q256 500 254 524M300 478V572M346 478Q344 500 348 540', 8, '#ffe07a', null); c.orb(254, 540, 16, '#ffd04a', 1); c.orb(348, 556, 16, '#ffd04a', 1)
    c.solid('M170 590H430Q424 716 356 744H244Q176 716 170 590Z', c.lin([[0, '#4a3a63'], [0.5, '#8573a6'], [1, '#3a2c52']], 0, 0, 1, 0), '#ffb84a'); c.add(`<ellipse cx="300" cy="592" rx="130" ry="26" fill="${c.lin([[0, '#fff3b8'], [1, '#e7a326']])}"/><ellipse cx="300" cy="592" rx="130" ry="26" fill="none" stroke="${GOLD}" stroke-width="5"/>`)
    c.line('M414 610Q452 640 450 730T456 850', 15, '#ffd45a', '#ff9f1a'); c.ell(456, 862, 130, 24, '#ffd45a', 1); c.line('M236 744L214 800M364 744L386 800', 9); c.dust(300, 300, 220, 60)
  },
  // Une membrane géométrique entourant le corps, laissant passer l'or et bloquant le gris.
  17(c) {
    c.sky(['#1c4a70', '#2f7f96', '#8fd0c0', '#1f5273'], { mist: [['#c8fff0', 0.55]], stars: 70 }); c.orb(300, 450, 330, '#fff2c4', 0.8)
    const pt = (r, k, n, off = 0) => [300 + Math.cos((k / n) * 6.2832 + off) * r * 0.78, 450 + Math.sin((k / n) * 6.2832 + off) * r]
    let d = ''; const levels = [[290, 14, 0], [250, 14, 0.224], [196, 14, 0], [140, 14, 0.224]]
    levels.forEach(([r, n, o], i) => { for (let k = 0; k < n; k += 1) { const p = pt(r, k, n, o); const q = pt(r, k + 1, n, o); d += `M${f(p[0])} ${f(p[1])}L${f(q[0])} ${f(q[1])}`; if (levels[i + 1]) { const [r2, , o2] = levels[i + 1]; for (const m of [0, i % 2 ? 1 : -1]) { const s = pt(r2, k + m, n, o2); d += `M${f(p[0])} ${f(p[1])}L${f(s[0])} ${f(s[1])}` } } } })
    c.add(`<ellipse cx="300" cy="450" rx="226" ry="290" fill="${c.rad([[0, '#fff', 0], [0.7, '#c9fff2', 0.1], [1, '#e9fff8', 0.5]])}"/>`); c.line(d, 1.7, GOLD, '#bffff0')
    c.body_(300, 640, 1.42, c.lin([[0, '#ffffff'], [1, '#ffe6a0']]), { glow: '#ffe6a0' })
    for (let i = 0; i < 26; i += 1) { const a = c.rnd(0, 6.28); const [x, y] = [300 + Math.cos(a) * c.rnd(256, 320), 450 + Math.sin(a) * c.rnd(320, 410)]; const s = c.rnd(8, 20); c.fill(`M${f(x)} ${f(y - s)}L${f(x + s)} ${f(y)}L${f(x + s * 0.2)} ${f(y + s)}L${f(x - s)} ${f(y + s * 0.4)}Z`, '#7f8799', 'stroke="#c4c9d6" stroke-width="1.4"') }
    c.dust(300, 440, 200, 90, '#ffe48f', 4)
  },
  // Des mots de lumière sortant d'une bouche et se transformant en cristaux.
  18(c) {
    c.sky(['#38508f', '#8b7fc2', '#f3b7b0', '#b0567c'], { mist: [['#ffe3d8', 0.6]], stars: 50 }); c.orb(300, 640, 330, '#ffe9bd', 0.9)
    c.solid('M110 690Q190 602 262 612Q300 626 338 612Q410 602 490 690Q400 806 300 806T110 690Z', c.lin([[0, '#f58fa0'], [0.45, '#c74668'], [1, '#e67a8f']]), '#ffc6b0')
    c.fill('M150 690Q230 652 300 664Q370 652 450 690Q370 734 300 734T150 690Z', c.rad([[0, '#ffffff'], [0.6, '#ffefb0'], [1, '#ffc95e']])); c.line('M110 690Q190 602 262 612Q300 626 338 612Q410 602 490 690Q400 806 300 806T110 690Z', 2.6)
    c.orb(300, 690, 150, '#fff8d8', 1); c.fill('M190 770Q300 800 410 770Q300 788 190 770Z', '#fff', 'opacity=".45"')
    const words = ['joie', 'paix', 'force', 'vrai', 'graine']
    words.forEach((word, i) => { const t = i / 4; c.add(`<text x="${f(300 + (i % 2 ? 78 : -78) * (0.55 + t * 0.5))}" y="${f(594 - t * 178)}" text-anchor="middle" font-family="Georgia,'DejaVu Serif',serif" font-style="italic" font-size="${f(46 - t * 8)}" fill="#fffdf0" stroke="#8a2f55" stroke-width="5" paint-order="stroke" transform="rotate(${f(Math.sin(i * 2.1) * 13)} 300 ${f(618 - t * 230)})">${word}</text>`) })
    for (let i = 0; i < 19; i += 1) c.crystal(c.rnd(70, 530), c.rnd(140, 380), c.rnd(9, 24), c.rnd(40, 110), i % 3 ? undefined : ['#fffbe6', '#ffe9a6', '#f0bf52', '#c08a24'], c.rnd(-32, 32))
    c.spark(300, 96, 34); c.dust(300, 330, 260, 60, '#fff')
  },
  // Un calice d'argent vide rayonnant d'une lumière blanche.
  19(c) {
    c.sky(['#4d6499', '#93a9cf', '#dfe3f0', '#5c6fa3'], { mist: [['#ffffff', 0.7]], stars: 60 }); c.rays(300, 320, 60, 480, 52, { opacity: 0.6, color: '#fff' }); c.orb(300, 300, 380, '#ffffff', 1)
    const silver = c.lin([[0, '#7f8db3'], [0.22, '#ffffff'], [0.45, '#b7c2de'], [0.7, '#f6f9ff'], [1, '#6d7aa3']], 0, 0, 1, 0)
    c.solid('M150 330H450Q446 520 340 560Q318 572 318 610V700Q320 730 400 752V780H200V752Q280 730 282 700V610Q282 572 260 560Q154 520 150 330Z', silver, '#ffffff', 40)
    c.add(`<ellipse cx="300" cy="330" rx="150" ry="36" fill="${c.rad([[0, '#ffffff'], [0.7, '#fffbe8'], [1, '#ffe9ac']])}"/><ellipse cx="300" cy="330" rx="150" ry="36" fill="none" stroke="${GOLD}" stroke-width="6"/><ellipse cx="300" cy="640" rx="34" ry="17" fill="${GOLD}"/><path d="M200 780H400" stroke="${GOLD}" stroke-width="7" stroke-linecap="round"/><path d="M168 420Q300 470 432 420" stroke="${GOLD}" stroke-width="4" fill="none"/>`)
    c.add(`<path d="M160 326L60 -20H540L440 326Z" fill="${c.lin([[0, '#fff', 0], [1, '#fff', 0.75]])}"/>`); c.chrono(300, 330, 236, { n: 12, opacity: 0.35, web: false }); c.spark(300, 300, 66, '#ffffff', '#ffffff'); c.dust(300, 180, 160, 60, '#ffffff')
  },
  // Un faisceau laser bleu scannant des lignes de code dorées.
  20(c) {
    c.sky(['#16386f', '#2358a0', '#3f86c8', '#17396f'], { mist: [['#7fd0ff', 0.5]], stars: 20 })
    for (let row = 0; row < 25; row += 1) { let x = 50 + (row % 4) * 22; const y = 76 + row * 31; while (x < 540) { const w = c.rnd(16, 84); if (c.rnd() > 0.16) c.add(`<path d="M${f(x)} ${y}h${f(Math.min(w, 548 - x))}" stroke="${Math.abs(y - 450) < 70 ? '#fff3c0' : '#d9ab44'}" stroke-width="${Math.abs(y - 450) < 70 ? 9 : 6}" stroke-linecap="round" opacity="${Math.abs(y - 450) < 170 ? 1 : 0.6}"/>`); x += w + 18 } }
    c.fill('M300 90L-40 456H640Z', c.lin([[0, '#9fe6ff', 0.75], [1, '#4fc3ff', 0.15]])); c.ell(300, 456, 380, 60, '#7fdcff', 0.95); c.line('M-20 456H620', 7, '#ffffff', '#1fb6ff')
    c.eye(300, 128, 0.56); c.ring(300, 456, 70, 4, 1, '#ffffff'); c.ring(300, 456, 88, 1.6, 0.9, '#ffffff'); c.line('M272 458L292 480L332 434', 8, '#ffffff', '#6bffcf')
  },
  // Un marteau de foudre s'abattant sur une muraille de pierre noire.
  21(c) {
    c.sky(['#3a3f86', '#6f74bf', '#b3a6dd', '#3a3a72'], { mist: [['#cfd8ff', 0.8]], stars: 20 }); c.orb(300, 560, 340, '#fff2c0', 0.9)
    for (let row = 0; row < 7; row += 1) for (let k = -1; k < 6; k += 1) { const x = k * 118 + (row % 2) * 58; const y = 570 + row * 50; c.add(`<rect x="${x + 2}" y="${y + 2}" width="114" height="46" rx="5" fill="${['#34384f', '#2b2e44', '#40445e'][(row + k + 7) % 3]}" stroke="#5d6385" stroke-width="1.6"/>`) }
    c.line('M300 566L268 640L318 690L270 770L316 830L290 900M300 566L380 630L356 700L430 770L420 860M300 566L210 620L226 700L150 760L170 850', 5, '#fffbe0', '#ffbb33')
    for (const [x, y, s, a] of [[130, 500, 26, 20], [470, 480, 30, -18], [210, 440, 17, 40], [404, 430, 18, 10], [74, 430, 15, 60], [528, 400, 16, 30]]) c.add(`<rect x="${x - s}" y="${y - s * 0.7}" width="${s * 2}" height="${s * 1.4}" rx="4" transform="rotate(${a} ${x} ${y})" fill="#3a3e58" stroke="${GOLD}" stroke-width="1.6"/>`)
    c.add('<g transform="rotate(-24 300 420)">'); c.solid('M286 60H314V350H286Z', c.lin([[0, '#8a5a34'], [0.5, '#d39a5a'], [1, '#6f4526']], 0, 0, 1, 0), '#ffd76a'); for (let i = 0; i < 7; i += 1) c.add(`<path d="M284 ${90 + i * 32}L316 ${106 + i * 32}" stroke="${GOLD}" stroke-width="6"/>`)
    c.solid('M184 346H416L436 376V474L416 504H184L164 474V376Z', c.lin([[0, '#f3f7ff'], [0.45, '#9aa8d0'], [1, '#5c6a9a']]), '#8fd8ff', 40); c.line('M184 346H416L436 376V474L416 504H184L164 474V376ZM204 370H396V480H204Z', 3.4); c.line('M320 382L280 430H312L284 474', 6, '#fff', '#4fd6ff'); c.add('</g>')
    c.line('M520 20L440 170L486 186L380 340M80 30L140 190L104 204L190 350', 4, '#ffffff', '#5fd0ff'); c.spark(300, 560, 90)
  },
  // Lame d'éclair bleu électrique tranchant l'obscurité.
  22(c) {
    c.sky(['#2a2f63', '#454c94', '#232752'], { mist: [['#7f8cff', 0.5]], stars: 90 })
    c.fill('M452 -20L640 -20V900H60Z', c.lin([[0, '#5d86d6', 0.9], [1, '#9fe3ff', 0.5]])); c.orb(300, 400, 360, '#59c9ff', 0.75)
    c.add('<g transform="rotate(27 300 450)">'); c.solid('M300 20L330 90V620H270V90Z', c.lin([[0, '#1fa3ff'], [0.42, '#e9fcff'], [0.5, '#ffffff'], [0.58, '#a8ecff'], [1, '#1583e8']], 0, 0, 1, 0), '#2fc0ff', 40)
    c.line('M300 24L330 90V620M300 24L270 90V620', 2.6, '#f2ffff', '#36c6ff'); c.line('M300 110L290 210L310 300L292 400L308 500L300 610', 3, '#ffffff', '#7fe6ff')
    c.fill('M176 616Q300 590 424 616L436 640Q300 666 164 640Z', GOLD); c.fill('M282 646H318V776H282Z', c.lin([[0, '#2b3f86'], [1, '#5a74c8']])); for (let i = 0; i < 6; i += 1) c.add(`<path d="M280 ${660 + i * 20}L320 ${670 + i * 20}" stroke="${GOLD}" stroke-width="5"/>`)
    c.add(`<circle cx="300" cy="796" r="26" fill="${GOLD}"/><circle cx="300" cy="796" r="12" fill="#58d0ff"/><circle cx="300" cy="630" r="13" fill="#58d0ff"/>`); c.add('</g>')
    c.line('M470 150L540 120L520 176L590 160M180 560L110 590L134 620L60 660M430 330L500 336L470 380L548 400', 3, '#ffffff', '#36c6ff'); c.spark(472, 66, 48, '#fff', '#7fe6ff')
  },
  // Une huile violette scintillante se répandant sur des plaies de lumière.
  23(c) {
    c.sky(['#7d63b8', '#b79ad8', '#f0d6e6', '#8a6ec0'], { mist: [['#ffffff', 0.6]], stars: 50 }); c.orb(300, 600, 340, '#fff3cf', 0.9)
    c.line('M300 860L276 770L322 700L282 620L326 560M322 700L402 664L420 596M282 620L196 590L180 520M276 770L190 760L140 700M322 700L420 760L470 720', 7, '#fffbe6', '#ffc24a')
    c.fill('M96 150Q150 96 210 140L330 262Q356 290 330 318L298 350Q270 376 242 350L120 228Q80 190 96 150Z', c.lin([[0, '#e8d2ff', 0.9], [0.5, '#8d4fd6', 0.95], [1, '#5b2a9c']], 0, 0, 1, 1)); c.fill('M128 152Q152 138 176 160L290 276L274 292L142 180Q122 166 128 152Z', '#fff', 'opacity=".55"'); c.line('M96 150Q150 96 210 140L330 262Q356 290 330 318L298 350Q270 376 242 350L120 228Q80 190 96 150Z', 3)
    c.fill('M314 334L346 302L372 328L340 360Z', GOLD)
    const oil = c.lin([[0, '#a45cf0'], [0.5, '#c993ff'], [1, '#7c38cf']]); c.solid('M352 340Q392 400 378 470Q360 520 390 560Q440 590 432 650Q400 690 350 660Q330 720 290 700Q262 760 226 716Q170 712 200 650Q176 590 240 596Q300 560 340 540Q330 480 352 440Q360 390 340 356Z', oil, '#c88bff'); c.add('<path d="M362 380Q380 440 362 500M250 620Q300 590 350 600" stroke="#fff" stroke-width="7" fill="none" stroke-linecap="round" opacity=".6"/>')
    c.dust(320, 620, 130, 90, '#ffffff', 3.4); c.spark(270, 660, 30); c.spark(396, 610, 24); c.crystal(480, 300, 24, 120, ['#f7ecff', '#d2a8ff', '#a066e0', '#6d35ad'], 8); c.crystal(516, 306, 15, 74, ['#f7ecff', '#d2a8ff', '#a066e0', '#6d35ad'], 20)
  },
  // Une boussole dont l'aiguille est faite d'une étoile filante.
  24(c) {
    c.sky(['#1f3777', '#3b5eb0', '#7a7fd0', '#223a78'], { mist: [['#9fc0ff', 0.7], ['#ffcfa6', 0.3]], stars: 150 }); c.orb(300, 440, 340, '#cfe2ff', 0.5)
    c.add(`<circle cx="300" cy="440" r="232" fill="${c.rad([[0, '#3a5bb0', 0.55], [0.8, '#1b2f6b', 0.75], [1, '#101d4a', 0.9]])}" stroke="${GOLD}" stroke-width="16"/>`); c.chrono(300, 440, 192, { n: 16, opacity: 0.8 })
    for (let i = 0; i < 8; i += 1) { const [x, y] = polar(300, 440, i % 2 ? 108 : 178, i * 45 - 90); const [a, b] = polar(300, 440, 26, i * 45 - 45); const [p, q] = polar(300, 440, 26, i * 45 - 135); c.fill(`M300 440L${f(a)} ${f(b)}L${f(x)} ${f(y)}Z`, '#d2a03a'); c.fill(`M300 440L${f(p)} ${f(q)}L${f(x)} ${f(y)}Z`, '#fff0be') }
    c.fill('M440 262L292 452L276 462L150 640L262 448Z', c.lin([[0, '#ffffff'], [0.5, '#a8e6ff', 0.9], [1, '#5fb4ff', 0]], 1, 0, 0, 1)); c.line('M150 640L440 262', 3, '#ffffff', '#7fd8ff'); c.spark(446, 254, 74); c.dust(210, 560, 80, 50, '#ffffff'); c.add(`<circle cx="300" cy="440" r="15" fill="${GOLD}"/>`); c.ring(300, 186, 24, 9, 1); c.spark(300, 800, 26)
  },
  // Un outil de précision retirant les éclats de pierre d'une statue de lumière.
  25(c) {
    c.sky(['#8593b8', '#c9c6d6', '#f3dfc0', '#8d8aa8'], { mist: [['#ffffff', 0.6]], stars: 10 }); c.orb(260, 380, 360, '#fff3c8', 0.95)
    const stone = c.lin([[0, '#b8b2b0'], [1, '#6f6a74']], 0, 0, 1, 1)
    c.fill('M96 900L80 640L120 560L96 470L150 400L190 430V900ZM420 900L460 700L430 600L470 520L410 470L370 500V900Z', stone); c.fill('M96 900L80 640L190 700L420 720L460 700L440 900Z', stone)
    c.add('<path d="M80 640L190 700L200 820M460 700L420 720L400 860M120 560L180 590M430 600L390 640" stroke="#575260" stroke-width="3" fill="none"/>')
    const lum = c.lin([[0, '#ffffff'], [0.6, '#fff0bf'], [1, '#ffd77a']])
    c.solid('M270 150C330 150 356 196 350 250C346 296 330 322 316 336L318 380Q400 396 416 470Q420 560 392 720H160Q132 560 142 470Q156 396 232 380L232 336Q196 310 192 250C188 196 214 150 270 150Z', lum, '#ffe08a', 40)
    c.add('<path d="M226 250Q244 262 262 250M286 250Q306 262 324 250M274 252Q270 286 264 294Q276 302 288 294M252 316Q274 328 296 316M196 226Q226 150 286 160Q340 172 346 232" stroke="#c78f2c" stroke-width="3.4" fill="none" stroke-linecap="round"/>'); c.line('M196 480Q270 540 350 480M272 400V640', 1.6)
    c.add('<g transform="rotate(38 420 330)">'); c.solid('M404 60H440V230H404Z', c.lin([[0, '#7b4b2a'], [0.5, '#d79a5e'], [1, '#6b3f22']], 0, 0, 1, 0), '#ffd76a'); c.fill('M400 226H444V250H400Z', GOLD); c.fill('M408 250H436L432 350L412 372Z', c.lin([[0, '#ffffff'], [0.5, '#aab6d6'], [1, '#eef3ff']], 0, 0, 1, 0)); c.add('</g>')
    c.spark(392, 366, 44); for (const [x, y, s] of [[440, 400, 14], [474, 360, 10], [456, 446, 9], [500, 420, 13], [420, 430, 7], [520, 480, 8], [488, 500, 11]]) c.fill(`M${x} ${y - s}L${x + s} ${y - s * 0.2}L${x + s * 0.3} ${y + s}L${x - s} ${y + s * 0.4}Z`, stone, `stroke="${GOLD}" stroke-width="1.2"`); c.dust(420, 400, 100, 40)
  },
  // Un sablier où le sable coule vers le haut en se transformant en lumière.
  26(c) {
    c.sky(['#fbe0a8', '#e3a9a0', '#8a72b6', '#3b3f86'], { mist: [['#ffffff', 0.6]], stars: 60 }); c.orb(300, 210, 380, '#fffbe4', 1); c.rays(300, 190, 60, 380, 40, { color: '#fff', opacity: 0.6 }); c.chrono(300, 450, 262, { n: 12, opacity: 0.4, web: false })
    const glass = 'M176 210H424Q430 330 340 420Q318 448 340 476Q430 566 424 690H176Q170 566 260 476Q282 448 260 420Q170 330 176 210Z'
    c.solid(glass, c.lin([[0, '#ffffff', 0.65], [0.5, '#dce8ff', 0.4], [1, '#a9b8ea', 0.55]]), '#ffffff'); c.fill('M184 640Q300 590 416 640Q424 666 424 690H176Q176 666 184 640Z', c.lin([[0, '#ffe08a'], [1, '#c98f28']]))
    c.fill('M200 616Q300 560 292 450Q280 380 190 250H410Q320 380 308 450Q300 560 400 616Q300 590 200 616Z', c.lin([[0, '#ffffff', 1], [0.35, '#fff3bf', 0.95], [1, '#e9b246', 0.95]])); c.dust(300, 300, 90, 90, '#ffffff', 3.4); c.dust(300, 130, 170, 90, '#fff3b0', 4)
    c.line(glass, 3); c.fill('M150 184H450V212H150ZM150 690H450V718H150Z', GOLD); c.fill('M160 212H172V690H160ZM428 212H440V690H428Z', GOLD); c.fill('M196 232Q204 330 262 398L254 404Q186 330 184 232Z', '#fff', 'opacity=".75"'); c.spark(300, 110, 60)
  },
  // Un aimant en or attirant des particules de lumière émeraude.
  27(c) {
    c.sky(['#d8f2dc', '#8fd8b8', '#3a9d8a', '#1f5f6b'], { mist: [['#ffffff', 0.6]], stars: 20 }); c.orb(300, 620, 340, '#ffe9a0', 0.9)
    for (let i = 1; i < 9; i += 1) c.line(`M${200 - i * 4} 470C${200 - i * 34} ${450 - i * 48} ${400 + i * 34} ${450 - i * 48} ${400 + i * 4} 470`, 1.8, '#f2fff7', '#33e09a')
    for (let i = 0; i < 90; i += 1) { const t = c.rnd(); const k = c.rnd(1, 8.6); const u = 1 - t; const xs = [200 - k * 4, 200 - k * 34, 400 + k * 34, 400 + k * 4]; const ys = [470, 450 - k * 48, 450 - k * 48, 470]; const at = (p) => u ** 3 * p[0] + 3 * u * u * t * p[1] + 3 * u * t * t * p[2] + t ** 3 * p[3]; const s = c.rnd(3, 9); const x = at(xs) + c.rnd(-6, 6); const y = at(ys) + c.rnd(-6, 6); if (i % 4 === 0) c.orb(x, y, s * 3, '#4bffb4', 0.9); c.add(`<path d="M${f(x)} ${f(y - s)}L${f(x + s * 0.7)} ${f(y)}L${f(x)} ${f(y + s)}L${f(x - s * 0.7)} ${f(y)}Z" fill="${i % 3 ? '#1fbf7f' : '#d9ffeb'}"/>`) }
    const horse = 'M150 480H250V640Q250 700 300 700T350 640V480H450V640Q450 800 300 800T150 640Z'
    c.solid(horse, c.lin([[0, '#fff3bd'], [0.35, '#efc45a'], [0.7, '#bf8a25'], [1, '#f7dc8c']], 0, 0, 1, 1), '#ffcf5a', 40); c.line(horse, 3, '#fffbe6', null); c.fill('M150 480H250V530H150ZM350 480H450V530H350Z', c.lin([[0, '#eafff4'], [1, '#2fc98b']])); c.fill('M166 540H182V640Q184 740 270 774Q168 750 166 640Z', '#fff', 'opacity=".55"'); c.spark(200, 470, 34); c.spark(400, 470, 34)
  },
  // Un mur de miroirs réfléchissant les énergies denses vers leur source.
  28(c) {
    c.sky(['#4a5f96', '#8aa3cc', '#d6dff0', '#4f649c'], { mist: [['#ffffff', 0.6]], stars: 40 }); c.orb(300, 430, 380, '#ffffff', 0.8)
    const shield = 'M300 130Q410 190 500 190Q512 520 300 760Q88 520 100 190Q190 190 300 130Z'
    c.defs.push(`<clipPath id="shield"><path d="${shield}"/></clipPath>`); c.solid(shield, '#dfe8fa', '#ffffff', 40); c.add('<g clip-path="url(#shield)">')
    for (let row = 0; row < 18; row += 1) for (let k = 0; k < 8; k += 1) { const x = 60 + k * 66 + (row % 2) * 33; const y = 130 + row * 38; const tone = [['#ffffff', '#b8c8ea'], ['#e6eefc', '#8fa4d2'], ['#cfdaf2', '#f8fbff']][Math.floor(c.rnd(0, 3))]; c.add(`<path d="M${x} ${y - 38}L${x + 33} ${y}L${x} ${y + 38}L${x - 33} ${y}Z" fill="${c.lin([[0, tone[0]], [1, tone[1]]], 0, 0, 1, 1)}" stroke="${GOLD}" stroke-width="2"/>`) }
    c.fill('M40 330L560 90V160L40 420Z', '#fff', 'opacity=".45"'); c.add('</g>'); c.line(shield, 8)
    for (const [x, y, tx, ty, rx, ry] of [[-10, 60, 190, 300, -10, 420], [610, 80, 420, 330, 610, 470], [-10, 700, 200, 520, 60, 860], [610, 730, 400, 540, 520, 880]]) { c.line(`M${x} ${y}L${tx} ${ty}`, 7, '#6d4468', '#8a3a5a'); c.line(`M${tx} ${ty}L${rx} ${ry}`, 5, '#fff6d6', '#ffc84a'); c.spark(tx, ty, 34) }
    c.spark(300, 440, 58)
  },
  // Un fil d'or scintillant qui traverse un labyrinthe sombre.
  29(c) {
    c.sky(['#3a4580', '#6672b4', '#a69ccf', '#39437c'], { mist: [['#cfd4ff', 0.6]], stars: 40 }); c.add(`<circle cx="300" cy="430" r="262" fill="${c.rad([[0, '#fff1c0', 0.95], [0.25, '#7079b8', 0.9], [1, '#2c3568', 0.95]])}"/>`)
    const gaps = [90, 262, 58, 215, 300, 90]; const radii = [52, 94, 136, 178, 220, 260]
    radii.forEach((r, i) => { const g = Math.asin(17 / r) * (180 / Math.PI) + 2; const a0 = gaps[i] + g; const [x1, y1] = polar(300, 430, r, a0); const [x2, y2] = polar(300, 430, r, gaps[i] - g); c.add(`<path d="M${f(x1)} ${f(y1)}A${r} ${r} 0 1 1 ${f(x2)} ${f(y2)}" stroke="#161d47" stroke-width="13" fill="none"/><path d="M${f(x1)} ${f(y1)}A${r} ${r} 0 1 1 ${f(x2)} ${f(y2)}" stroke="#8f9ade" stroke-width="3" fill="none"/>`) })
    let d = 'M300 900V690'; const mid = [240, 199, 157, 115, 73]; let angle = 90
    for (let i = 0; i < 5; i += 1) { const r = mid[i]; const next = gaps[4 - i]; const [sx, sy] = polar(300, 430, r, angle); d += `L${f(sx)} ${f(sy)}`; const delta = ((next - angle + 540) % 360) - 180; const [ex, ey] = polar(300, 430, r, next); d += `A${r} ${r} 0 ${Math.abs(delta) > 180 ? 1 : 0} ${delta > 0 ? 1 : 0} ${f(ex)} ${f(ey)}`; angle = next }
    d += 'L300 430'; c.line(d, 6, '#ffe89a', '#ffb92e'); c.spark(300, 430, 66); c.dust(300, 430, 240, 60); c.line('M300 900V690', 7); c.spark(300, 770, 24)
  },
  // Une ancre faite d'une étoile noire stabilisant le corps éthérique.
  30(c) {
    c.sky(['#2f3f86', '#5b63b8', '#a58bd6', '#313c80'], { mist: [['#bcd0ff', 0.7]], stars: 120 }); c.body_(300, 760, 2.05, c.lin([[0, '#e8f6ff', 0.75], [1, '#b9d2ff', 0.35]]), { glow: '#cfe6ff' }); c.orb(300, 400, 300, '#ffe2a0', 0.65)
    c.rays(300, 330, 76, 190, 36, { w: 3, opacity: 0.9 }); c.spark(300, 330, 190, '#141a42', '#ffd46a'); c.add(`<circle cx="300" cy="330" r="62" fill="${c.rad([[0, '#0b0f2e'], [0.8, '#171c4a'], [1, '#3d3f86']])}"/>`); c.ring(300, 330, 66, 5, 1)
    const anchor = 'M288 396H312V690Q404 672 440 580L408 590L458 506L496 596L464 588Q428 730 300 764Q172 730 136 588L104 596L142 506L192 590L160 580Q196 672 288 690Z'
    c.solid(anchor, c.lin([[0, '#2a2f6b'], [1, '#12163c']]), '#ffce5a'); c.line(anchor, 4); c.line('M212 470H388', 9); c.spark(300, 764, 30); c.dust(300, 560, 200, 60, '#fff')
  },
}

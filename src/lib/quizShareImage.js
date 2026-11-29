import { CHANNELS, PROFILES, percentages } from './quizSensibilite.js'

import { CHANNELS as V3_CHANNELS, LABELS, TITLES, formatMean } from './quizPerceptionV3.js'

const W = 1080
const H = 1920
const GOLD = '#E4C77A'
const CREAM = '#FAF6EA'
const MUTED = '#C8C0D8'
const LOGO = '/images/brand/MEDIUMIA_logo_officiel_or_champagne_2026-09-12.png'

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

function drawBackground(ctx) {
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#302557')
  bg.addColorStop(0.55, '#191235')
  bg.addColorStop(1, '#0C091B')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  ctx.fillStyle = 'rgba(250,246,234,.55)'
  for (let i = 0; i < 84; i += 1) {
    const x = 22 + ((i * 7919) % (W - 44))
    const y = 18 + ((i * 104729) % (H - 36))
    const r = 1 + (i % 3)
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
}

// Étoiles purement décoratives : elles ne représentent aucun score.
function drawStar(ctx, x, y, radius, alpha = 1) {
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.fillStyle = GOLD
  ctx.beginPath()
  ctx.moveTo(x, y - radius)
  ctx.lineTo(x + radius * .18, y - radius * .18)
  ctx.lineTo(x + radius * .68, y)
  ctx.lineTo(x + radius * .18, y + radius * .18)
  ctx.lineTo(x, y + radius)
  ctx.lineTo(x - radius * .18, y + radius * .18)
  ctx.lineTo(x - radius * .68, y)
  ctx.lineTo(x - radius * .18, y - radius * .18)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

function drawV3Atmosphere(ctx) {
  const halo = ctx.createRadialGradient(W / 2, 1700, 0, W / 2, 1700, 750)
  halo.addColorStop(0, 'rgba(228,199,122,.24)')
  halo.addColorStop(.52, 'rgba(70,87,152,.17)')
  halo.addColorStop(1, 'rgba(18,15,45,0)')
  ctx.fillStyle = halo
  ctx.fillRect(0, 0, W, H)
  ctx.strokeStyle = 'rgba(228,199,122,.28)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.ellipse(W / 2, 2020, 700, 390, 0, Math.PI, 2 * Math.PI)
  ctx.stroke()
  for (const [x, y, r, a] of [[85, 270, 18, .8], [990, 330, 13, .65], [98, 575, 12, .55], [970, 580, 20, .8], [95, 1400, 14, .6], [985, 1365, 16, .7], [480, 1402, 14, .7], [540, 1394, 25, 1], [600, 1402, 14, .7], [260, 1670, 17, .65], [820, 1630, 22, .7]]) {
    drawStar(ctx, x, y, r, a)
  }
}

function fitText(ctx, text, maxWidth, startSize, minSize = 28, weight = '') {
  let size = startSize
  while (size > minSize) {
    ctx.font = `${weight}${size}px Georgia, serif`
    if (ctx.measureText(text).width <= maxWidth) break
    size -= 2
  }
  return size
}

export async function drawQuizStoryImage(canvas, result) {
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  drawBackground(ctx)
  const isV3 = result?.version === '3.0'
  if (isV3) drawV3Atmosphere(ctx)

  const logo = await loadImage(LOGO)
  if (logo) {
    const h = isV3 ? Math.min(125, 350 * logo.height / logo.width) : 145
    const w = (logo.width / logo.height) * h
    ctx.drawImage(logo, (W - w) / 2, isV3 ? 230 : 120, w, h)
  }

  if (isV3) {
    ctx.textAlign = 'center'
    ctx.fillStyle = GOLD
    ctx.font = '32px Georgia, serif'
    ctx.fillText('MON PAYSAGE PERCEPTIF', W / 2, 410)
    ctx.fillStyle = CREAM
    const title = TITLES[result.kind]
    ctx.font = fitText(ctx, title, W - 150, 68, 32) + 'px Georgia, serif'
    ctx.fillText(title, W / 2, 510)
    ctx.fillStyle = MUTED
    ctx.font = '30px Georgia, serif'
    ctx.fillText('Fréquences déclarées · questionnaire exploratoire', W / 2, 595)
    let y = 735
    for (const c of V3_CHANNELS) {
      const row = result.channels[c]
      ctx.textAlign = 'left'
      ctx.fillStyle = CREAM
      ctx.font = '36px Georgia, serif'
      ctx.fillText(LABELS[c], 140, y)
      ctx.textAlign = 'right'
      ctx.fillText(formatMean(row.mean), 940, y)
      ctx.font = '26px Georgia, serif'
      ctx.fillText(row.count + '/4 réponses valides', 940, y + 42)
      if (row.mean !== null) {
        const barY = y + 65
        const fill = 800 * row.mean / 3
        ctx.fillStyle = 'rgba(255,255,255,.12)'
        ctx.beginPath()
        ctx.roundRect(140, barY, 800, 22, 11)
        ctx.fill()
        if (fill > 0) {
          const gold = ctx.createLinearGradient(140, barY, 940, barY)
          gold.addColorStop(0, '#D7B466')
          gold.addColorStop(.55, '#F5DB95')
          gold.addColorStop(1, '#E4C77A')
          ctx.fillStyle = gold
          ctx.beginPath()
          ctx.roundRect(140, barY, fill, 22, Math.min(11, fill / 2))
          ctx.fill()
        }
      }
      y += 180
    }
    // Signature en zone sûre : l'interface des stories masque souvent le bas.
    ctx.textAlign = 'center'
    ctx.fillStyle = GOLD
    ctx.font = 'italic 31px Georgia, serif'
    ctx.fillText('mediumia.fr', W / 2, 1500)
    return canvas
  }
  const dominant = result?.dominant
  const profile = PROFILES[dominant] || PROFILES.sensation
  const pct = percentages(result?.scores || {})

  ctx.textAlign = 'center'
  ctx.fillStyle = GOLD
  ctx.font = '30px Georgia, serif'
  if ('letterSpacing' in ctx) ctx.letterSpacing = '9px'
  ctx.fillText('MON CANAL DE PERCEPTION', W / 2, 390)
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'

  ctx.fillStyle = CREAM
  const titleSize = fitText(ctx, profile.name, W - 150, 108, 62)
  ctx.font = `${titleSize}px Georgia, serif`
  ctx.fillText(profile.name, W / 2, 555)

  ctx.fillStyle = GOLD
  ctx.font = 'italic 48px Georgia, serif'
  ctx.fillText(`« ${profile.motto} »`, W / 2, 655)

  ctx.fillStyle = MUTED
  const sign = profile.signs?.[0] || 'Votre perception se révèle dans votre manière de ressentir.'
  const signSize = fitText(ctx, sign, W - 180, 34, 25)
  ctx.font = `${signSize}px Georgia, serif`
  ctx.fillText(sign, W / 2, 770)

  let y = 950
  for (const channel of CHANNELS) {
    const isDominant = channel === dominant
    ctx.textAlign = 'left'
    ctx.fillStyle = isDominant ? CREAM : MUTED
    ctx.font = `${isDominant ? 'bold ' : ''}36px Georgia, serif`
    ctx.fillText(PROFILES[channel].name, 165, y)
    ctx.textAlign = 'right'
    ctx.fillText(`${pct[channel]} %`, 895, y)

    const barY = y + 28
    const barW = 730
    ctx.fillStyle = 'rgba(255,255,255,.12)'
    ctx.beginPath()
    ctx.roundRect(165, barY, barW, 22, 11)
    ctx.fill()

    if (pct[channel] > 0) {
      ctx.fillStyle = isDominant ? GOLD : 'rgba(228,199,122,.55)'
      ctx.beginPath()
      ctx.roundRect(165, barY, Math.max(16, barW * pct[channel] / 100), 22, 11)
      ctx.fill()
    }
    y += 135
  }

  ctx.textAlign = 'center'
  ctx.fillStyle = MUTED
  ctx.font = '37px Georgia, serif'
  ctx.fillText('Quiz gratuit · 2 minutes', W / 2, 1550)

  ctx.fillStyle = CREAM
  ctx.font = '58px Georgia, serif'
  ctx.fillText('Et vous, quel est le vôtre ?', W / 2, 1650)

  ctx.fillStyle = '#D8B866'
  ctx.beginPath()
  ctx.roundRect(145, 1710, W - 290, 118, 28)
  ctx.fill()
  ctx.fillStyle = '#16102F'
  ctx.font = 'bold 40px Georgia, serif'
  ctx.fillText('mediumia.fr/quiz-sensibilite', W / 2, 1786)

  return canvas
}

export function canvasToQuizFile(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (
      blob
        ? resolve(new File([blob], 'mon-canal-mediumia.png', { type: 'image/png' }))
        : reject(new Error('image_failed'))
    ), 'image/png')
  })
}

// Image verticale (story, TikTok photo) des places libres : blanc et or.
import { dayName, hours, longDay, placesTitle } from './placesLibres.js'

const W = 1080
const H = 1920
const DEEP = '#1C1534'
const GOLD = '#C9A84C'
const GOLD_TEXT = '#8A6508'
const LOGO = '/images/brand/MEDIUMIA_logo_officiel_transparent_2026-09-12.png'

const loadImage = (src) => new Promise((resolve) => {
  const img = new Image()
  img.onload = () => resolve(img)
  img.onerror = () => resolve(null)
  img.src = src
})

function fit(ctx, text, max, size, min) {
  for (let s = size; ; s -= 2) {
    ctx.font = `${s}px Georgia, serif`
    if (s <= min || ctx.measureText(text).width <= max) return
  }
}

export async function drawPlacesImage(canvas, { days, week = null, today }) {
  const logo = await loadImage(LOGO)
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#FFFFFF')
  bg.addColorStop(1, '#FBF5E3')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)
  ctx.strokeStyle = GOLD
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.roundRect(40, 40, W - 80, H - 80, 44)
  ctx.stroke()

  // Haut et bas laissés libres : les applications y posent leurs boutons.
  ctx.textAlign = 'center'
  if (logo) {
    const h = 190
    const w = (logo.width / logo.height) * h
    ctx.drawImage(logo, (W - w) / 2, 190, w, h)
  }
  ctx.fillStyle = DEEP
  const title = placesTitle(week)
  fit(ctx, title, W - 180, 78, 40)
  ctx.fillText(title, W / 2, 490)
  ctx.fillStyle = GOLD
  ctx.fillRect(W / 2 - 60, 530, 120, 4)

  const row = 142
  let y = 590 + ((6 - days.length) * row) / 2
  for (const { date, times } of days) {
    ctx.fillStyle = '#FFFFFF'
    ctx.strokeStyle = 'rgba(201,168,76,.45)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.roundRect(110, y, W - 220, row - 18, 24)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = DEEP
    fit(ctx, dayName(date), W - 280, 44, 30)
    ctx.fillText(dayName(date), W / 2, y + 52)
    ctx.fillStyle = GOLD_TEXT
    const line = hours(times).join('  ·  ')
    fit(ctx, line, W - 270, 38, 24)
    ctx.fillText(line, W / 2, y + 102)
    y += row
  }

  ctx.fillStyle = DEEP
  ctx.font = '38px Georgia, serif'
  ctx.fillText('Guidance ou libération', W / 2, 1502)
  ctx.fillText('au cabinet ou en visio', W / 2, 1552)
  ctx.fillStyle = GOLD_TEXT
  ctx.font = 'bold 44px Georgia, serif'
  ctx.fillText(days.some((day) => day.more) ? 'D’autres horaires sur mediumia.fr' : 'mediumia.fr', W / 2, 1625)
  ctx.fillStyle = '#5B5470'
  ctx.font = '26px Georgia, serif'
  ctx.fillText(`Places libres au ${longDay(today)}`, W / 2, 1672)
  return canvas
}

export const canvasToFile = (canvas) => new Promise((resolve, reject) => {
  canvas.toBlob((blob) => (blob ? resolve(new File([blob], 'mes-places-mediumia.png', { type: 'image/png' })) : reject(new Error('image_failed'))), 'image/png')
})

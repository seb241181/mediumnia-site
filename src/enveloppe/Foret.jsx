import { useEffect, useRef, useState } from 'react'
import { DECORS } from './palette.js'
import tel720 from './images/foret-tel-720.webp'
import tel960 from './images/foret-tel-960.webp'
import tel1152 from './images/foret-tel-1152.webp'
import ordi1280 from './images/foret-ordi-1280.webp'
import ordi2048 from './images/foret-ordi-2048.webp'
import lueursTel from './images/lueurs-tel.webp'
import lueursOrdi from './images/lueurs-ordi.webp'
import './enveloppe.css'

// Le décor : forêt peinte, fleurs qui respirent, brume, lucioles. Purement visuel.
// Mêmes formats que le préchargement d'enveloppe.html : à changer ensemble.
const LARGE = '(min-aspect-ratio: 1/1) and (min-width: 640px)'
const calm = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

const COUNT = { aucune: 0, douces: 42, intenses: 84 }
const COLORS = [[255, 214, 130], [255, 236, 190], [150, 205, 255], [240, 170, 235]]

function sprite([r, g, b]) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const context = canvas.getContext('2d')
  const light = context.createRadialGradient(32, 32, 0, 32, 32, 32)
  light.addColorStop(0, 'rgba(255,255,250,1)')
  light.addColorStop(0.12, `rgba(${r},${g},${b},.95)`)
  light.addColorStop(0.4, `rgba(${r},${g},${b},.22)`)
  light.addColorStop(1, `rgba(${r},${g},${b},0)`)
  context.fillStyle = light
  context.fillRect(0, 0, 64, 64)
  return canvas
}

// Des canevas plutôt que des dizaines d'éléments : bien plus léger. Celui du fond porte
// les lucioles de la forêt. Celui de devant (« avant ») passe devant l'enveloppe : quelques
// lucioles proches, et à l'ouverture les étincelles qui jaillissent du sceau puis montent
// avec la carte.
export function Lucioles({ level = 'douces', stage = 'sealed', avant = false }) {
  const ref = useRef(null)
  const stageRef = useRef(stage)
  const openedAt = useRef(0)
  useEffect(() => {
    if (stage === 'opening' && stageRef.current !== 'opening') openedAt.current = performance.now()
    stageRef.current = stage
  }, [stage])

  useEffect(() => {
    const canvas = ref.current
    const context = canvas?.getContext('2d')
    if (!context) return undefined
    const still = calm()
    const sprites = COLORS.map(sprite)
    const all = COUNT[level] ?? COUNT.douces
    const count = avant ? Math.round(all / 7) : all
    const random = (min, max) => min + Math.random() * (max - min)
    const flies = Array.from({ length: count }, (_, i) => ({
      x: Math.random(), y: random(0.12, 1), z: avant ? random(1, 1.5) : random(0.35, 1), phase: random(0, 6.3), speed: random(0.4, 1.1),
      sprite: sprites[i % 7 === 0 ? 2 : i % 9 === 0 ? 3 : i % 2],
    }))
    let sparks = []
    let width = 0; let height = 0; let frame = 0; let last = 0; let burst = 0

    function resize() {
      const box = canvas.getBoundingClientRect()
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5)
      width = canvas.offsetWidth || box.width; height = canvas.offsetHeight || box.height
      canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio)
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
      if (still) draw(0, 0)
    }
    function seal() {
      const target = canvas.closest('[data-env-scene]')?.querySelector('.env-sceau')
      if (!target) return { x: width / 2, y: height / 2, size: 80 }
      const a = target.getBoundingClientRect(); const b = canvas.getBoundingClientRect()
      return { x: a.left - b.left + a.width / 2, y: a.top - b.top + a.height / 2, size: a.width }
    }
    function throwSparks(number, power, rising) {
      const { x, y, size } = seal()
      for (let i = 0; i < number; i += 1) {
        const angle = rising ? random(-2.2, -0.95) : random(0, 6.283)
        const force = random(0.25, 1) * power * size
        sparks.push({
          x: x + (rising ? random(-1.4, 1.4) * size : 0), y: y - (rising ? random(0, 0.8) * size : 0),
          vx: Math.cos(angle) * force, vy: Math.sin(angle) * force, life: 0, span: random(0.7, rising ? 2 : 1.7),
          size: random(5, 17), fall: rising ? -0.25 * size : 1.5 * size, sprite: sprites[i % 2],
        })
      }
    }
    function draw(time, step) {
      context.clearRect(0, 0, width, height)
      context.globalCompositeOperation = 'lighter'
      for (const fly of flies) {
        fly.y -= step * 0.012 * fly.speed * fly.z
        if (fly.y < -0.04) { fly.y = 1.04; fly.x = Math.random() }
        const sway = Math.sin(time * 0.35 * fly.speed + fly.phase) * 0.022 * fly.z
        const blink = 0.5 + 0.5 * Math.sin(time * (0.8 + fly.speed) + fly.phase * 3)
        const size = 7 + 15 * fly.z * fly.z
        context.globalAlpha = avant ? 0.12 + 0.5 * blink : (0.16 + 0.76 * blink) * fly.z
        context.drawImage(fly.sprite, (fly.x + sway) * width - size / 2, fly.y * height - size / 2, size, size)
      }
      sparks = sparks.filter((spark) => (spark.life += step) < spark.span)
      for (const spark of sparks) {
        const left = 1 - spark.life / spark.span
        spark.vx *= 1 - 1.7 * step; spark.vy = spark.vy * (1 - 1.7 * step) + spark.fall * step
        spark.x += spark.vx * step; spark.y += spark.vy * step
        context.globalAlpha = left * left
        const size = spark.size * (0.5 + left)
        context.drawImage(spark.sprite, spark.x - size / 2, spark.y - size / 2, size, size)
      }
      context.globalAlpha = 1
    }
    function loop(now) {
      const step = Math.min((now - last) / 1000 || 0, 0.05); last = now
      if (avant && stageRef.current === 'opening') {
        const since = now - openedAt.current
        if (burst === 0 && since > 760) { burst = 1; throwSparks(level === 'aucune' ? 40 : 110, 4.2, false) }
        if (burst > 0 && since > 1500 && since < 3900 && Math.random() < 0.6) throwSparks(2, 1.6, true)
      } else burst = 0
      draw(now / 1000, step)
      frame = requestAnimationFrame(loop)
    }
    function wake() {
      cancelAnimationFrame(frame)
      if (!document.hidden && !still) { last = performance.now(); frame = requestAnimationFrame(loop) }
    }
    const watch = window.ResizeObserver ? new ResizeObserver(resize) : null
    watch?.observe(canvas)
    resize(); wake()
    document.addEventListener('visibilitychange', wake)
    return () => { cancelAnimationFrame(frame); watch?.disconnect(); document.removeEventListener('visibilitychange', wake) }
  }, [level, avant])

  return <canvas ref={ref} className={avant ? 'env-lucioles env-lucioles-avant' : 'env-lucioles'} aria-hidden="true" />
}

export default function Foret({ palette = 'nuit', level = 'douces', stage = 'sealed', cadre = false }) {
  const [ready, setReady] = useState(false)
  const image = useRef(null)
  // Image déjà en mémoire : l'événement « load » est passé avant que React n'écoute.
  useEffect(() => { if (image.current?.complete) setReady(true) }, [])
  const tint = DECORS[palette]
  return (
    <div className={`env-decor env-decor-${stage}${ready ? ' env-decor-pret' : ''}${cadre ? ' env-decor-cadre' : ''}`} aria-hidden="true">
      <div className="env-plan">
        <picture>
          {!cadre && <source media={LARGE} srcSet={`${ordi1280} 1280w, ${ordi2048} 2048w`} sizes="100vw" />}
          <img ref={image} className="env-foret" src={tel720} srcSet={cadre ? undefined : `${tel720} 720w, ${tel960} 960w, ${tel1152} 1152w`} sizes={cadre ? undefined : '80vw'} alt="" decoding="async" loading={cadre ? 'lazy' : 'eager'} fetchPriority={cadre ? 'auto' : 'high'} onLoad={() => setReady(true)} />
        </picture>
        {tint && <span className="env-teinte" style={{ background: tint }} />}
        <picture>
          {!cadre && <source media={LARGE} srcSet={lueursOrdi} />}
          <img className="env-lueurs" src={lueursTel} alt="" decoding="async" loading={cadre ? 'lazy' : 'eager'} />
        </picture>
      </div>
      <span className="env-brume env-brume-1" /><span className="env-brume env-brume-2" />
      <Lucioles level={level} />
      <span className="env-voile" />
    </div>
  )
}

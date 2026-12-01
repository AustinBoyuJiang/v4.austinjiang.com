import { useEffect, useRef } from 'react'
import { buildPalette, drawCells, rampChar, readAccent, starAt } from './asciiShared'
import './AsciiRobot.css'

// An original little robot peeking up from the bottom of the panel, drawn in
// characters and shaded like a lit 3D object, under twinkling character stars.
// Its helmet has a dark visor screen with two glowing eyes and a small smile, ear
// discs, and an antenna whose tip pulses. It blinks, glances around on its own, and
// turns to look at the cursor. clearOf names an element (the profile links) its
// antenna should stay below.

// Light from the upper left, a little in front
const LIGHT = (() => {
  const v = [-0.45, 0.6, 0.66]
  const n = Math.hypot(...v)
  return v.map((c) => c / n)
})()

// The head is 1 unit across in each direction; the parts, in the head's own space
const HELMET = { c: [0, 0, 0], r: [1, 0.92, 0.95] }
const EARS = [{ c: [-0.97, -0.04, 0], r: [0.24, 0.27, 0.27] }, { c: [0.97, -0.04, 0], r: [0.24, 0.27, 0.27] }]
const STICK = { from: [0, 0.88, 0], to: [0, 1.3, 0], width: 0.028 }
const BULB = { c: [0, 1.38, 0], r: [0.085, 0.085, 0.085] }

// Head-to-view rotation for a turn (yaw) and a look up (lift), and its inverse
const rotation = (yaw, lift) => {
  const cy = Math.cos(yaw)
  const sy = Math.sin(yaw)
  const cl = Math.cos(lift)
  const sl = Math.sin(lift)
  // view = Ry(yaw) · Rx(-lift) · head
  const m = [
    [cy, -sy * sl, sy * cl],
    [0, cl, sl],
    [-sy, -cy * sl, cy * cl],
  ]
  const apply = (v) => [
    m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
    m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
    m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
  ]
  // A rotation's inverse is its transpose
  const invert = (v) => [
    m[0][0] * v[0] + m[1][0] * v[1] + m[2][0] * v[2],
    m[0][1] * v[0] + m[1][1] * v[1] + m[2][1] * v[2],
    m[0][2] * v[0] + m[1][2] * v[1] + m[2][2] * v[2],
  ]
  return { apply, invert }
}

// Where a viewer's ray through (x, y) first meets an ellipsoid: its depth z (towards
// the viewer) and the surface normal in head space, or null
const hitEllipsoid = (x, y, rot, shape) => {
  const o = rot.invert([x, y, 0])
  const d = rot.invert([0, 0, 1])
  let A = 0
  let B = 0
  let C = -1
  for (let i = 0; i < 3; i++) {
    const oi = o[i] - shape.c[i]
    const r2 = shape.r[i] * shape.r[i]
    A += (d[i] * d[i]) / r2
    B += (2 * oi * d[i]) / r2
    C += (oi * oi) / r2
  }
  const disc = B * B - 4 * A * C
  if (disc < 0) return null
  const t = (-B + Math.sqrt(disc)) / (2 * A)
  const p = [0, 1, 2].map((i) => o[i] + t * d[i] - shape.c[i])
  const n = p.map((v, i) => v / (shape.r[i] * shape.r[i]))
  const len = Math.hypot(...n)
  return { z: t, n: n.map((v) => v / len) }
}

const AsciiRobot = ({ fontSize = 8, lineHeight = 1.1, fps = 30, clearOf, className = '' }) => {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const font = `${fontSize}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`

    let width = 0
    let height = 0
    let cols = 0
    let rows = 0
    let cellW = 0
    let cellH = 0
    let palette = buildPalette('#87ceeb')
    let frame = 0
    let lastDraw = -Infinity
    let visible = true
    // Where the head is turned now, and the cursor (null when it's elsewhere)
    const look = { yaw: 0, lift: 0 }
    let cursor = null
    let clearBottom = 0
    let lastMeasure = -Infinity

    const measure = () => {
      const el = clearOf ? document.querySelector(clearOf) : null
      clearBottom = el ? el.getBoundingClientRect().bottom - canvas.getBoundingClientRect().top : 0
    }

    const readColor = () => {
      const value = readAccent()
      if (value) palette = buildPalette(value)
    }

    // Head size and where its centre sits: low in the panel, cut off below the eyes'
    // line a little, with the antenna tip below clearOf
    const layout = () => {
      const R = Math.max(40, Math.min(width * 0.34, (height - clearBottom - 12) / 1.85))
      return { R, cx: width / 2, cy: height - R * 0.35 }
    }

    const draw = (seconds) => {
      if (!cols || !rows) return
      const { R, cx } = layout()
      const cy = layout().cy + Math.sin(seconds * 1.1) * R * 0.02
      const rot = rotation(look.yaw, look.lift)

      // Blink every few seconds; eyes glance a little ahead of the head
      const blinkPhase = seconds % 4.3
      const open = blinkPhase < 0.16 ? Math.max(0.08, Math.abs(1 - blinkPhase / 0.08)) : 1
      const eyeX = look.yaw * 0.12
      const eyeY = look.lift * 0.1
      const pulse = 0.5 + 0.5 * Math.sin(seconds * 2.2)

      // The antenna in view space
      const stickA = rot.apply(STICK.from)
      const stickB = rot.apply(STICK.to)
      const bulb = rot.apply(BULB.c)

      ctx.clearRect(0, 0, width, height)
      ctx.font = font
      ctx.textBaseline = 'top'
      drawCells(ctx, { cols, rows, cellH, palette }, (c, r) => {
        const x = ((c + 0.5) * cellW - cx) / R
        const y = (cy - (r + 0.5) * cellH) / R
        if (Math.abs(x) > 1.35 || y > 1.65 || y < -1.2) return starAt(c, r, seconds)

        // The nearest part along this ray
        let hit = null
        let part = null
        const consider = (h, name) => {
          if (h && (!hit || h.z > hit.z)) { hit = h; part = name }
        }
        consider(hitEllipsoid(x, y, rot, HELMET), 'helmet')
        consider(hitEllipsoid(x, y, rot, EARS[0]), 'ear')
        consider(hitEllipsoid(x, y, rot, EARS[1]), 'ear')
        consider(hitEllipsoid(x, y, rot, BULB), 'bulb')
        // The antenna stick: close enough to its line on screen
        const sx = stickB[0] - stickA[0]
        const sy = stickB[1] - stickA[1]
        const along = Math.max(0, Math.min(1, ((x - stickA[0]) * sx + (y - stickA[1]) * sy) / (sx * sx + sy * sy || 1)))
        const off = Math.hypot(x - (stickA[0] + sx * along), y - (stickA[1] + sy * along))
        if (off < STICK.width) {
          const z = stickA[2] + (stickB[2] - stickA[2]) * along + STICK.width
          if (!hit || z > hit.z) { hit = { z, n: rot.invert([0.5, 0.2, 0.84]) }; part = 'stick' }
        }

        if (!hit) {
          // A soft glow around the antenna bulb
          const glow = Math.hypot(x - bulb[0], y - bulb[1]) / BULB.r[0]
          if (glow < 2.6) return [glow < 1.8 ? ':' : '.', 3]
          return starAt(c, r, seconds)
        }

        const n = rot.apply(hit.n) // normal in view space, for lighting
        const diffuse = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2])
        const shine = Math.max(0, 2 * diffuse * n[2] - LIGHT[2]) ** 30
        const rim = (1 - Math.max(0, n[2])) ** 3 * 0.35
        const [hx, hy, hz] = hit.n // normal in head space, for the face

        if (part === 'bulb') return [rampChar(0.75 + 0.25 * pulse), 4]
        if (part === 'stick') return [rampChar(0.25 + 0.4 * diffuse), 2]
        if (part === 'ear') return [rampChar(0.08 + 0.5 * diffuse + shine * 0.8 + rim), diffuse > 0.5 ? 3 : 1]

        // The visor: a rounded screen across the front
        const visor = hz > 0.2 ? (hx / 0.7) ** 4 + ((hy + 0.02) / 0.34) ** 4 : 2
        if (visor < 1) {
          if (visor > 0.8) return [rampChar(0.55 + 0.3 * diffuse), 3] // its bright rim
          const ex = Math.abs(hx - eyeX) - 0.24
          const ey = hy - 0.05 - eyeY
          if ((ex / 0.075) ** 2 + (ey / (0.11 * open)) ** 2 < 1) return ['@', 4]
          const smile = hy - (-0.17 + 1.5 * (hx - eyeX) ** 2) - eyeY
          if (Math.abs(hx - eyeX) < 0.13 && Math.abs(smile) < 0.022) return ['=', 3]
          // Dark glass, with a gloss
          const glass = 0.03 + 0.08 * diffuse + shine * 1.3
          return glass > 0.05 ? [rampChar(glass), shine > 0.2 ? 4 : 0] : null
        }

        // The rest of the helmet, with a seam running round near the top
        let b = 0.1 + 0.62 * diffuse + shine + rim
        if (Math.abs(hy - 0.62) < 0.018) b *= 0.4
        const tone = shine > 0.3 ? 4 : diffuse > 0.65 ? 3 : diffuse > 0.3 ? 2 : 1
        return [rampChar(b), tone]
      })
    }

    // Page time, so it carries on from where it was after a re-mount
    const seconds = () => (reduceMotion ? 1 : performance.now() / 1000)

    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      width = rect.width
      height = rect.height
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.max(1, Math.round(width * dpr))
      canvas.height = Math.max(1, Math.round(height * dpr))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.font = font
      cellW = ctx.measureText('M').width
      cellH = fontSize * lineHeight
      cols = Math.max(1, Math.ceil(width / cellW))
      rows = Math.max(1, Math.ceil(height / cellH))
      readColor()
      measure()
      draw(seconds())
    }

    const tick = (now) => {
      frame = requestAnimationFrame(tick)
      if (!visible || document.hidden || now - lastDraw < 1000 / fps - 1) return
      lastDraw = now
      // The profile can still be settling (data, fonts), so check its place now and then
      if (now - lastMeasure > 500) {
        measure()
        lastMeasure = now
      }
      const t = now / 1000
      let yaw = 0.45 * Math.sin(t * 0.35)
      let lift = 0.12 + 0.1 * Math.sin(t * 0.23)
      if (cursor) {
        // Turn towards the cursor
        const { R, cx, cy } = layout()
        yaw = Math.max(-1, Math.min(1, (cursor.x - cx) / (width * 0.5))) * 0.6
        lift = Math.max(-0.3, Math.min(1, (cy - R * 0.2 - cursor.y) / (height * 0.55))) * 0.45
      }
      look.yaw += (yaw - look.yaw) * 0.08
      look.lift += (lift - look.lift) * 0.08
      draw(t)
    }

    const onPointerMove = (event) => {
      const rect = canvas.getBoundingClientRect()
      const x = event.clientX - rect.left
      const y = event.clientY - rect.top
      cursor = x >= 0 && y >= 0 && x <= rect.width && y <= rect.height ? { x, y } : null
    }

    const resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(canvas)
    const intersectionObserver = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting })
    intersectionObserver.observe(canvas)
    // The theme can change the accent colour
    const themeObserver = new MutationObserver(() => {
      readColor()
      draw(seconds())
    })
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class'] })

    if (!reduceMotion) {
      window.addEventListener('pointermove', onPointerMove, { passive: true })
      frame = requestAnimationFrame(tick)
    }

    return () => {
      cancelAnimationFrame(frame)
      resizeObserver.disconnect()
      intersectionObserver.disconnect()
      themeObserver.disconnect()
      window.removeEventListener('pointermove', onPointerMove)
    }
  }, [fontSize, lineHeight, fps, clearOf])

  return (
    <div className={`ascii-robot ${className}`} aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  )
}

export default AsciiRobot

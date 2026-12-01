import { useEffect, useRef } from 'react'
import { LAND_WIDTH, LAND_HEIGHT, LAND_BITS } from '../assets/earth-land'
import { TAU, TONES, buildPalette, drawCells, rampChar, readAccent, smoothstep, starAt } from './asciiShared'
import { GOOSE_COLORS, GOOSE_STRIDE, gooseCell, goosePose } from './asciiGoose'
import './AsciiGlobe.css'

// A slowly turning Earth drawn in characters, rising from the bottom of the panel
// like a horizon, under a sky of twinkling character stars. Each character cell
// is shaded like a lit 3D surface: the brighter the spot, the denser the character.
// Moving the cursor over the panel tips the globe a little. Its size and place depend
// only on the panel's size, not on the text over it.
//
// With geese > 0, that many geese walk in single file along the top of the globe,
// and the globe turns the other way under their feet at their walking speed, so
// they stay in place like walkers on a treadmill.

// The north pole leans away from the viewer, so the visible cap shows mid-latitudes
const POLE_LEAN = (40 * Math.PI) / 180
const TURN_SECONDS = 140
// Walking cycles (both legs) per second
const WALK_RATE = 0.8
// Sunlight from the upper right, slightly in front
const LIGHT = (() => {
  const v = [0.55, 0.45, 0.7]
  const n = Math.hypot(...v)
  return v.map((c) => c / n)
})()

// The land mask, softened once so coastlines blend over a cell or two
const LAND = (() => {
  const bin = atob(LAND_BITS)
  const raw = new Float32Array(LAND_WIDTH * LAND_HEIGHT)
  for (let k = 0; k < raw.length; k++) raw[k] = (bin.charCodeAt(k >> 3) & (0x80 >> (k & 7))) ? 1 : 0
  const soft = new Float32Array(raw.length)
  for (let y = 0; y < LAND_HEIGHT; y++) {
    for (let x = 0; x < LAND_WIDTH; x++) {
      let sum = 0
      for (let dy = -1; dy <= 1; dy++) {
        const yy = Math.min(LAND_HEIGHT - 1, Math.max(0, y + dy))
        for (let dx = -1; dx <= 1; dx++) sum += raw[yy * LAND_WIDTH + ((x + dx + LAND_WIDTH) % LAND_WIDTH)]
      }
      soft[y * LAND_WIDTH + x] = sum / 9
    }
  }
  return soft
})()

// How much land is at a longitude and latitude (radians), 0..1
const landAt = (lon, lat) => {
  let u = ((lon / TAU + 0.5) % 1 + 1) % 1 * LAND_WIDTH - 0.5
  const v = Math.min(LAND_HEIGHT - 1, Math.max(0, (0.5 - lat / Math.PI) * LAND_HEIGHT - 0.5))
  if (u < 0) u += LAND_WIDTH
  const x0 = Math.floor(u)
  const y0 = Math.floor(v)
  const fx = u - x0
  const fy = v - y0
  const x1 = (x0 + 1) % LAND_WIDTH
  const y1 = Math.min(LAND_HEIGHT - 1, y0 + 1)
  const top = LAND[y0 * LAND_WIDTH + x0] * (1 - fx) + LAND[y0 * LAND_WIDTH + x1] * fx
  const bottom = LAND[y1 * LAND_WIDTH + x0] * (1 - fx) + LAND[y1 * LAND_WIDTH + x1] * fx
  return top * (1 - fy) + bottom * fy
}

const AsciiGlobe = ({ fontSize = 6.5, lineHeight = 1.1, fps = 30, geese = 0, className = '' }) => {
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
    let palette = [...buildPalette('#87ceeb'), ...GOOSE_COLORS]
    let frame = 0
    let lastDraw = -Infinity
    let visible = true
    // Cursor nudge: where it wants to be and where it is now, each -0.5..0.5
    const nudge = { x: 0, y: 0, toX: 0, toY: 0 }
    // The blue tones, then the geese's own colours after them
    const readColor = () => {
      palette = [...buildPalette(readAccent() || '#87ceeb'), ...GOOSE_COLORS]
    }

    const draw = (seconds) => {
      if (!cols || !rows) return
      // The globe: wide enough to read as a horizon. With geese on it, only the bottom
      // 12% of the panel shows it; without, a deeper cap.
      const R = Math.min(width * 0.78, height * 0.62)
      const S = geese ? Math.max(30, Math.min(width * 0.13, height * 0.082)) : 0 // a goose's length, px
      const cx = width / 2
      const cy = geese ? height * 0.88 + R : height + R * 0.4
      const halo = 16 // px of glow beyond the edge

      // With geese, turn at their walking pace (the top edge moves at R·sin(lean) per radian)
      const spin = geese
        ? (S * GOOSE_STRIDE * WALK_RATE * seconds) / (R * Math.sin(POLE_LEAN))
        : (TAU * seconds) / TURN_SECONDS + nudge.x * 0.9
      const lean = POLE_LEAN + nudge.y * 0.25

      // Each goose: where its feet touch the globe's edge, its tilt there, its pose
      const flock = Array.from({ length: geese }, (_, i) => {
        const fx = cx + (i - (geese - 1) / 2) * 1.5 * S + 0.3 * S
        const tilt = Math.asin(Math.max(-1, Math.min(1, (fx - cx) / R)))
        return {
          fx,
          fy: cy - R * Math.cos(tilt),
          cos: Math.cos(tilt),
          sin: Math.sin(tilt),
          pose: goosePose(TAU * WALK_RATE * seconds + i * 1.9),
        }
      })
      // Pole axis P, and A, B spanning the equator, all in view space (x right, y up, z out)
      const ps = Math.sin(lean)
      const pc = Math.cos(lean)

      ctx.clearRect(0, 0, width, height)
      ctx.font = font
      ctx.textBaseline = 'top'
      drawCells(ctx, { cols, rows, cellH, palette }, (c, r) => {
        const px = (c + 0.5) * cellW
        const py = (r + 0.5) * cellH
        // Geese stand in front of everything
        for (const g of flock) {
          const X = px - g.fx
          const Y = g.fy - py
          if (Math.abs(X) > S * 1.6 || Y < -S * 0.2 || Y > S * 1.7) continue
          const hit = gooseCell((X * g.cos - Y * g.sin) / S, (X * g.sin + Y * g.cos) / S, g.pose)
          if (hit) return [hit[0], TONES + hit[1]]
        }
        const dx = (px - cx) / R
        const dy = (cy - py) / R
        const d2 = dx * dx + dy * dy
        if (d2 < 1) {
          // On the globe: its surface normal here, then where that is on Earth
          const nz = Math.sqrt(1 - d2)
          const lat = Math.asin(Math.max(-1, Math.min(1, dy * pc - nz * ps)))
          const lon = Math.atan2(dx, dy * ps + nz * pc) + spin
          const land = smoothstep(0.3, 0.7, landAt(lon, lat))
          const diffuse = Math.max(0, dx * LIGHT[0] + dy * LIGHT[1] + nz * LIGHT[2])
          // Sun glint on the water
          const glint = Math.max(0, 2 * diffuse * nz - LIGHT[2]) ** 28 * 0.6
          const sea = 0.04 + 0.22 * diffuse + glint
          const ground = 0.12 + 0.6 * diffuse
          // Thin air at the edge glows
          const rim = (1 - nz) ** 3 * 0.45
          const b = sea + (ground - sea) * land + rim
          if (b <= 0.04) return null
          const tone = land > 0.5
            ? (diffuse > 0.7 ? 4 : diffuse > 0.35 ? 3 : 2)
            : (glint > 0.1 || rim > 0.2 ? 3 : diffuse > 0.45 ? 1 : 0)
          return [rampChar(b), tone]
        }
        const edge = (Math.sqrt(d2) - 1) * R
        if (edge < halo) {
          // Atmosphere just beyond the edge
          const b = 0.32 * Math.exp(-edge / 6)
          return b > 0.04 ? [rampChar(b), 2] : null
        }
        return starAt(c, r, seconds)
      })
    }

    // Page time, so the globe keeps turning from where it was after a re-mount
    const seconds = () => (reduceMotion ? 30 : performance.now() / 1000)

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
      draw(seconds())
    }

    const tick = (now) => {
      frame = requestAnimationFrame(tick)
      if (!visible || document.hidden || now - lastDraw < 1000 / fps - 1) return
      lastDraw = now
      nudge.x += (nudge.toX - nudge.x) * 0.05
      nudge.y += (nudge.toY - nudge.y) * 0.05
      draw(seconds())
    }

    const onPointerMove = (event) => {
      const rect = canvas.getBoundingClientRect()
      const x = (event.clientX - rect.left) / rect.width
      const y = (event.clientY - rect.top) / rect.height
      const inside = x >= 0 && x <= 1 && y >= 0 && y <= 1
      nudge.toX = inside ? x - 0.5 : 0
      nudge.toY = inside ? y - 0.5 : 0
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
  }, [fontSize, lineHeight, fps, geese])

  return (
    <div className={`ascii-globe ${className}`} aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  )
}

export default AsciiGlobe

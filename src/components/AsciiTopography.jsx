import { useEffect, useRef } from 'react'
import './AsciiTopography.css'

// A slowly shifting topographic map drawn in characters. The terrain is layered
// noise; its contour lines are drawn with | - / \ following their direction, every
// fourth line brighter, with a light stipple on high ground. The cursor raises a
// soft hill that the contours bend around.

// Ten contour levels across the terrain's height
const LEVELS = 10
// How many CSS pixels one unit of noise spans (the size of hills and valleys)
const FEATURE_PX = 270
// Colours from faint to bright: a muted blue, through the theme accent, to near white
const DEEP_BLUE = [30, 58, 138]
const ROYAL_BLUE = [37, 99, 235]
const WHITE = [255, 255, 255]

// ---- Noise: classic 3D gradient (Perlin) noise with a fixed shuffle ----
const PERM = (() => {
  const base = Array.from({ length: 256 }, (_, i) => i)
  let seed = 1337
  for (let i = 255; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0
    const j = seed % (i + 1)
    ;[base[i], base[j]] = [base[j], base[i]]
  }
  const p = new Uint8Array(512)
  for (let i = 0; i < 512; i++) p[i] = base[i & 255]
  return p
})()
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10)
const lerp = (a, b, t) => a + (b - a) * t
const grad = (h, x, y, z) => {
  const u = h < 8 ? x : y
  const v = h < 4 ? y : h === 12 || h === 14 ? x : z
  return ((h & 1) ? -u : u) + ((h & 2) ? -v : v)
}
const noise = (x, y, z) => {
  const fx = Math.floor(x)
  const fy = Math.floor(y)
  const fz = Math.floor(z)
  const X = fx & 255
  const Y = fy & 255
  const Z = fz & 255
  x -= fx; y -= fy; z -= fz
  const u = fade(x)
  const v = fade(y)
  const w = fade(z)
  const A = PERM[X] + Y
  const AA = PERM[A] + Z
  const AB = PERM[A + 1] + Z
  const B = PERM[X + 1] + Y
  const BA = PERM[B] + Z
  const BB = PERM[B + 1] + Z
  return lerp(
    lerp(lerp(grad(PERM[AA] & 15, x, y, z), grad(PERM[BA] & 15, x - 1, y, z), u),
      lerp(grad(PERM[AB] & 15, x, y - 1, z), grad(PERM[BB] & 15, x - 1, y - 1, z), u), v),
    lerp(lerp(grad(PERM[AA + 1] & 15, x, y, z - 1), grad(PERM[BA + 1] & 15, x - 1, y, z - 1), u),
      lerp(grad(PERM[AB + 1] & 15, x, y - 1, z - 1), grad(PERM[BB + 1] & 15, x - 1, y - 1, z - 1), u), v),
    w,
  )
}

// Terrain height in 0..1 at (x, y) in noise units, at time t: noise warped by
// noise, so ridges curl instead of looking like plain blobs
const terrain = (x, y, t) => {
  const wx = x + 0.55 * noise(x * 0.7 + 5.2, y * 0.7 + 1.3, t * 0.6)
  const wy = y + 0.55 * noise(x * 0.7 + 9.1, y * 0.7 + 4.7, t * 0.6)
  const n = 0.62 * noise(wx, wy, t) + 0.27 * noise(wx * 2.1, wy * 2.1, t * 1.4 + 3.1) + 0.11 * noise(wx * 4.3, wy * 4.3, t * 2 + 7.7)
  return Math.min(1, Math.max(0, 0.5 + 0.62 * n))
}

// A stable pseudo-random number in 0..1 for a cell, so stipple doesn't flicker
const hash = (c, r) => {
  let h = (Math.imul(c, 374761393) + Math.imul(r, 668265263)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

const parseHex = (value) => {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(value.trim())
  return m ? [m[1], m[2], m[3]].map((h) => parseInt(h, 16)) : null
}
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t))
const buildPalette = (accent) => {
  const p = parseHex(accent) || [135, 206, 235]
  return [mix(DEEP_BLUE, p, 0.5), mix(ROYAL_BLUE, p, 0.6), mix(ROYAL_BLUE, p, 0.85), p, mix(p, WHITE, 0.6)]
    .map(([r, g, b]) => `rgb(${r},${g},${b})`)
}

// The character for a contour line, from the terrain's slope (gx, gy in screen pixels)
const contourGlyph = (gx, gy) => {
  const deg = (Math.atan2(gy, gx) * 180) / Math.PI
  const a = ((deg % 180) + 180) % 180 // slope direction, 0..180, screen y down
  if (a < 22.5 || a >= 157.5) return '|'
  if (a < 67.5) return '/'
  if (a < 112.5) return '-'
  return '\\'
}

const AsciiTopography = ({ fontSize = 11, lineHeight = 1.15, fps = 30, className = '' }) => {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const font = `${fontSize}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`
    const tones = 5

    let width = 0
    let height = 0
    let cols = 0
    let rows = 0
    let cellW = 0
    let cellH = 0
    let field = new Float32Array(0)
    let palette = buildPalette('#87ceeb')
    let frame = 0
    let lastDraw = -Infinity
    let visible = true
    // The cursor's hill: where it is, where it's heading, and how raised it is
    const hill = { x: 0, y: 0, toX: 0, toY: 0, strength: 0, target: 0 }

    const readColor = () => {
      const value = getComputedStyle(document.documentElement).getPropertyValue('--primary-color').trim()
      if (value) palette = buildPalette(value)
    }

    const draw = (seconds) => {
      if (!cols || !rows) return
      const t = seconds * 0.035
      const drift = seconds * 0.012
      const hillR2 = 2 * 95 * 95

      // Terrain height at every cell
      for (let r = 0; r < rows; r++) {
        const py = (r + 0.5) * cellH
        for (let c = 0; c < cols; c++) {
          const px = (c + 0.5) * cellW
          let v = terrain(px / FEATURE_PX + drift, py / FEATURE_PX, t)
          if (hill.strength > 0.01) {
            const dx = px - hill.x
            const dy = py - hill.y
            v += 0.3 * hill.strength * Math.exp(-(dx * dx + dy * dy) / hillR2)
          }
          field[r * cols + c] = v
        }
      }

      ctx.clearRect(0, 0, width, height)
      ctx.font = font
      ctx.textBaseline = 'top'
      const lines = Array.from({ length: tones }, () => new Array(cols))
      const used = new Array(tones)

      for (let r = 0; r < rows; r++) {
        used.fill(false)
        for (let c = 0; c < cols; c++) {
          for (let l = 0; l < tones; l++) lines[l][c] = ' '
          const k = r * cols + c
          const v = field[k]
          // Slope, in levels per screen pixel
          const gx = (field[r * cols + Math.min(cols - 1, c + 1)] - field[r * cols + Math.max(0, c - 1)]) / (2 * cellW)
          const gy = (field[Math.min(rows - 1, r + 1) * cols + c] - field[Math.max(0, r - 1) * cols + c]) / (2 * cellH)
          const slope = Math.hypot(gx, gy) * LEVELS
          // How far, in pixels along the slope, to the nearest contour line
          const level = v * LEVELS
          const nearest = Math.round(level)
          const distance = slope > 1e-6 ? Math.abs(level - nearest) / slope : Infinity
          const reach = (Math.abs(gx) * cellW + Math.abs(gy) * cellH) / (2 * Math.hypot(gx, gy) || 1)

          let ch = ' '
          let tone = 0
          if (distance <= reach && nearest > 0 && nearest < LEVELS) {
            ch = contourGlyph(gx, gy)
            const index = nearest % 4 === 0
            tone = Math.min(tones - 1, Math.floor(v * 3.2) + (index ? 1 : 0))
          } else if (v > 0.58 && hash(c, r) < (v - 0.58) * 0.9) {
            // Stipple on the high ground
            ch = v > 0.78 ? ':' : '.'
            tone = v > 0.78 ? 1 : 0
          }
          if (ch !== ' ') {
            lines[tone][c] = ch
            used[tone] = true
          }
        }
        for (let l = 0; l < tones; l++) {
          if (!used[l]) continue
          ctx.fillStyle = palette[l]
          ctx.fillText(lines[l].join(''), 0, r * cellH)
        }
      }
    }

    // Page time, so the terrain picks up where it was after a re-mount
    const seconds = () => (reduceMotion ? 40 : performance.now() / 1000)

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
      field = new Float32Array(cols * rows)
      readColor()
      draw(seconds())
    }

    const tick = (now) => {
      frame = requestAnimationFrame(tick)
      if (!visible || document.hidden || now - lastDraw < 1000 / fps - 1) return
      lastDraw = now
      // Ease the hill towards the cursor and in or out
      hill.x += (hill.toX - hill.x) * 0.12
      hill.y += (hill.toY - hill.y) * 0.12
      hill.strength += (hill.target - hill.strength) * 0.08
      draw(seconds())
    }

    const onPointerMove = (event) => {
      const rect = canvas.getBoundingClientRect()
      const x = event.clientX - rect.left
      const y = event.clientY - rect.top
      const inside = x >= 0 && y >= 0 && x <= rect.width && y <= rect.height
      if (inside && hill.target === 0) {
        hill.x = x
        hill.y = y
      }
      hill.toX = x
      hill.toY = y
      hill.target = inside ? 1 : 0
    }
    const onPointerLeave = () => { hill.target = 0 }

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
      document.documentElement.addEventListener('pointerleave', onPointerLeave)
      frame = requestAnimationFrame(tick)
    }

    return () => {
      cancelAnimationFrame(frame)
      resizeObserver.disconnect()
      intersectionObserver.disconnect()
      themeObserver.disconnect()
      window.removeEventListener('pointermove', onPointerMove)
      document.documentElement.removeEventListener('pointerleave', onPointerLeave)
    }
  }, [fontSize, lineHeight, fps])

  return (
    <div className={`ascii-topography ${className}`} aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  )
}

export default AsciiTopography

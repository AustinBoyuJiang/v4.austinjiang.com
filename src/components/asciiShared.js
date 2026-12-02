// Pieces shared by the character-drawn backgrounds (AsciiGlobe, AsciiRobot)

// Characters from sparse to dense: the brighter a spot, the denser its character
export const RAMP = ' .:-=+*#%@'
export const TAU = Math.PI * 2

const MUTED_BLUE = [62, 92, 170]
const ROYAL_BLUE = [37, 99, 235]
const WHITE = [255, 255, 255]

const parseHex = (value) => {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(value.trim())
  return m ? [m[1], m[2], m[3]].map((h) => parseInt(h, 16)) : null
}
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t))

// Five tones, faint to bright: muted blue, through the theme accent, to near white
export const TONES = 5
export const buildPalette = (accent) => {
  const p = parseHex(accent) || [135, 206, 235]
  return [mix(MUTED_BLUE, p, 0.35), mix(ROYAL_BLUE, p, 0.6), mix(ROYAL_BLUE, p, 0.85), p, mix(p, WHITE, 0.65)]
    .map(([r, g, b]) => `rgb(${r},${g},${b})`)
}

// A colour part way from one hex colour to another, as rgb()
export const mixHex = (a, b, t) => {
  const [r, g, bl] = mix(parseHex(a) || [0, 0, 0], parseHex(b) || [0, 0, 0], t)
  return `rgb(${r},${g},${bl})`
}

// The theme's accent colour, from the page
export const readAccent = () => getComputedStyle(document.documentElement).getPropertyValue('--primary-color').trim()

// A stable pseudo-random number in 0..1 for a cell (and a salt)
export const hash = (c, r, salt = 0) => {
  let h = (Math.imul(c, 374761393) + Math.imul(r, 668265263) + Math.imul(salt, 1440662683)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// The character for a brightness in 0..1 (never blank once something is there)
export const rampChar = (b) => RAMP[Math.min(RAMP.length - 1, Math.max(1, Math.round(b * (RAMP.length - 1))))]

// A twinkling star in this cell, or null: [character, tone]
export const starAt = (c, r, seconds, density = 0.006) => {
  if (hash(c, r) >= density) return null
  const twinkle = 0.5 + 0.5 * Math.sin(seconds * (0.5 + hash(c, r, 1) * 1.5) + hash(c, r, 2) * TAU)
  if (twinkle > 0.85) return ['*', 3]
  if (twinkle > 0.45) return ['+', 2]
  return ['.', 1]
}

// Draw a grid of characters: cell(c, r) returns [character, colour index into palette]
// or null. Each row is drawn once per colour it uses, as one string with spaces
// elsewhere, so it stays fast however many colours the palette has.
export const drawCells = (ctx, { cols, rows, cellH, palette }, cell) => {
  const count = palette.length
  const lines = Array.from({ length: count }, () => new Array(cols).fill(' '))
  const used = new Array(count).fill(false)
  const inRow = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const hit = cell(c, r)
      if (!hit) continue
      lines[hit[1]][c] = hit[0]
      if (!used[hit[1]]) {
        used[hit[1]] = true
        inRow.push(hit[1])
      }
    }
    for (const l of inRow) {
      ctx.fillStyle = palette[l]
      ctx.fillText(lines[l].join(''), 0, r * cellH)
      lines[l].fill(' ')
      used[l] = false
    }
    inRow.length = 0
  }
}

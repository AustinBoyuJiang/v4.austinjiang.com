import { LAND_WIDTH as W, LAND_HEIGHT as H, LAND_BITS } from '../assets/earth-land'
import { RAMP, hash, mixHex, smoothstep } from './asciiShared'

// The Earth's surface for the character-drawn globe: sea, land and deserts by day,
// city lights by night, drifting clouds over both, and the air glowing at the edge.
// earthCell gives the character and colour for one cell; the colours are
// earthColors(accent), placed in the palette after the shared blue tones.

const DEG = 180 / Math.PI
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x))

// ---------- Maps, 1° per cell (row 0 = 89.5N, column 0 = 179.5W) ----------

const RAW = (() => {
  const bin = atob(LAND_BITS)
  const raw = new Float32Array(W * H)
  for (let k = 0; k < raw.length; k++) raw[k] = (bin.charCodeAt(k >> 3) & (0x80 >> (k & 7))) ? 1 : 0
  return raw
})()

// Box blur, wrapping east-west; a few passes come close to a Gaussian
const blur = (src, w, h, radius, passes) => {
  let a = Float32Array.from(src)
  let b = new Float32Array(a.length)
  const n = radius * 2 + 1
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sum = 0
        for (let d = -radius; d <= radius; d++) sum += a[y * w + ((x + d + w) % w)]
        b[y * w + x] = sum / n
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sum = 0
        for (let d = -radius; d <= radius; d++) sum += b[clamp(y + d, 0, h - 1) * w + x]
        a[y * w + x] = sum / n
      }
    }
  }
  return a
}

// Land, only just softened, so a coast can be drawn crisply across a cell
const LAND = (() => {
  const out = new Float32Array(W * H)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let sum = 0
      for (let dy = -1; dy <= 1; dy++) {
        const yy = clamp(y + dy, 0, H - 1)
        for (let dx = -1; dx <= 1; dx++) {
          sum += RAW[yy * W + ((x + dx + W) % W)] * (dx ? 1 : 2) * (dy ? 1 : 2)
        }
      }
      out[y * W + x] = sum / 16
    }
  }
  return out
})()
// Land nearby, within a few hundred km: shallow water just off a coast
const NEAR = blur(RAW, W, H, 2, 2)
// Land all around: high deep inside a continent, lower toward its coasts
const INLAND = blur(RAW, W, H, 3, 3)

// A value from a map at a longitude and latitude (radians), blended between cells
const sample = (map, w, h, lon, lat) => {
  let u = ((lon / (2 * Math.PI) + 0.5) % 1 + 1) % 1 * w - 0.5
  const v = clamp((0.5 - lat / Math.PI) * h - 0.5, 0, h - 1)
  if (u < 0) u += w
  const x0 = Math.floor(u)
  const y0 = Math.floor(v)
  const fx = u - x0
  const fy = v - y0
  const x1 = (x0 + 1) % w
  const y1 = Math.min(h - 1, y0 + 1)
  const top = map[y0 * w + x0] * (1 - fx) + map[y0 * w + x1] * fx
  const bottom = map[y1 * w + x0] * (1 - fx) + map[y1 * w + x1] * fx
  return top * (1 - fy) + bottom * fy
}

// A soft-edged box on the map, in degrees: [west, south, east, north]
const box = (lon, lat, [w, s, e, n], soft = 2.5) =>
  smoothstep(w - soft, w + soft, lon) * (1 - smoothstep(e - soft, e + soft, lon))
  * smoothstep(s - soft, s + soft, lat) * (1 - smoothstep(n - soft, n + soft, lat))

// The great deserts, roughly, and how dry each is (0..1)
const DESERTS = [
  [[-16, 15, 33, 31], 1], // Sahara
  [[36, 15, 57, 30], 0.95], // Arabia
  [[52, 26, 70, 35], 0.6], // Iran and Afghanistan
  [[69, 24, 74, 29], 0.55], // Thar
  [[76, 37, 112, 46], 0.8], // Taklamakan and Gobi
  [[78, 30, 98, 36], 0.45], // Tibetan plateau
  [[-117, 29, -104, 37], 0.5], // American southwest
  [[12, -28, 25, -18], 0.6], // Kalahari and Namib
  [[118, -32, 142, -19], 0.9], // Australian interior
  [[-71, -27, -68, -18], 0.5], // Atacama
]
const NILE = [30.5, 22, 32.8, 31.5]
const DESERT = (() => {
  const out = new Float32Array(W * H)
  for (let y = 0; y < H; y++) {
    const lat = 89.5 - y
    for (let x = 0; x < W; x++) {
      const lon = x - 179.5
      let dry = 0
      for (const [area, weight] of DESERTS) dry = Math.max(dry, weight * box(lon, lat, area, 3))
      out[y * W + x] = dry * (1 - box(lon, lat, NILE, 0.8))
    }
  }
  return blur(out, W, H, 1, 2)
})()

// Ice: Antarctica, Greenland and the islands of the far north
const ICE = (() => {
  const out = new Float32Array(W * H)
  for (let y = 0; y < H; y++) {
    const lat = 89.5 - y
    for (let x = 0; x < W; x++) {
      const lon = x - 179.5
      out[y * W + x] = Math.max(smoothstep(-61, -66, lat), smoothstep(74, 79, lat), box(lon, lat, [-73, 60, -12, 84], 2))
    }
  }
  return out
})()

// Where people live, roughly: busy regions, plus a little along every coast
const PEOPLED = [
  [[-10, 36, 30, 58], 0.55], // Europe
  [[30, 45, 50, 60], 0.25], // western Russia
  [[26, 30, 45, 42], 0.35], // Turkey and the Levant
  [NILE, 0.9], // the Nile
  [[47, 23, 57, 30], 0.3], // the Gulf
  [[68, 8, 90, 31], 0.55], // India
  [[104, 21, 123, 41], 0.55], // eastern China
  [[125, 31, 146, 44], 0.75], // Korea and Japan
  [[95, -8, 125, 20], 0.25], // Southeast Asia
  [[-97, 25, -70, 47], 0.45], // eastern US
  [[-124, 32, -116, 49], 0.4], // US west coast
  [[-106, 15, -87, 26], 0.3], // Mexico
  [[-55, -30, -35, -3], 0.3], // Brazil's coast
  [[-17, 4, 10, 14], 0.15], // west Africa
  [[18, -35, 32, -24], 0.2], // South Africa
  [[138, -39, 154, -26], 0.3], // southeast Australia
]

// City lights, ½° per cell: scattered towns, denser where people live, with a few
// bright cities, then spread a little so each glows over a character or so
const LW = W * 2
const LH = H * 2
const LIGHTS = (() => {
  const out = new Float32Array(LW * LH)
  for (let y = 0; y < LH; y++) {
    const lat = 89.75 - y / 2
    const latR = lat / DEG
    const cold = 1 - smoothstep(56, 66, Math.abs(lat))
    if (cold <= 0) continue
    for (let x = 0; x < LW; x++) {
      const lon = x / 2 - 179.75
      const lonR = lon / DEG
      const land = sample(LAND, W, H, lonR, latR)
      if (land < 0.45) continue
      const coast = 1 - smoothstep(0.55, 0.95, sample(INLAND, W, H, lonR, latR))
      let busy = 0
      for (const [area, weight] of PEOPLED) busy = Math.max(busy, weight * box(lon, lat, area, 2))
      const dry = sample(DESERT, W, H, lonR, latR)
      const density = (0.03 + 0.12 * coast + busy) * (1 - 0.92 * dry) * cold
      if (hash(x, y, 31) < density * 0.85) out[y * LW + x] = 0.45 + 0.75 * hash(x, y, 32) ** 3
    }
  }
  return blur(out, LW, LH, 1, 1).map((v) => Math.min(1, v * 2.2))
})()

// ---------- Clouds: smooth noise over the sphere ----------

const lattice = (x, y, z) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10)
const noise = (x, y, z) => {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const zi = Math.floor(z)
  const u = fade(x - xi)
  const v = fade(y - yi)
  const w = fade(z - zi)
  const a = lattice(xi, yi, zi) + (lattice(xi + 1, yi, zi) - lattice(xi, yi, zi)) * u
  const b = lattice(xi, yi + 1, zi) + (lattice(xi + 1, yi + 1, zi) - lattice(xi, yi + 1, zi)) * u
  const c = lattice(xi, yi, zi + 1) + (lattice(xi + 1, yi, zi + 1) - lattice(xi, yi, zi + 1)) * u
  const d = lattice(xi, yi + 1, zi + 1) + (lattice(xi + 1, yi + 1, zi + 1) - lattice(xi, yi + 1, zi + 1)) * u
  const near = a + (b - a) * v
  const far = c + (d - c) * v
  return near + (far - near) * w
}
// Stretched north-south so clouds lie in east-west streaks, as they do. Centred on
// 0 and scaled to about one unit of spread.
const cloudField = (x, y, z) => {
  const f = 2.2
  // The coarse octave bends the finer ones, so streaks curl a little instead of running straight
  const warp = noise(x * f + 5.1, y * f * 1.4, z * f) - 0.5
  const n = noise(x * f, y * f * 1.5, z * f) * 0.5
    + noise(x * f * 2.3 + 17.3 + warp * 2, y * f * 3.2, z * f * 2.3) * 0.28
    + noise(x * f * 5.1 + 41.7, y * f * 7 + warp * 3, z * f * 5.1) * 0.14
    + noise(x * f * 10.7 + 9.4, y * f * 14, z * f * 10.7) * 0.08
  return (n - 0.5) * 10
}
// More cloud along the equator and in the stormy mid-latitudes, less in the dry subtropics
const cloudBias = (lat) => {
  const a = Math.abs(lat) * DEG
  return 0.6 * Math.exp(-(((lat * DEG - 6) / 9) ** 2)) - 0.7 * Math.exp(-(((a - 25) / 8) ** 2)) + 0.6 * Math.exp(-(((a - 55) / 12) ** 2))
}

// ---------- Colours ----------

const NAMES = [
  'sea0', 'sea1', 'sea2', 'sea3', 'sea4', 'sea5', 'sea6', // night sea, through the theme blue, to the sun's glint
  'shelf0', 'shelf1', // shallow water off the coasts
  'land0', 'land1', 'land2', 'land3', 'land4', // land at night, then from shade to full sun
  'sand1', 'sand2', // desert in shade and in sun
  'cloud0', 'cloud1', 'cloud2', // cloud at night, in shade and in sun
  'city0', 'city1', 'city2', // city lights, faint to bright
]
const C = Object.fromEntries(NAMES.map((name, i) => [name, i]))
export const EARTH_COLORS = NAMES.length

// The surface colours, leaned toward the theme's accent so they sit with the page
export const earthColors = (accent) => {
  const p = /^#?[\da-f]{6}$/i.test(accent) ? accent : '#87ceeb'
  const lean = (hex, t) => mixHex(hex, p, t)
  return [
    lean('#0b1733', 0.06), lean('#183a80', 0.18), lean('#3e5caa', 0.35), lean('#2563eb', 0.6), lean('#2563eb', 0.85), lean(p, 0), mixHex(p, '#ffffff', 0.7),
    lean('#2a8fb0', 0.35), lean('#5cc9d6', 0.35),
    lean('#22382f', 0.1), lean('#3f8a6f', 0.2), lean('#62b08e', 0.2), lean('#8ccbaa', 0.2), lean('#b6e3c9', 0.2),
    lean('#8c7a58', 0.12), lean('#d9c597', 0.12),
    lean('#2b3550', 0.1), lean('#9fb1c9', 0.1), '#f3f8ff',
    '#a4521d', '#f2a541', '#ffeab0',
  ]
}

// ---------- Drawing ----------

// A 4×4 ordered-dither threshold for each cell. Only colours are dithered: their
// neighbouring steps are close enough to blend, where alternating characters would
// read as stripes.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((n) => (n + 0.5) / 16)
const dither = (c, r) => BAYER[(r & 3) * 4 + (c & 3)]

// The character for a brightness in 0..1 (never blank)
const ramp = (b) => RAMP[clamp(Math.round(b * (RAMP.length - 1)), 1, RAMP.length - 1)]
// One of a run of colours for a value in 0..1, dithered between neighbouring steps
const pick = (first, count, t, d) => first + clamp(Math.round(t * (count - 1) + (d - 0.5) * 0.8), 0, count - 1)

// The view for one frame: the globe's turn and tilt, the sun (unit vector in view
// space), and the clock (seconds), which moves the clouds
export const earthView = ({ spin, lean, sun, seconds }) => {
  const drift = spin + seconds * 0.012 // clouds blow slowly east over the ground
  return {
    sun,
    pc: Math.cos(lean),
    ps: Math.sin(lean),
    cs: Math.cos(spin),
    ss: Math.sin(spin),
    ccs: Math.cos(drift),
    css: Math.sin(drift),
    morph: seconds * 0.018, // and slowly change shape
  }
}

// A cell on the globe's disc. (dx, dy) is the cell's centre from the globe's centre
// in radii (y up); returns [character, colour index into earthColors] or null.
export const earthCell = (c, r, dx, dy, d2, view) => {
  const { sun, pc, ps, cs, ss, ccs, css, morph } = view
  const d = dither(c, r)
  const nz = Math.sqrt(1 - d2)

  // Sunlight: lit, twilight, night
  const facing = dx * sun[0] + dy * sun[1] + nz * sun[2]
  const lit = Math.max(0, facing)
  const day = smoothstep(-0.07, 0.2, facing)

  // Where on Earth this is (turned with the globe), and where in the clouds
  const ey = dy * pc - nz * ps
  const front = dy * ps + nz * pc
  const ex = dx * cs + front * ss
  const ez = front * cs - dx * ss
  const lat = Math.asin(clamp(ey, -1, 1))
  const lon = Math.atan2(ex, ez)

  // The air: a blue glow thickening toward the rim, and a bright line along the rim
  // itself, both strongest where the sun catches them
  const limb = Math.hypot(dx, dy) || 1
  const sunOnLimb = smoothstep(-0.3, 0.45, (dx * sun[0] + dy * sun[1]) / limb)
  const air = (1 - nz) ** 3 * (0.2 + 0.8 * sunOnLimb)
  const rim = (1 - smoothstep(0, 0.2, nz)) ** 2 * sunOnLimb

  // Clouds over everything: dense white by day, a faint grey by night
  const cx = dx * ccs + front * css
  const cz = front * ccs - dx * css
  const cloud = smoothstep(0.75, 2, cloudField(cx + morph, ey, cz - morph * 0.6) + cloudBias(lat))
  if (cloud > 0.12) {
    if (day < 0.3) return [cloud > 0.5 ? ':' : '.', C.cloud0]
    // Wispy at the edges, dense in the middle
    const b = (0.12 + 0.62 * cloud) * (0.6 + 0.5 * lit) * (0.55 + 0.45 * day) + air * 0.15
    return [ramp(b), pick(C.cloud1, 2, (lit * 1.4 + air) * day * (0.5 + cloud), d)]
  }
  // Along the rim the air outshines whatever is below it
  if (rim > 0.45) return [ramp(0.3 + 0.35 * rim), pick(C.sea4, 3, rim * 1.2 - 0.2, d)]
  const haze = cloud / 0.12 // just outside a cloud: dims the lights below

  const land = smoothstep(0.42, 0.58, sample(LAND, W, H, lon, lat))

  // Night: city lights on land, faint coasts, dark sea; it brightens through twilight
  if (day < 0.55) {
    const glow = land > 0.3 ? sample(LIGHTS, LW, LH, lon, lat) * (1 - day / 0.55) * (1 - 0.6 * haze) : 0
    if (glow > 0.2) {
      const b = Math.min(1, glow)
      return [b > 0.75 ? '*' : b > 0.5 ? '+' : b > 0.32 ? ':' : '.', pick(C.city0, 3, b * 1.1, d)]
    }
    if (land > 0.5) return [day > 0.35 ? ':' : '.', pick(C.land0, 2, day * 1.6, d)]
    if (air > 0.06 || day > 0.25) return ['.', pick(C.sea0, 3, day * 1.4 + air * 2, d)]
    return null
  }

  if (land > 0.5) {
    const b = 0.34 + 0.5 * lit * day + air * 0.12
    if (sample(ICE, W, H, lon, lat) > 0.5) return [ramp(b + 0.06), pick(C.cloud1, 2, lit * 1.5 * day + air, d)]
    if (sample(DESERT, W, H, lon, lat) > 0.4) return [ramp(b * 0.9), lit > 0.55 + (d - 0.5) * 0.2 ? C.sand2 : C.sand1]
    return [ramp(b), pick(C.land1, 4, lit * 1.15 * day + air * 0.6, d)]
  }

  // Sea: sparse and dark out in the ocean, a lighter band of shallow water along the
  // coasts so they read clearly, and the air brightening it toward the rim
  const shelf = smoothstep(0.1, 0.45, sample(NEAR, W, H, lon, lat))
  const glint = Math.max(0, 2 * facing * nz - sun[2]) ** 24 * 0.6
  const b = 0.08 + 0.2 * lit * day + glint + air * 0.42 + shelf * 0.1
  if (shelf > 0.5) return [ramp(b), lit * day > 0.45 ? C.shelf1 : C.shelf0]
  return [ramp(b), pick(C.sea1, 6, lit * day * 0.6 + glint * 1.5 + air * 1.1, d)]
}

// The glow just beyond the globe's edge. edge is the distance past it in px, (dx, dy)
// the direction from the centre; bright on the sunlit side, a faint line on the night side.
export const earthHalo = (c, r, dx, dy, edge, sun) => {
  const d = dither(c, r)
  const limb = Math.hypot(dx, dy) || 1
  const lit = smoothstep(-0.4, 0.5, (dx * sun[0] + dy * sun[1]) / limb)
  const b = (0.1 + 0.3 * lit) * Math.exp(-edge / 9)
  if (b < 0.07) return null
  return [ramp(b), pick(C.sea2, 5, (b - 0.07) * 3.2, d)]
}

import { hash, smoothstep } from './asciiShared'

// Landmarks on the globe: places Waterloo students go on co-op, each standing about
// where it is on Earth. As the globe turns they rise over one horizon, pass behind
// the geese and sink behind the other, lighting up once they turn into the night.
//
// Each is drawn in its own units: u across (right +), v up from the ground, in goose
// lengths. draw(u, v, k) gives [character, colour name] or null, where k has
// night (0..1), the clock t (seconds), and one character cell's size, du × dv.

const DEG = Math.PI / 180

const NAMES = [
  'stone0', 'stone1', 'stone2', // concrete: in shade, mid, in sun
  'lime1', 'lime2', // pale sandstone, in shade and in sun
  'tile1', 'tile2', // terracotta, in shade and in sun
  'bronze1', 'bronze2', // a pagoda's roofs, in shade and in sun
  'crimson1', 'crimson2', // its walls
  'teal1', 'teal2', // glass curtain wall
  'white',
  'pink1', 'pink2', // the pink tie, in shade and in sun
  'glass', // windows by day
  'win0', 'win1', // lit windows at night, dim and bright
  'red', // aviation lights
  'night', // walls after dark
]
const C = Object.fromEntries(NAMES.map((name, i) => [name, i]))
export const LANDMARK_COLORS = [
  '#5f6d85', '#8f9cb2', '#cbd5e3',
  '#a48e68', '#ddca9f',
  '#a5492f', '#d96b4b',
  '#9a7440', '#d6b06c',
  '#7d3029', '#b24c3d',
  '#2f6f80', '#62b5c6',
  '#eef1f5',
  '#c4618b', '#f59bc1',
  '#3d4c66',
  '#c98a3a', '#ffd98a',
  '#ff5a4f',
  '#2d3548',
]

// Sun from the right: the right side of a building is the lit one
const side = (u, shade, lit) => (u > 0 ? lit : shade)
// A window: dark glass by day; after dark, some are lit (which ones is fixed per window)
const pane = (ix, iy, salt, k, share = 0.45) => {
  if (k.night < 0.5) return [':', 'glass']
  const h = hash(ix + 512, iy + 512, salt)
  if (h < share * k.night) return [h < 0.12 ? '#' : ':', h < 0.2 ? 'win1' : 'win0']
  return ['.', 'night']
}
// Within half a cell of a line, so thin parts never fall between characters
const near = (d, cell) => Math.abs(d) < Math.max(cell * 0.55, 0.012)
// The character for a line at a slope (rise over run, in the same units)
const slopeChar = (s) => (Math.abs(s) < 0.35 ? '-' : Math.abs(s) > 3 ? '|' : s > 0 ? '/' : '\\')
// A shape's left or right edge: the character that leans with it
const edgeChar = (u) => (u < 0 ? '/' : '\\')

// Waterloo: the Mathematics & Computer building, long, low and concrete, with the
// Faculty of Mathematics' giant pink tie hanging down its front
const waterloo = (u, v, k) => {
  const au = Math.abs(u)
  // The tie: a knot just over the roof, then the blade widening down to its point
  if (v > 0.66 && v < 0.8 && au < 0.055 + 0.04 * (v - 0.66) / 0.14) return ['%', side(u, 'pink1', 'pink2')]
  if (v > 0.05 && v <= 0.66) {
    const half = v > 0.22 ? 0.04 + 0.13 * (0.66 - v) / 0.44 : 0.17 * (v - 0.05) / 0.17
    if (au < half) return [au > half - k.du ? (u < 0 ? '(' : ')') : '#', side(u, 'pink1', 'pink2')]
  }
  // A box on the roof
  if (u > 0.18 && u < 0.42 && v >= 0.62 && v < 0.74) return [v > 0.74 - k.dv ? '_' : '#', k.night > 0.5 ? 'night' : side(u, 'stone1', 'stone2')]
  if (au > 0.54 || v >= 0.62) return null
  // Bands of concrete between strips of windows, split by piers
  const wall = k.night > 0.5 ? 'night' : side(u, 'stone1', 'stone2')
  if (v > 0.62 - k.dv || v % 0.155 < 0.05) return ['=', wall]
  if ((u + 1) % 0.1 < 0.03) return ['|', wall]
  return pane(Math.floor((u + 1) / 0.1), Math.floor(v / 0.155), 1, k)
}

// Hangzhou: Leifeng Pagoda by West Lake. A stone platform, five storeys of red walls
// under flared bronze eaves, a crowning roof and a ringed finial; golden at night.
const STOREY = 0.36
const FLOOR = 0.16
const PAGODA_TOP = FLOOR + 5 * STOREY
const hangzhou = (u, v, k) => {
  const au = Math.abs(u)
  const night = k.night > 0.5
  const roof = night ? 'win1' : side(u, 'bronze1', 'bronze2')
  const wall = night ? 'crimson1' : side(u, 'crimson1', 'crimson2')
  if (v < FLOOR) {
    if (au > 0.52) return null
    return [v > FLOOR - k.dv ? '=' : '#', night ? 'night' : side(u, 'stone1', 'stone2')]
  }
  if (v >= PAGODA_TOP) {
    const up = v - PAGODA_TOP
    if (up < 0.18) {
      const half = 0.03 + 0.15 * (1 - up / 0.18)
      return au < half ? [au > half - k.du ? edgeChar(u) : '=', roof] : null
    }
    if (up < 0.6 && near(u, k.du)) return [Math.floor((up - 0.18) / 0.1) % 2 ? 'o' : '|', roof]
    return null
  }
  const storey = Math.floor((v - FLOOR) / STOREY)
  const f = (v - FLOOR - storey * STOREY) / STOREY // 0 at the storey's floor, 1 at the next
  const body = 0.29 - 0.03 * storey
  if (f > 0.6) {
    // The eave: flaring out and down from the storey above, its tips flicked out
    const g = (f - 0.6) / 0.4
    const half = body + 0.04 + 0.15 * (1 - g)
    if (au < half) return [au > half - k.du ? edgeChar(u) : '=', roof]
    if (g < 0.3 && au < half + 0.07) return ['_', roof]
    return null
  }
  if (au > body) return null
  if (au > body - k.du) return ['|', wall]
  if (au < 0.08 && f > 0.12 && f < 0.5) return [':', night ? 'win1' : 'glass'] // a doorway on each storey
  return ['#', wall]
}

// Montreal: the Olympic Stadium, its leaning tower rising from one end and curving out
// over the low ribbed shell
const leanAt = (v) => 0.42 - 0.62 * (v / 2.1) ** 1.5
const montreal = (u, v, k) => {
  const night = k.night > 0.5
  const concrete = night ? 'night' : side(u, 'stone2', 'white')
  if (v < 2.12) {
    const c = leanAt(v)
    const top = v > 1.74
    const half = top ? 0.14 : 0.115 - 0.03 * v / 1.74
    const d = u - c
    if (Math.abs(d) < half) {
      // The observatory at the top, with a band of windows
      if (top) {
        if (v > 2.12 - k.dv) return ['=', concrete]
        if (v > 1.84 && v < 2.02 && Math.abs(d) < half - k.du) return [':', night ? 'win1' : 'glass']
        return ['#', concrete]
      }
      if (Math.abs(d) > half - k.du) {
        const dudv = (leanAt(v + 0.01) - leanAt(v - 0.01)) / 0.02
        return [slopeChar(1 / (dudv || 1e-6)), concrete]
      }
      return ['#', night ? 'night' : side(d, 'stone1', 'stone2')]
    }
  }
  // The stadium: a low shell with ribs, its rim along the top
  const su = (u + 0.18) / 0.62
  if (Math.abs(su) >= 1) return null
  const rim = 0.36 * Math.sqrt(1 - su * su)
  if (v > rim) return null
  if (v > rim - k.dv) return [slopeChar(-su * 0.36 / 0.62 / Math.sqrt(1 - su * su + 1e-6)), concrete]
  if ((u + 1) % 0.09 < k.du) return ['|', night ? 'night' : 'stone1']
  return [night ? '.' : '=', night ? 'win0' : concrete]
}

// Markham: a glass office tower, for the tech offices there. A sloped roof with an
// antenna, floor lines across a curtain wall that catches the light in streaks.
const markham = (u, v, k) => {
  const au = Math.abs(u)
  const night = k.night > 0.5
  if (au > 0.22) return null
  const roof = 1.7 + 0.2 * (u + 0.22) / 0.44
  if (v > roof) return v < roof + 0.38 && near(u - 0.12, k.du) ? [night && v > roof + 0.33 ? '*' : '|', night ? 'red' : 'stone2'] : null
  if (v > roof - k.dv) return ['/', night ? 'night' : 'stone2']
  if (au > 0.22 - k.du) return ['|', night ? 'night' : 'stone2']
  if (v % 0.13 < k.dv * 0.5) return ['-', night ? 'night' : side(u, 'teal1', 'teal2')]
  if (night) return pane(Math.floor((u + 1) / 0.06), Math.floor(v / 0.13), 4, k, 0.7)
  const glint = (u * 1.4 + v * 0.5 + 10) % 0.9 < 0.1
  return [glint ? '/' : ':', glint ? 'white' : side(u, 'teal1', 'teal2')]
}

// Palo Alto: Stanford's Hoover Tower. A sandstone shaft in recessed panels, the
// carillon with its arches, and the terracotta dome
const paloAlto = (u, v, k) => {
  const au = Math.abs(u)
  const night = k.night > 0.5
  const stone = night ? 'night' : side(u, 'lime1', 'lime2')
  if (v >= 2.12) return v < 2.36 && near(u, k.du) ? ['|', stone] : null
  if (v >= 1.84) {
    const t = (v - 1.84) / 0.28
    const half = 0.17 * Math.sqrt(Math.max(0, 1 - t * t))
    if (au > half) return null
    return [au > half - k.du ? (u < 0 ? '(' : ')') : '#', night ? 'tile1' : side(u, 'tile1', 'tile2')]
  }
  if (v >= 1.52) {
    if (au > 0.2) return null
    if (v < 1.52 + k.dv || v > 1.84 - k.dv) return ['=', stone]
    if (au < 0.17 && (au + 0.03) % 0.085 > 0.035 && v > 1.58 && v < 1.78) return [':', night ? 'win1' : 'glass']
    return ['#', stone]
  }
  if (au > 0.155) return null
  if (v < 0.1) return ['#', stone]
  if ((u + 1) % 0.075 < k.du) return ['|', stone]
  if (night) return pane(Math.floor((u + 1) / 0.075), Math.floor(v / 0.2), 5, k, 0.25)
  return ['#', stone]
}

// Vancouver: Canada Place, its white sails peaked over the pier building
const SAILS = [[-0.52, 0.62], [-0.26, 0.72], [0, 0.8], [0.26, 0.72], [0.52, 0.62]] // [centre, peak]
const SAIL_FOOT = 0.3
const vancouver = (u, v, k) => {
  const au = Math.abs(u)
  const night = k.night > 0.5
  if (v >= SAIL_FOOT) {
    for (const [c, peak] of SAILS) {
      if (v >= peak && v < peak + 0.14 && near(u - c, k.du)) return ['|', night ? 'win0' : 'stone2'] // masts
      const half = 0.15 * (1 - (v - SAIL_FOOT) / (peak - SAIL_FOOT))
      const d = u - c
      if (Math.abs(d) < half) return [Math.abs(d) > half - k.du ? edgeChar(d) : '#', night ? 'win1' : side(d, 'stone2', 'white')]
    }
    return null
  }
  if (au > 0.7) return null
  const wall = night ? 'night' : side(u, 'stone1', 'stone2')
  if (v > SAIL_FOOT - k.dv || v < 0.06) return ['=', wall]
  if ((u + 1) % 0.09 < k.du) return ['|', wall]
  return pane(Math.floor((u + 1) / 0.09), Math.floor(v / 0.12), 6, k, 0.6)
}

// A drawing at a different size: s times as big
const scaled = (draw, s) => (u, v, k) => draw(u / s, v / s, { ...k, du: k.du / s, dv: k.dv / s })
const WATERLOO_SIZE = 1.3

// Positions: real latitudes; longitudes real for Hangzhou, but each cluster of
// neighbours (Waterloo, Markham and Montreal; Vancouver and Palo Alto) is spread out,
// in its real order, just enough that they stand apart instead of on top of each
// other. w and h are each one's size, in goose lengths.
export const LANDMARKS = [
  { name: 'Vancouver', lat: 49.28, lon: -130, w: 1.44, h: 0.94, draw: vancouver },
  { name: 'Palo Alto', lat: 37.43, lon: -115.5, w: 0.42, h: 2.36, draw: paloAlto },
  { name: 'Waterloo', lat: 43.47, lon: -90, w: 1.16 * WATERLOO_SIZE, h: 0.8 * WATERLOO_SIZE, draw: scaled(waterloo, WATERLOO_SIZE) },
  { name: 'Markham', lat: 43.86, lon: -76.5, w: 0.46, h: 2.28, draw: markham },
  { name: 'Montreal', lat: 45.56, lon: -64, w: 1.3, h: 2.14, draw: montreal },
  { name: 'Hangzhou', lat: 30.23, lon: 120.15, w: 0.92, h: 2.38, draw: hangzhou },
]

// Where each landmark stands this frame, in the panel's px: its foot, which way is up
// there (it leans with the globe's surface toward the sides), how much its height is
// foreshortened, whether it is past the horizon (then the globe hides its lower part),
// how dark it is there, and a box around it. Only those that could show are returned.
export const placeLandmarks = ({ spin, lean, sun, R, S, cx, cy }) => {
  const cs = Math.cos(spin)
  const ss = Math.sin(spin)
  const pc = Math.cos(lean)
  const ps = Math.sin(lean)
  const out = []
  LANDMARKS.forEach((m, i) => {
    const lat = m.lat * DEG
    const lon = m.lon * DEG
    const ex = Math.cos(lat) * Math.sin(lon)
    const ey = Math.sin(lat)
    const ez = Math.cos(lat) * Math.cos(lon)
    // Into view space: the reverse of how asciiEarth.js finds a place from a point
    const dx = ex * cs - ez * ss
    const front = ex * ss + ez * cs
    const dy = ey * pc + front * ps
    const nz = front * pc - ey * ps
    if (nz < -0.35) return
    const L = Math.hypot(dx, dy) || 1
    const ux = dx / L
    const uy = -dy / L
    const scale = Math.max(0.3, L)
    const bx = cx + dx * R
    const by = cy - dy * R
    const half = (m.w / 2) * S
    const tall = m.h * S * scale
    const xs = [bx - uy * half, bx + uy * half, bx - uy * half + ux * tall, bx + uy * half + ux * tall]
    const ys = [by + ux * half, by - ux * half, by + ux * half + uy * tall, by - ux * half + uy * tall]
    const facing = dx * sun[0] + dy * sun[1] + nz * sun[2]
    out.push({
      i,
      m,
      bx,
      by,
      ux,
      uy,
      scale,
      behind: nz < 0,
      night: 1 - smoothstep(-0.07, 0.2, facing),
      minX: Math.min(...xs) - 4,
      maxX: Math.max(...xs) + 4,
      minY: Math.min(...ys) - 4,
      maxY: Math.max(...ys) + 4,
    })
  })
  return out
}

// The landmark's local position for a point in the panel: [u, v] in goose lengths
export const toLandmark = (site, x, y, S) => {
  const X = x - site.bx
  const Y = y - site.by
  // Right is up turned a quarter clockwise on screen
  return [(X * -site.uy + Y * site.ux) / S, (X * site.ux + Y * site.uy) / (S * site.scale)]
}

// The character and colour (index into LANDMARK_COLORS) at a point in the panel, or null
export const landmarkCell = (site, x, y, S, cellW, cellH, t) => {
  const [u, v] = toLandmark(site, x, y, S)
  const { m } = site
  if (Math.abs(u) > m.w / 2 + 0.05 || v < 0 || v > m.h + 0.05) return null
  const hit = m.draw(u, v, { night: site.night, t, du: cellW / S, dv: cellH / (S * site.scale) })
  return hit && [hit[0], C[hit[1]]]
}

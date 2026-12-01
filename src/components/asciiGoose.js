import { rampChar } from './asciiShared'

// A Canada goose seen from the side, walking to the right, for drawing in characters.
// Everything is in the goose's own units: u forward, v up, feet on v = 0, about one
// unit long. Each part is shaded as if round and lit from the upper left, and drawn
// in light versions of a goose's colours (GOOSE_COLORS): silver-grey head and neck,
// white chin strap and under-tail, light tan body with a slightly deeper wing, cream breast.

const LIGHT = [-0.45, 0.6, 0.66]

// Colours for the goose's parts; gooseCell returns an index into this list
export const GOOSE_COLORS = [
  '#c4c7cc', // head, neck and tail
  '#ffffff', // chin strap, under-tail and eye
  '#e2d3c1', // body
  '#cbb59e', // wing
  '#f3ebe0', // breast
  '#d0d2d6', // beak, legs and feet
]
const HEAD = 0
const WHITE = 1
const BODY = 2
const WING = 3
const BREAST = 4
const BILL = 5

// How far one walking cycle (both legs) carries the goose, in its own units
export const GOOSE_STRIDE = 0.5

const shade = (nx, ny) => {
  const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny))
  return Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2])
}

// Inside an ellipse: its normalised offsets, or null
const inEllipse = (u, v, cu, cv, ru, rv) => {
  const x = (u - cu) / ru
  const y = (v - cv) / rv
  return x * x + y * y < 1 ? [x, y] : null
}

// Distance from (u, v) to the segment a→b, and how far along it (0..1)
const toSegment = (u, v, a, b) => {
  const du = b[0] - a[0]
  const dv = b[1] - a[1]
  const t = Math.max(0, Math.min(1, ((u - a[0]) * du + (v - a[1]) * dv) / (du * du + dv * dv || 1)))
  return [Math.hypot(u - (a[0] + du * t), v - (a[1] + dv * t)), t]
}

// The pose at a point in the walk: phase in radians, one cycle per 2π
export const goosePose = (phase) => {
  const swing = 0.38 * Math.sin(phase)
  const bob = 0.03 * Math.abs(Math.sin(phase))
  const nod = 0.05 * Math.sin(phase * 2)
  const hip = [0.02, 0.36 + bob]
  const leg = 0.36 + bob
  const foot = (a) => [hip[0] + Math.sin(a) * leg, Math.max(0, hip[1] - Math.cos(a) * leg)]
  const neckBase = [0.34, 0.72 + bob]
  const neckTop = [0.48 + nod, 1.24 + bob]
  return { bob, hip, feet: [foot(swing), foot(-swing)], neckBase, neckTop, head: [neckTop[0] + 0.06, neckTop[1] + 0.06] }
}

// The character and colour (index into GOOSE_COLORS) at (u, v) on a goose in this pose, or null
export const gooseCell = (u, v, pose) => {
  const { bob, hip, feet, neckBase, neckTop, head } = pose

  // Head: a bright eye, the white chin strap, the beak pointing ahead
  if (Math.abs(u - head[0] - 0.05) < 0.025 && Math.abs(v - head[1] - 0.035) < 0.03) return ['o', WHITE]
  const cheek = inEllipse(u, v, head[0] - 0.04, head[1] - 0.045, 0.09, 0.06)
  if (cheek) return [rampChar(0.55 + 0.4 * shade(cheek[0], cheek[1])), WHITE]
  const h = inEllipse(u, v, head[0], head[1], 0.16, 0.12)
  if (h) return [rampChar(0.5 + 0.5 * shade(h[0], h[1])), HEAD]
  const beakBase = head[0] + 0.12
  if (u > beakBase && u < beakBase + 0.2) {
    const k = (u - beakBase) / 0.2
    if (Math.abs(v - (head[1] - 0.02 - 0.02 * k)) < 0.045 * (1 - k) + 0.01) return [k > 0.7 ? '>' : '=', BILL]
  }

  // Neck: a round column
  const [neckDist] = toSegment(u, v, neckBase, neckTop)
  if (neckDist < 0.09) return [rampChar(0.5 + 0.45 * shade(-(neckDist / 0.09) * 0.6, 0.3)), HEAD]

  // Tail, then the white patch under it
  const tail = inEllipse(u, v, -0.52, 0.72 + bob, 0.15, 0.08)
  if (tail) return [rampChar(0.4 + 0.5 * shade(tail[0], tail[1])), HEAD]
  const under = inEllipse(u, v, -0.33, 0.52 + bob, 0.16, 0.1)
  if (under) return [rampChar(0.55 + 0.35 * shade(under[0], under[1])), WHITE]

  // Body, with the folded wing along its back a shade deeper and a pale breast in front
  const body = inEllipse(u, v, 0.02, 0.62 + bob, 0.5, 0.26)
  if (body) {
    const lit = shade(body[0], body[1])
    const wing = inEllipse(u, v, -0.08, 0.7 + bob, 0.36, 0.15)
    if (wing) return [wing[1] > -0.2 && Math.abs(wing[1] - 0.1) < 0.12 ? '=' : rampChar(0.3 + 0.5 * lit), WING]
    return [rampChar(0.3 + 0.6 * lit), body[0] > 0.45 ? BREAST : BODY]
  }

  // Legs and feet
  for (const foot of feet) {
    const [legDist] = toSegment(u, v, hip, foot)
    if (legDist < 0.03 && v < hip[1]) {
      const lean = (foot[0] - hip[0]) / (hip[1] - foot[1] || 1)
      return [lean > 0.25 ? '/' : lean < -0.25 ? '\\' : '|', BILL]
    }
    if (v < 0.045 && u > foot[0] - 0.02 && u < foot[0] + 0.12 && foot[1] < 0.03) return ['_', BILL]
  }
  return null
}

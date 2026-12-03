import { rampChar } from './asciiShared'

// A Canada goose seen from the side, walking to the right, for drawing in characters.
// Everything is in the goose's own units: u forward, v up, feet on v = 0, about one
// unit long. Each part is shaded as if round and lit from the upper left, and drawn
// in light versions of a goose's colours (GOOSE_COLORS): silver-grey head and neck,
// white chin strap and under-tail, light tan body with a slightly deeper wing, cream breast.

const LIGHT = [-0.45, 0.6, 0.66]

// Colours for the goose's parts; gooseCell returns an index into this list
export const GOOSE_COLORS = [
  '#d9dce0', // head, neck and tail
  '#ffffff', // chin strap, under-tail and eye
  '#efe4d6', // body
  '#dcc9b3', // wing
  '#fbf6ef', // breast
  '#e1e3e6', // beak, legs and feet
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

// The pose at a point in the walk: phase in radians, one cycle per 2π.
// run (0..1) lengthens the stride and stretches the neck forward; wing raises the
// near wing (radians above where it folds, 0 = folded); beak (0..1) opens it to honk.
export const goosePose = (phase, { run = 0, wing = 0, beak = 0 } = {}) => {
  const swing = (0.38 + 0.14 * run) * Math.sin(phase)
  const bob = (0.03 + 0.03 * run) * Math.abs(Math.sin(phase))
  const nod = 0.05 * Math.sin(phase * 2)
  const hip = [0.02, 0.36 + bob]
  const leg = 0.36 + bob
  const foot = (a) => [hip[0] + Math.sin(a) * leg, Math.max(0, hip[1] - Math.cos(a) * leg)]
  const neckBase = [0.34, 0.72 + bob]
  const neckTop = [0.48 + nod + 0.14 * run + 0.03 * beak, 1.24 + bob - 0.1 * run + 0.06 * beak]
  return {
    bob,
    hip,
    feet: [foot(swing), foot(-swing)],
    neckBase,
    neckTop,
    head: [neckTop[0] + 0.06, neckTop[1] + 0.06],
    wing,
    beak,
  }
}

// The character and colour (index into GOOSE_COLORS) at (u, v) on a goose in this pose, or null
export const gooseCell = (u, v, pose) => {
  const { bob, hip, feet, neckBase, neckTop, head, wing = 0, beak = 0 } = pose

  // Head: a bright eye, the white chin strap, the beak pointing ahead (open to honk)
  if (Math.abs(u - head[0] - 0.05) < 0.025 && Math.abs(v - head[1] - 0.035) < 0.03) return ['o', WHITE]
  const cheek = inEllipse(u, v, head[0] - 0.04, head[1] - 0.045, 0.09, 0.06)
  if (cheek) return [rampChar(0.65 + 0.35 * shade(cheek[0], cheek[1])), WHITE]
  const h = inEllipse(u, v, head[0], head[1], 0.16, 0.12)
  if (h) return [rampChar(0.56 + 0.4 * shade(h[0], h[1])), HEAD]
  const beakBase = head[0] + 0.12
  if (u > beakBase && u < beakBase + 0.2) {
    const k = (u - beakBase) / 0.2
    const mid = head[1] - 0.02 - 0.02 * k
    const half = 0.045 * (1 - k) + 0.01
    if (beak > 0) {
      const gap = 0.1 * beak * k
      if (Math.abs(v - mid - gap) < half * 0.7) return [k > 0.55 ? '/' : '=', BILL]
      if (Math.abs(v - mid + gap) < half * 0.7) return [k > 0.55 ? '\\' : '-', BILL]
    } else if (Math.abs(v - mid) < half) {
      return [k > 0.7 ? '>' : '=', BILL]
    }
  }

  // Neck: a round column
  const [neckDist] = toSegment(u, v, neckBase, neckTop)
  if (neckDist < 0.09) return [rampChar(0.56 + 0.36 * shade(-(neckDist / 0.09) * 0.6, 0.3)), HEAD]

  // The near wing, when raised: a blade from the shoulder, back and up, tapering to
  // feather tips
  if (wing > 0.08) {
    const root = [0.14, 0.8 + bob]
    const tip = [root[0] - Math.cos(wing) * 0.68, root[1] + Math.sin(wing) * 0.68]
    const [wingDist, along] = toSegment(u, v, root, tip)
    if (wingDist < 0.11 * (1 - along) + 0.035) return [along > 0.72 ? '=' : rampChar(0.85 - 0.3 * along), WING]
  }

  // Tail, then the white patch under it
  const tail = inEllipse(u, v, -0.52, 0.72 + bob, 0.15, 0.08)
  if (tail) return [rampChar(0.5 + 0.45 * shade(tail[0], tail[1])), HEAD]
  const under = inEllipse(u, v, -0.33, 0.52 + bob, 0.16, 0.1)
  if (under) return [rampChar(0.65 + 0.3 * shade(under[0], under[1])), WHITE]

  // Body, with the folded wing along its back a shade deeper and a pale breast in front
  const body = inEllipse(u, v, 0.02, 0.62 + bob, 0.5, 0.26)
  if (body) {
    const lit = shade(body[0], body[1])
    const folded = wing <= 0.08 && inEllipse(u, v, -0.08, 0.7 + bob, 0.36, 0.15)
    if (folded) return [folded[1] > -0.2 && Math.abs(folded[1] - 0.1) < 0.12 ? '=' : rampChar(0.5 + 0.4 * lit), WING]
    return [rampChar(0.52 + 0.42 * lit), body[0] > 0.45 ? BREAST : BODY]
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

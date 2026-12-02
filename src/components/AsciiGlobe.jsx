import { useEffect, useRef } from 'react'
import { TAU, TONES, buildPalette, drawCells, readAccent, smoothstep, starAt } from './asciiShared'
import { GOOSE_COLORS, GOOSE_STRIDE, gooseCell, goosePose } from './asciiGoose'
import { EARTH_COLORS, earthCell, earthColors, earthHalo, earthView } from './asciiEarth'
import { LANDMARK_COLORS, landmarkCell, placeLandmarks, toLandmark } from './asciiLandmarks'
import './AsciiGlobe.css'

// A slowly turning Earth drawn in characters, rising from the bottom of the panel
// like a horizon, under a sky of twinkling character stars. Each character cell
// is shaded like a lit 3D surface: the brighter the spot, the denser the character.
// Moving the cursor over the panel tips the globe a little. Its size and place depend
// only on the panel's size, not on the text over it.
//
// With geese > 0, that many geese walk in single file along the top of the globe,
// and the globe turns the other way under their feet at their walking speed, so
// they stay in place like walkers on a treadmill. Each goose keeps its own pace:
// now and then one presses ahead or drops back, then catches up.
//
// It can be played with. Drag the globe to spin it; let go mid-drag and it coasts,
// then settles back to its usual pace. The geese keep up: they run (and flap) when
// it spins fast, stop when it's held still and turn around when it spins the other
// way. Click a goose and it honks and hops, and another answers.
//
// Along the way they pass landmarks of places Waterloo students go on co-op
// (asciiLandmarks.js), each standing where it is on Earth: they rise over the right
// horizon, pass behind the geese and sink on the left, lit up if it's night there.
// Hover over one and its city's name shows (on a touch screen, tap it).

// The north pole leans away from the viewer, so the visible cap shows mid-latitudes
const POLE_LEAN = (40 * Math.PI) / 180
const TURN_SECONDS = 140
// Walking cycles (both legs) per second
const WALK_RATE = 0.8
// Between neighbouring geese's feet, in goose lengths
const SPACING = 1.6
// Closer than this to the goose ahead (in goose lengths), a goose slows down
const CLOSEST = 1.3
// Seconds for a fling to settle back to the usual pace
const SETTLE = 1.4
// The fastest pace the geese's legs follow, in multiples of the usual one
const MAX_PACE = 14
// A honk: the hop, then the word over the goose's head, in seconds
const HOP_TIME = 0.5
const HONK_TIME = 1.1
// A goose facing left is drawn mirrored, and so are these characters
const MIRROR = { '/': '\\', '\\': '/', '>': '<', '<': '>' }
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
// The Earth's surface colours (asciiEarth.js), then the geese's, then the landmarks'
// sit in the palette after the blues
const GOOSE_TONE = TONES + EARTH_COLORS
const LANDMARK_TONE = GOOSE_TONE + GOOSE_COLORS.length
// A landmark's name stays this long (ms) after the pointer leaves it, so it doesn't
// flicker at the edges; after a tap on a touch screen, longer
const LABEL_LINGER = 150
const TAP_LINGER = 1500
// Sunlight from the right and a little above, so night falls across the left end of
// the globe's visible top and its city lights show there
const SUN = (() => {
  const v = [0.82, 0.5, 0.28]
  const n = Math.hypot(...v)
  return v.map((c) => c / n)
})()
// px of air glowing beyond the edge
const HALO = 24

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x))
// How far to move toward a target in a step of dt seconds, for a time constant of tau
const ease = (dt, tau) => 1 - Math.exp(-dt / tau)

// Where the globe's turn starts on each page load: Hangzhou's Leifeng Pagoda just
// behind the goose, as in the share image
const START_SPIN = (132 * Math.PI) / 180

// The globe's turn and the geese, kept outside the component so a re-mount picks
// up where it left off. pace is the globe's speed in multiples of its usual one
// (negative: the other way).
const world = { spin: START_SPIN, pace: 1, geese: [] }
const gooseState = (i) => {
  if (!world.geese[i]) {
    world.geese[i] = {
      offset: 0, // how far it is from its place in the line, in goose lengths (+ = right)
      aim: 0, // where it's heading to be, in goose lengths ahead of its place
      nextAim: 0, // when it picks a new aim (ms)
      speed: 1, // its walking speed over the ground's, as a multiple
      phase: i * 1.9, // where it is in its stride
      run: 0,
      face: 1, // eases between 1 (facing right) and -1
      faceTo: 1,
      flap: 0,
      flapPhase: 0,
      honkAt: -Infinity,
      word: '',
    }
  }
  return world.geese[i]
}

const AsciiGlobe = ({ fontSize = 6.5, lineHeight = 1.1, fps = 30, geese = 0, className = '' }) => {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const font = `${fontSize}px ${MONO}`

    let width = 0
    let height = 0
    let cols = 0
    let rows = 0
    let cellW = 0
    let cellH = 0
    let palette = []
    let frame = 0
    let lastDraw = -Infinity
    let visible = true
    // Cursor nudge: where it wants to be and where it is now, each -0.5..0.5
    const nudge = { x: 0, y: 0, toX: 0, toY: 0 }
    const flock = Array.from({ length: geese }, (_, i) => gooseState(i))
    // A press on the globe or a goose: null, or the pointer and how it has moved
    let press = null
    // A goose that will answer a honk, and when
    let reply = null
    // Where each goose and landmark was last drawn, for finding the one under the pointer
    let placed = []
    let sites = []
    // Where the pointer is over the panel (panel px), or null when it's away
    let pointer = null
    // Each landmark's name: index → how far it has faded in (0..1) and until when it
    // stays (ms)
    const labels = new Map()
    const labelOf = (i) => {
      if (!labels.has(i)) labels.set(i, { shown: 0, until: -Infinity })
      return labels.get(i)
    }
    // The blue tones (for the stars), the Earth's colours, the geese's, the landmarks'
    const readColor = () => {
      const accent = readAccent() || '#87ceeb'
      const towards = /^#?[\da-f]{6}$/i.test(accent) ? accent : '#87ceeb'
      palette = [
        ...buildPalette(accent),
        ...earthColors(towards),
        ...GOOSE_COLORS,
        ...LANDMARK_COLORS,
      ]
    }
    readColor()

    // The globe's radius and centre, and a goose's length, all in px. With geese on
    // it, only the bottom 12% of the panel shows the globe; without, a deeper cap.
    const shape = () => {
      const R = Math.min(width * 0.78, height * 0.62)
      return {
        R,
        S: geese ? Math.max(30, Math.min(width * 0.13, height * 0.082)) : 0,
        cx: width / 2,
        cy: geese ? height * 0.88 + R : height + R * 0.4,
      }
    }
    // How fast the globe's top edge moves at its usual pace, px per second: with
    // geese, their walking speed
    const usualSpeed = ({ R, S }) =>
      geese ? S * GOOSE_STRIDE * WALK_RATE : ((TAU * R) / TURN_SECONDS) * Math.sin(POLE_LEAN)

    const honk = (i, word) => {
      flock[i].honkAt = performance.now()
      flock[i].word = word
    }

    // Move everything on by dt seconds
    const step = (dt, now) => {
      // Nothing to turn until the panel has a size (the first frame can come before it's measured)
      if (!(width > 0 && height > 0)) return
      const { R } = shape()
      const usual = usualSpeed(shape())
      if (press?.dragging) {
        // The pointer turns the globe itself, and how fast it moves sets the pace;
        // held still, the globe stops
        if (now - press.lastT > 50) press.speed *= 1 - ease(dt, 0.08)
        world.pace = clamp(press.speed / usual, -MAX_PACE, MAX_PACE)
      } else {
        world.pace += (1 - world.pace) * ease(dt, SETTLE)
        world.spin += (world.pace * usual * dt) / (R * Math.sin(POLE_LEAN))
      }
      // Kept to one turn, and reset if it ever stops being a number, so the globe can't vanish
      world.spin = Number.isFinite(world.spin) ? world.spin % TAU : 0
      if (!Number.isFinite(world.pace)) world.pace = 1

      const pace = Math.abs(world.pace)
      flock.forEach((g, i) => {
        // Face the way the ground runs, each turning at a slightly different moment
        const turnAt = 0.15 + 0.2 * i
        if (world.pace < -turnAt) g.faceTo = -1
        else if (world.pace > turnAt) g.faceTo = 1
        g.face += (g.faceTo - g.face) * ease(dt, 0.07)

        // Now and then pick a new place to be, a little ahead of its place or behind,
        // and walk a little faster or slower than the ground to get there
        if (now >= g.nextAim) {
          g.aim = (Math.random() - 0.5) * 0.7
          g.nextAim = now + 2500 + Math.random() * 4000
        }
        let want = 1 + clamp(1.6 * (g.aim - g.faceTo * g.offset), -0.45, 0.8)
        // ...but never walk into the goose ahead
        const ahead = flock[i + g.faceTo]
        if (ahead) {
          const gap = SPACING + g.faceTo * (ahead.offset - g.offset)
          if (gap < CLOSEST) want = Math.min(want, ahead.speed - 2 * (CLOSEST - gap))
        }
        g.speed += (want - g.speed) * ease(dt, 0.5)
        // It drifts only while the ground moves, and no faster than a stroll when it spins fast
        g.offset += g.faceTo * Math.min(pace, 1.2) * GOOSE_STRIDE * WALK_RATE * (g.speed - 1) * dt
        g.offset = clamp(g.offset, -0.5, 0.5)

        // Legs keep time with its speed over the ground, up to a run
        const stride = pace * g.speed
        g.phase += TAU * WALK_RATE * (stride <= 1 ? stride : Math.min(4, 1 + (stride - 1) * 0.5)) * dt
        g.run = smoothstep(1.3, 4, stride)
        // Wings flap at a run, and in a hop
        const since = (now - g.honkAt) / 1000
        const flapTo = Math.max(smoothstep(3, 6, stride), since >= 0 && since < HOP_TIME + 0.15 ? 1 : 0)
        g.flap += (flapTo - g.flap) * ease(dt, 0.1)
        g.flapPhase += TAU * 4 * dt
      })

      if (reply && now >= reply.at) {
        honk(reply.goose, 'honk')
        reply = null
      }

      // The landmark under the pointer (checked every frame, as the globe turns it away
      // from a still pointer) shows its name; a goose in front of it hides it
      if (pointer) {
        const over = gooseAt(pointer.x, pointer.y) < 0 ? landmarkAt(pointer.x, pointer.y) : -1
        if (over >= 0) {
          const label = labelOf(over)
          label.until = Math.max(label.until, now + LABEL_LINGER)
        }
      }
      labels.forEach((label) => {
        const on = now < label.until
        label.shown += ((on ? 1 : 0) - label.shown) * ease(dt, on ? 0.06 : 0.12)
      })
    }

    const draw = (now) => {
      if (!cols || !rows) return
      const { R, S, cx, cy } = shape()
      const spin = world.spin + (geese ? 0 : nudge.x * 0.9)
      const lean = POLE_LEAN + nudge.y * 0.25

      // Each goose: where its feet touch the globe's edge (lifted in a hop), its tilt
      // there, which way it faces, its pose
      placed = flock.map((g, i) => {
        const since = (now - g.honkAt) / 1000
        const hopT = since / HOP_TIME
        const hop = hopT >= 0 && hopT < 1 ? 0.3 * S * 4 * hopT * (1 - hopT) : 0
        const x = cx + ((i - (geese - 1) / 2) * SPACING + 0.3 + g.offset) * S
        const tilt = Math.asin(clamp((x - cx) / R, -1, 1))
        const cos = Math.cos(tilt)
        const sin = Math.sin(tilt)
        return {
          fx: x + hop * sin,
          fy: cy - R * cos - hop * cos,
          cos,
          sin,
          // Mirrored when facing left, and thin for a moment while turning round
          face: (g.face < 0 ? -1 : 1) * Math.max(0.12, Math.abs(g.face)),
          pose: goosePose(g.phase, {
            run: g.run,
            wing: g.flap * (0.25 + 0.95 * (0.5 + 0.5 * Math.sin(g.flapPhase))),
            beak: since >= 0 && since < 0.45 ? 1 : 0,
          }),
          since,
          word: g.word,
        }
      })
      // Sea, land, clouds and city lights turn with the globe; the clouds also drift
      const earth = earthView({ spin, lean, sun: SUN, seconds: now / 1000 })
      // The landmarks come by with the geese
      sites = geese ? placeLandmarks({ spin, lean, sun: SUN, R, S, cx, cy }) : []

      ctx.clearRect(0, 0, width, height)
      ctx.font = font
      ctx.textBaseline = 'top'
      drawCells(ctx, { cols, rows, cellH, palette }, (c, r) => {
        const px = (c + 0.5) * cellW
        const py = (r + 0.5) * cellH
        // Geese stand in front of everything
        for (const g of placed) {
          const X = px - g.fx
          const Y = g.fy - py
          if (Math.abs(X) > S * 1.6 || Y < -S * 0.2 || Y > S * 1.9) continue
          const hit = gooseCell((X * g.cos - Y * g.sin) / S / g.face, (X * g.sin + Y * g.cos) / S, g.pose)
          if (hit) return [g.face < 0 ? MIRROR[hit[0]] || hit[0] : hit[0], GOOSE_TONE + hit[1]]
        }
        const dx = (px - cx) / R
        const dy = (cy - py) / R
        const d2 = dx * dx + dy * dy
        // Landmarks stand behind the geese; one past the horizon shows only above it
        for (const s of sites) {
          if (px < s.minX || px > s.maxX || py < s.minY || py > s.maxY || (s.behind && d2 < 1)) continue
          const hit = landmarkCell(s, px, py, S, cellW, cellH, now / 1000)
          if (hit) return [hit[0], LANDMARK_TONE + hit[1]]
        }
        if (d2 < 1) {
          const hit = earthCell(c, r, dx, dy, d2, earth)
          return hit && [hit[0], TONES + hit[1]]
        }
        const edge = (Math.sqrt(d2) - 1) * R
        if (edge < HALO) {
          // The air just beyond the edge; no stars show through it
          const hit = earthHalo(c, r, dx, dy, edge, SUN)
          return hit && [hit[0], TONES + hit[1]]
        }
        return starAt(c, r, now / 1000)
      })

      // Honks: the word pops up over the goose's head, floats a little higher and fades
      ctx.textAlign = 'center'
      ctx.fillStyle = '#ffffff'
      for (const g of placed) {
        const t = g.since
        if (!(t >= 0 && t < HONK_TIME)) continue
        const u = (g.pose.head[0] + 0.05) * Math.sign(g.face)
        const v = g.pose.head[1] + 0.4 + 0.2 * t
        const pop = 1 + 0.3 * Math.max(0, 1 - t / 0.12)
        const size = Math.max(10, S * 0.16) * pop * (g.word === 'honk' ? 0.85 : 1)
        ctx.globalAlpha = Math.min(1, t / 0.06) * (1 - smoothstep(HONK_TIME * 0.55, HONK_TIME, t))
        ctx.font = `500 ${Math.round(size)}px "JetBrains Mono", ${MONO}`
        ctx.fillText(g.word, g.fx + (u * g.cos + v * g.sin) * S, g.fy - (v * g.cos - u * g.sin) * S)
      }
      // A hovered landmark's name, over its top, rising a little into place as it fades in
      for (const s of sites) {
        const shown = labels.get(s.i)?.shown ?? 0
        if (shown < 0.01) continue
        const lift = s.m.h * S * s.scale + S * (0.2 + 0.12 * shown)
        ctx.globalAlpha = smoothstep(0, 1, shown)
        ctx.font = `500 ${Math.round(Math.max(10, S * 0.15))}px "JetBrains Mono", ${MONO}`
        ctx.fillText(s.m.name, s.bx + s.ux * lift, s.by + s.uy * lift)
      }
      ctx.globalAlpha = 1
      ctx.textAlign = 'left'
    }

    // The clock everything runs on; with reduced motion, one still moment
    const clock = () => (reduceMotion ? 30000 : performance.now())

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
      draw(clock())
    }

    const tick = (now) => {
      frame = requestAnimationFrame(tick)
      if (!visible || document.hidden || now - lastDraw < 1000 / fps - 1) return
      const dt = Math.min(0.1, (now - lastDraw) / 1000)
      lastDraw = now
      nudge.x += (nudge.toX - nudge.x) * 0.05
      nudge.y += (nudge.toY - nudge.y) * 0.05
      step(dt, now)
      draw(now)
    }

    const onPointerMove = (event) => {
      const rect = canvas.getBoundingClientRect()
      const x = (event.clientX - rect.left) / rect.width
      const y = (event.clientY - rect.top) / rect.height
      const inside = x >= 0 && x <= 1 && y >= 0 && y <= 1
      nudge.toX = inside ? x - 0.5 : 0
      nudge.toY = inside ? y - 0.5 : 0
    }

    // What's under the pointer: a goose (its index, or -1), or the globe
    const toPanel = (event) => {
      const rect = canvas.getBoundingClientRect()
      return [event.clientX - rect.left, event.clientY - rect.top]
    }
    const gooseAt = (x, y) => {
      const { S } = shape()
      return placed.findIndex((g) => {
        const X = x - g.fx
        const Y = g.fy - y
        const u = (X * g.cos - Y * g.sin) / S
        const v = (X * g.sin + Y * g.cos) / S
        return Math.abs(u) < 0.75 && v > -0.1 && v < 1.6
      })
    }
    // A landmark under the pointer (its index, or -1): anywhere in its outline's box,
    // unless that part is hidden behind the globe
    const landmarkAt = (x, y) => {
      const { R, S, cx, cy } = shape()
      const inGlobe = Math.hypot(x - cx, y - cy) < R
      const site = sites.find((s) => {
        if (s.behind && inGlobe) return false
        const [u, v] = toLandmark(s, x, y, S)
        return Math.abs(u) < s.m.w / 2 && v > -0.1 && v < s.m.h
      })
      return site ? site.i : -1
    }
    const onGlobe = (x, y) => {
      const { R, cx, cy } = shape()
      return Math.hypot(x - cx, y - cy) < R + 10
    }
    // On the full-screen intro a click anywhere opens the site, so the globe waits until then
    const playable = () => !canvas.closest('.initial-load')
    // A goose can be clicked; a landmark is part of the globe and turns with it
    const showCursor = (event) => {
      const [x, y] = toPanel(event)
      canvas.style.cursor = !playable() ? ''
        : gooseAt(x, y) >= 0 ? 'pointer'
          : landmarkAt(x, y) >= 0 || onGlobe(x, y) ? 'grab' : ''
    }
    const track = (event) => {
      const [x, y] = toPanel(event)
      pointer = playable() ? { x, y } : null
    }
    // The pointer has gone. After a tap on a touch screen the name it was on stays a while.
    const onLeave = (event) => {
      if (event.pointerType !== 'mouse' && pointer && playable()) {
        const over = gooseAt(pointer.x, pointer.y) < 0 ? landmarkAt(pointer.x, pointer.y) : -1
        if (over >= 0) labelOf(over).until = performance.now() + TAP_LINGER
      }
      pointer = null
    }

    const onPress = (event) => {
      if (press || event.button !== 0 || !playable()) return
      track(event)
      const [x, y] = toPanel(event)
      const goose = gooseAt(x, y)
      if (goose < 0 && landmarkAt(x, y) < 0 && !onGlobe(x, y)) return
      event.preventDefault()
      canvas.setPointerCapture(event.pointerId)
      // Pressing the globe (or a landmark on it) catches it; pressing a goose waits to
      // see if it's a click or a drag
      press = {
        id: event.pointerId,
        startX: event.clientX,
        lastX: event.clientX,
        lastT: event.timeStamp,
        goose,
        dragging: goose < 0,
        // How fast the pointer moves the surface leftward, px per second
        speed: 0,
      }
      if (press.dragging) canvas.style.cursor = 'grabbing'
    }
    const onDrag = (event) => {
      track(event)
      if (!press || event.pointerId !== press.id) {
        showCursor(event)
        return
      }
      const dx = event.clientX - press.lastX
      const dt = Math.max(1, event.timeStamp - press.lastT) / 1000
      press.lastX = event.clientX
      press.lastT = event.timeStamp
      if (!press.dragging && Math.abs(event.clientX - press.startX) > 4) press.dragging = true
      if (!press.dragging) return
      // The surface follows the pointer
      const { R } = shape()
      if (!(R > 0)) return
      press.speed += (-dx / dt - press.speed) * ease(dt, 0.04)
      world.spin -= dx / (R * Math.sin(POLE_LEAN))
      canvas.style.cursor = 'grabbing'
    }
    const onRelease = (event) => {
      if (!press || event.pointerId !== press.id) return
      if (press.dragging) {
        // Let go while moving and it coasts on at that speed; the longer the pointer
        // paused before letting go, the less is left
        const paused = Math.max(0, event.timeStamp - press.lastT - 50)
        const speed = press.speed * Math.exp(-paused / 80)
        world.pace = clamp(speed / usualSpeed(shape()) || 0, -MAX_PACE, MAX_PACE)
      } else if (event.type === 'pointerup' && press.goose >= 0) {
        honk(press.goose, 'HONK!')
        // Another goose answers
        if (geese > 1) {
          const other = (press.goose + 1 + Math.floor(Math.random() * (geese - 1))) % geese
          reply = { goose: other, at: performance.now() + 380 }
        }
      }
      press = null
      // A lifted finger has left the screen
      if (event.pointerType !== 'mouse') onLeave(event)
      else showCursor(event)
    }

    const resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(canvas)
    const intersectionObserver = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting })
    intersectionObserver.observe(canvas)
    // The theme can change the accent colour
    const themeObserver = new MutationObserver(() => {
      readColor()
      draw(clock())
    })
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class'] })

    if (!reduceMotion) {
      window.addEventListener('pointermove', onPointerMove, { passive: true })
      canvas.addEventListener('pointerdown', onPress)
      canvas.addEventListener('pointermove', onDrag)
      canvas.addEventListener('pointerup', onRelease)
      canvas.addEventListener('pointercancel', onRelease)
      canvas.addEventListener('lostpointercapture', onRelease)
      canvas.addEventListener('pointerleave', onLeave)
      frame = requestAnimationFrame(tick)
    }

    return () => {
      cancelAnimationFrame(frame)
      resizeObserver.disconnect()
      intersectionObserver.disconnect()
      themeObserver.disconnect()
      window.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerdown', onPress)
      canvas.removeEventListener('pointermove', onDrag)
      canvas.removeEventListener('pointerup', onRelease)
      canvas.removeEventListener('pointercancel', onRelease)
      canvas.removeEventListener('lostpointercapture', onRelease)
      canvas.removeEventListener('pointerleave', onLeave)
    }
  }, [fontSize, lineHeight, fps, geese])

  return (
    <div className={`ascii-globe ${className}`} aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  )
}

export default AsciiGlobe

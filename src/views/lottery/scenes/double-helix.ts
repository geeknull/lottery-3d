import { H, W, clamp, lerp, pi, places, prizeLine, rand, sans, step, type Frame, type ScenePainter } from '../stage/art'

const { cos, sin, abs, min, floor } = Math
const rose = '#ff2666'
const ice = '#15e3fe'
const ink = '#0a0311'
const white = '#fff8f7'

// 在轴线两侧错开半周，正弦确定振幅，余弦决定前后遮挡和铭牌缩放。
function helix(base: number, phase: number, spin: number, hold: number, pulse: number) {
  return (t: number, side: number) => {
    const w = t * 6.1 + phase + side * pi + hold * 1.25
    const z = cos(w), scale = 1 + z * .15
    const radius = (187 + sin(t * 7 + phase * 2) * 23 + 36 * spin) * (1 - hold * .945) * (1 + pulse * 2.2)
    const x = 800 + t * 846 + sin(w) * 24 * (1 - hold)
    const y = base + radius * sin(w) - t * (92 + 100 * spin) * (1 - hold)
    return { x, y, z, scale, w }
  }
}

type Wave = ReturnType<typeof helix>
type Point = ReturnType<Wave>

function offset(p: Point, s: number) {
  return (11 + 18 * sin(p.w + .67) ** 2) * s + 3 * sin(p.w * 3 + s * 1.28)
}

const doubleHelix: ScenePainter = ({ c, alpha, glow, grad, layer, line, lettering }) => {
  let phase = -.55
  let previous = 0

  function background() {
    c.fillStyle = grad(0, 0, W, H, [[0, '#1a0612'], [.5, '#070619'], [1, '#000d1e']])
    c.fillRect(0, 0, W, H)
    glow(134, 560, 666, 531, '#dc0b57', .42)
    glow(1410, 344, 790, 674, '#1551ed', .46)
  }

  function lens(x: number, y: number, r: number, col: string, a: number) {
    glow(x, y, r * 3, r * 2, col, a * .65)
    glow(x, y, r * 4, r * .087, col, a)
    glow(x, y, r * .74, r * .73, '#fff3f8', a * .85)
  }

  function strands(wave: Wave, low: boolean) {
    const count = low ? 54 : 106, density = low ? 2 : 5
    const pieces = []
    for (let side = 0; side < 2; side++) {
      let a = wave(-1.06, side)
      for (let i = 1; i <= count; i++) {
        const b = wave(i / count * 2.12 - 1.06, side)
        pieces.push({ a, b, side, i })
        a = b
      }
    }
    pieces.sort((p, q) => p.a.z - q.a.z)
    c.lineCap = 'round'
    for (const { a, b, i, side } of pieces) {
      const shade = side ? ice : rose
      if (i % 4 === 0) glow(a.x, a.y, 186, 140, shade, .22 * a.scale)
      for (let l = -density; l <= density; l++) {
        const t = l / density, edge = abs(t) === 1
        const stroke = edge ? (side ? '#c1faff' : '#ffafe0') : (side ? '#52dfff85' : '#ff2774b3')
        line(a.x, a.y + offset(a, t), b.x, b.y + offset(b, t),
          l === 0 ? '#fffde8' : stroke, (l === 0 ? 4.2 : edge ? 1.7 : 3.1) * a.scale)
      }
      if (i % (low ? 7 : 13) === 0) lens(a.x, a.y, 14 * a.scale, shade, .97)
    }
  }

  function names(frame: Frame, wave: Wave) {
    if (!frame.population) return
    const lamps = []
    for (let side = 0; side < 2; side++) {
      const position = (phase + .55) * .88 + side * .55
      for (let i = 0; i < 16; i++) {
        const t = (i + position % 1) / 7.1 - 1.125
        const slot = (floor(position) + 15 - i) * 2 + side
        lamps.push({ ...wave(t, side), side, slot })
      }
    }
    lamps.sort((a, b) => a.z - b.z)
    for (const { x, y, z, scale, side, slot } of lamps) {
      const fill = side ? '#8cffff' : '#ff9ab8', near = .5 + z * .5
      alpha(.33 + near * .67, () => {
        c.translate(x, y)
        c.scale(scale, scale)
        c.rotate(-.14 + .09 * sin(slot))
        c.fillStyle = near > .79 ? fill : side ? '#071936' : '#351031'
        c.strokeStyle = fill
        c.lineWidth = 1.8
        c.beginPath()
        c.roundRect(-52, -23, 104, 46, 6)
        c.fill()
        c.stroke()
        lettering(frame.person(slot).name, 0, 1, 24, near > .79 ? ink : white, sans, 700, 1, 'center', 95)
      })
    }
  }

  function spectrum(frame: Frame, wave: Wave, bars: CanvasGradient, base: number, hold: number, pulse: number) {
    const volume = frame.spin * (.81 + .19 * sin(phase * 2))
    glow(800, base, 630, 116, '#7429fc', .36)
    for (let i = 0; i < 147; i++) {
      const t = i / 73 - 1, x = 800 + 810 * t
      const amp = 16 + 156 * abs(sin(12 * t + phase) + .51 * sin(26 * t - phase * .76) + .42 * sin(i)) * (.27 + rand(i + 40) * .78)
      const h = (.17 + volume * .57 + hold * .47) * amp * (1 - pulse) + (1 + t * t * 7) * pulse * 15 * (.43 + rand(i))
      alpha(.17 + .3 * hold + .46 * pulse, () => line(x, base - h, x, base + h, bars, 5))
      if (i % (frame.low ? 4 : 2) !== 0 || hold === 1) continue
      const p = wave(t, 0), q = wave(t, 1)
      const col = grad(p.x, p.y, q.x, q.y, [[0, '#ff959bbf'], [.28, '#ee7fe36a'], [.5, '#dad7ff23'], [.8, '#9e9aff68'], [1, '#76ffffbc']])
      alpha(1 - hold, () => line(p.x, p.y, q.x, q.y, col, 1.6))
    }
    alpha(1 - pulse, () => strands(wave, frame.low))
    alpha(1 - hold, () => names(frame, wave))
    for (let i = 0; i < (frame.low ? 84 : 308); i++) {
      const x = W * rand(3 * i + 1), y = base + (rand(3 * i) - .5) * 915
      if (pulse > .1 && y < 683 && x > 173 && x < 1427) continue
      const color = x < 800 ? '#ff8b939c' : '#92feff9c'
      line(x, y, x + sin(3 * i) * (2 + 22 * volume), y - cos(3 * i) * (3 + 32 * volume), color, .35 + rand(i + 78) * 1.4)
    }
    if (pulse === 0) return
    const flash = sin(pi * pulse)
    glow(800, base, 1149, 40, '#f9d0ff', flash)
    glow(800, base, 731, 472, '#d261f1', flash * .62)
    lens(800, base, 230, '#ffcdef', flash)
    alpha(pulse, () => {
      glow(800, base, 903, 23, '#ffa8ef', .59)
      line(0, base, W, base, bars, 3)
      lens(211, base, 47, rose, .9)
      lens(1389, base, 47, ice, .9)
      for (let i = 0; i < 9; i++) {
        const y = base + (1 + i * 2.1) ** 2 * .68
        line(0, y, W, y, '#fdb1ff2b', 1.3)
      }
    })
  }

  function present(frame: Frame, bars: CanvasGradient) {
    const { reveal, winners } = frame
    const solo = winners.length === 1
    const tint = grad(0, 316, W, 560, [[0, '#ff5086'], [.29, '#ffb3cb'], [.5, '#ffffff'], [.73, '#b3eaff'], [1, ice]])
    alpha(step(.49, .84, reveal), () => {
      lettering(prizeLine(frame), 800, 158, 56, white, sans, 650, 3, 'center', 1310)
      if (solo) lettering('恭 喜 获 奖', 800, 622, 40, '#faf0ff', sans, 500, 10, 'center', 870)
    })
    winners.forEach(({ label }, i) => {
      const { x, y, cols, rows } = places(winners.length, i)
      const progress = step(.48 + i * .009, .87 + i * .009, reveal)
      const width = solo ? 1180 : min(513, 1440 / cols), height = rows === 3 ? 139 : 188
      const px = 800 + x * width, py = (solo ? 417 : 440 + y * height) + 120 * (1 - progress)
      alpha(progress, () => {
        glow(px, py, width * .62, height, x > 0 ? ice : rose, .14)
        lettering(label, px, py, solo ? 215 : min(width * .24, height * .53), tint, sans, 800, solo ? 22 : 5, 'center', width * .93)
        if (!solo) line(px - width * .34, py + height * .34, px + width * .34, py + height * .34, bars, 3)
      })
    })
  }

  return frame => {
    const { elapsed, spin, reveal, gift, title, count, winners } = frame
    const dt = clamp((elapsed - previous) / 100) * .1
    previous = elapsed
    const hold = step(.02, .35, reveal), pulse = step(.28, .65, reveal)
    phase += dt * (.24 + spin * 3.92) * (1 - hold)
    const base = lerp(599, 453, spin) + 268 * pulse
    const bars = grad(0, 0, W, 0, [[0, rose], [.35, '#ef3dba'], [.5, '#fff6fe'], [.64, '#a389ff'], [1, ice]])
    layer('sound', background)
    spectrum(frame, helix(base, phase, spin, hold, pulse), bars, base, hold, pulse)
    alpha(1 - step(0, .6, spin), () => {
      glow(800, 169, 696, 292, ink, .99)
      lettering(title, 800, 179, 148, white, sans, 850, 13, 'center', 1130)
      lettering((gift ? gift + '   /   ' : '') + count + ' 位', 800, 292, 42, '#ffd3ee', sans, 550, 3, 'center', 840)
    })
    alpha(step(.64, 1, spin) * (1 - hold), () => {
      glow(800, 125, 526, 115, ink, .94)
      lettering(title + '  /  ' + count + ' 位', 800, 128, 56, white, sans, 720, 4, 'center', 872)
    })
    if (winners.length && winners.length <= 12) present(frame, bars)
  }
}

export default doubleHelix

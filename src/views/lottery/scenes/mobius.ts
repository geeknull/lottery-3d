import { H, W, clamp, pi, places, prizeLine, sans, step, tau, type Frame, type ScenePainter } from '../stage/art'

const { sin, cos, abs, max, min, hypot } = Math
const blue = '#375dec'
const ink = '#101628'
const band = 132
const capacity = 29

// 中心线绕满一周时，横截面只旋转半周，两侧边缘自然首尾相接。
function projection(phase: number, pitch: number) {
  const tilt = sin(pitch), lift = cos(pitch)
  return (t: number, v: number) => {
    const twist = t * .5 + phase
    const x = (478 + v * cos(twist)) * cos(t)
    const y = (456 + v * cos(twist)) * sin(t)
    const z = v * sin(twist) + 49 * sin(t * 2 + .72)
    const depth = y * tilt + z * lift
    const scale = 1850 / (1850 - depth)
    return { x: 1.08 * x * scale, y: (y * lift - z * tilt) * scale, z: depth, scale }
  }
}

type Project = ReturnType<typeof projection>
type Point = ReturnType<Project>
interface Face {
  a: Point
  b: Point
  z: number
  t: number
}

// 在边缘转向背面或被前方带面覆盖时隐藏整张名牌，避免从缝中露出半个字。
function covered(p: Point, patches: Face[]) {
  return patches.some(({ a, b, z }) => {
    if (z < p.z + 92) return false
    const dx = b.x - a.x, dy = b.y - a.y
    const u = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / max(1, dx * dx + dy * dy))
    return hypot(a.x + u * dx - p.x, a.y + u * dy - p.y) < 35
  })
}

function sheen(hue: number, brightness: number) {
  return 'hsl(' + hue + ' 96% ' + max(22, min(96, brightness)) + '%)'
}

const mobius: ScenePainter = ({ c, glow, grad, line, lettering, alpha, layer }) => {
  let turns = 0
  let previous = 0

  function background() {
    c.fillStyle = grad(0, 0, 1320, 960, [[0, '#f3f9ff'], [.48, '#e1f0ff'], [.84, '#eae8ff'], [1, '#fff3fe']])
    c.fillRect(0, 0, W, H)
    glow(1230, 192, 658, 490, '#b2d6ff', .88)
  }

  function drawFace({ a, b, t }: Face, project: Project, dt: number, phase: number, low: boolean) {
    const a2 = project(t + dt, -band), b2 = project(t + dt, band)
    // 色带沿投影后横截面法线插值，避免转折处出现斜向接缝。
    const nx = b.x - a.x, ny = b.y - a.y
    const tx = a2.x - a.x + b2.x - b.x, ty = a2.y - a.y + b2.y - b.y
    const slope = (tx * nx + ty * ny) / max(.001, tx * tx + ty * ty)
    const key = t + phase * 2, direction = cos(t / 2 + phase)
    const spec = (.5 + .5 * cos(t * 5 + turns * tau)) ** 8
    const lum = 48 + 18 * sin(key * 2 - .53) + spec * 18 + 9 * sin(key * 4)
    const hue = 221 + 34 * sin(key) + 18 * cos(key * 3)
    const mix = grad(a.x, a.y, b.x - tx * slope, b.y - ty * slope, [
      [0, '#fdfdff'], [.02, sheen(hue - 28 * direction, lum + 28)],
      [.06, sheen(hue + 44 * direction, lum + 9)], [.19, sheen(hue + 12 * direction, lum + 19)],
      [.46, sheen(hue, lum)], [.65, sheen(hue - 9 * direction, lum - 8)],
      [.84, sheen(hue - 25 * direction, lum + 12)], [.975, sheen(hue - 46 * direction, lum + 28)],
      [1, '#fafefe'],
    ])
    c.beginPath()
    c.moveTo(a.x, a.y)
    c.lineTo(a2.x, a2.y)
    c.lineTo(b2.x, b2.y)
    c.lineTo(b.x, b.y)
    c.closePath()
    c.fillStyle = mix
    c.fill()
    c.strokeStyle = mix
    c.lineWidth = .74
    c.stroke()
    for (const side of [-1, 1]) {
      for (const edge of low ? [6, 78] : [1, 6, 13, 78]) {
        const offset = (band - edge) * side
        const p = project(t, offset), q = project(t + dt, offset)
        line(p.x, p.y, q.x, q.y, edge === 6 ? '#2e3fcc99' : '#efffff8c', edge === 1 ? 2.2 : 1.2)
      }
    }
  }

  function drawLabels(frame: Frame, project: Project, faces: Face[]) {
    if (!frame.population) return
    for (let i = 0; i < capacity; i++) {
      const lap = i / capacity + turns * .8 + .018
      const t = tau * lap
      const p = project(t, 0), q = project(t + .02, 0)
      const a = project(t, -band), b = project(t, band)
      const dx = q.x - p.x, dy = q.y - p.y
      const nx = b.x - a.x, ny = b.y - a.y
      const length = hypot(dx, dy), width = hypot(nx, ny)
      const openness = abs(nx * dy - ny * dx) / max(.01, width * length)
      if (length < 4.4 || width < 49 || openness < .43 || covered(p, faces)) continue
      c.save()
      c.translate(p.x, p.y)
      c.rotate(Math.atan2(dy, dx) + (dx < 0 ? pi : 0))
      c.scale(min(length / 10, p.scale), min(width / 212, p.scale) * openness)
      c.fillStyle = '#132478a8'
      c.strokeStyle = '#f5fdffbe'
      c.lineWidth = 1.2
      c.beginPath()
      c.roundRect(-44, -19, 88, 38, 8)
      c.fill()
      c.stroke()
      const slot = i + (frame.population > capacity ? Math.floor(lap) * capacity : 0)
      lettering(frame.person(slot).name, 0, 1, 23, '#ffffff', sans, 600, 0, 'center', 81)
      c.restore()
    }
  }

  function ribbon(frame: Frame) {
    const enter = step(.04, .63, frame.reveal)
    const pivot = 1050 - 250 * frame.spin
    const scale = .786 + .14 * frame.spin + 1.08 * enter
    glow(pivot, 773, 612, 92, '#5674dd', .46 * (1 - enter))
    c.save()
    c.translate(pivot, 409 - 25 * frame.spin + enter * 36)
    c.scale(scale, scale)
    c.rotate(-.28 + .13 * sin(turns * tau) - .23 * enter)
    const phase = .62 + turns * pi
    const project = projection(phase, 1.03 + .15 * sin(turns * tau) + .12 * enter)
    const parts = frame.low ? 108 : 208, dt = tau / parts
    const faces = Array.from({ length: parts }, (_, index) => {
      const t = index * dt
      return { t, a: project(t, -band), b: project(t, band), z: project(t, 0).z }
    })
    faces.sort((a, b) => a.z - b.z)
    for (const face of faces) drawFace(face, project, dt * 1.08, phase, frame.low)
    alpha(1 - enter, () => drawLabels(frame, project, faces))
    c.restore()
    glow(800, 415, 860, 528, '#fbffff', sin(pi * enter) * .72)
    alpha(step(.3, .67, frame.reveal) * .57, () => {
      c.fillStyle = '#eaf0ff'
      c.fillRect(0, 0, W, H)
    })
  }

  function plaques(frame: Frame) {
    const { winners, reveal, gift, title } = frame
    const solo = winners.length === 1
    const prism = grad(0, 0, 1450, 640, [[0, '#3b50ff'], [.31, '#3cbdff'], [.53, '#2c50e7'], [.72, '#5940dc'], [1, '#ec81c4']])
    if (!solo) alpha(step(.43, .72, reveal), () => {
      lettering(prizeLine(frame), 800, 149, 62, ink, sans, 650, 2, 'center', 1330)
    })
    winners.forEach(({ label }, i) => {
      const { x, y, rows, cols } = places(winners.length, i)
      const dx = min(520, 1480 / cols), dy = rows === 3 ? 187 : 252
      const w = solo ? 955 : .86 * dx, h = solo ? 548 : .75 * dy
      const progress = step(.43 + i * .01, .84 + i * .01, reveal)
      alpha(progress, () => {
        c.translate(789 + x * dx, (solo ? 440 : 491 + y * dy) + 77 * (1 - progress))
        c.scale(.86 + .14 * progress, .86 + .14 * progress)
        const pearl = grad(-w / 2, -h / 2, w / 2, h / 2, [[0, '#fcfeff'], [.64, '#eef4ff'], [1, '#bccfff']])
        for (let j = 5; j >= 0; j--) {
          c.fillStyle = j ? prism : pearl
          c.beginPath()
          c.roundRect(-w / 2 + j * 4, -h / 2 + j * 4, w, h, h * .21)
          c.fill()
          c.strokeStyle = '#ffffffbc'
          c.lineWidth = 1.9
          c.stroke()
        }
        if (solo) {
          lettering(title, 0, -h * .32, 54, blue, sans, 600, 3, 'center', w * .85)
          lettering(gift || '恭喜获奖', 0, h * .31, 53, ink, sans, 600, 4, 'center', w * .85)
        }
        lettering(label, 0, 0, solo ? 179 : min(102, w / 3.8, h * .5), ink, sans, 750, solo ? 12 : 3, 'center', w * .89)
      })
    })
  }

  return frame => {
    const { title, gift, event, count, spin, reveal, elapsed } = frame
    const dt = clamp((elapsed - previous) / 100) * .1
    previous = elapsed
    turns += dt * (.04 + .64 * spin) * (1 - step(0, .58, reveal))
    layer('mist', background)
    ribbon(frame)
    alpha(1 - step(0, .47, spin), () => {
      lettering(event, 79, 286, 42, blue, sans, 650, 1, 'left', 435)
      lettering(title, 69, 433, 155, ink, sans, 800, 0, 'left', 457)
      lettering((gift ? gift + '  ·  ' : '') + count + ' 位', 79, 578, 43, ink, sans, 550, 1, 'left', 442)
    })
    alpha(step(.72, 1, spin) * (1 - step(0, .24, reveal)), () => {
      glow(800, 390, 322, 124, '#f7fbff', .96)
      lettering(title + '  ·  ' + count + ' 位', 800, 390, 49, ink, sans, 650, 1, 'center', 412)
    })
    if (frame.winners.length > 0 && frame.winners.length <= 12) plaques(frame)
  }
}

export default mobius

import { H, W, clamp, pi, places, prizeLine, sans, step, tau, type Frame, type ScenePainter } from '../stage/art'

const { sin, cos, abs, min, hypot, floor } = Math
const blue = '#314eda'
const ink = '#101b49'

// 中心线的前后两段只在屏幕上交叉。沿切线的法平面转半圈，走完一周正好交换带子的两边。
export function mobiusSection(t: number, sway: number) {
  const s = sin(t), k = cos(t)
  const lift = 236 + 10 * sway
  const dx = 610 * k * (.72 + .84 * s * s), dy = -2 * lift * cos(2 * t), dz = -304 * s
  const speed = hypot(dx, dy)
  const angle = t / 2 + .76 - .49 * k + (.49 + .18 * sway) * s
  const normal = cos(angle), along = -sin(angle) * dz / hypot(speed, dz)
  const scale = 1 + .14 * k
  const width = 92 * scale / speed
  return {
    x: 610 * s * (.72 + .28 * s * s), y: -lift * sin(2 * t), z: 304 * k,
    vx: width * (-dy * normal + dx * along), vy: width * (dx * normal + dy * along),
    dx, dy, normal, scale,
  }
}

type Section = ReturnType<typeof mobiusSection>

const mobius: ScenePainter = ({ c, glow, grad, lettering, alpha, layer, star }) => {
  let turns = 0, previous = 0

  function background() {
    c.fillStyle = grad(0, 0, 1460, 960, [[0, '#d1eaff'], [.36, '#f5fcff'], [.8, '#ecebff'], [1, '#ffeffc']])
    c.fillRect(0, 0, W, H)
    glow(1290, 132, 619, 450, '#bcd6ff', .93)
    glow(323, 678, 610, 461, '#b0e9ff', .8)
    glow(800, 455, 832, 463, '#ffffff', .97)
    glow(805, 801, 721, 89, '#576cce', .39)
  }

  function strip(points: Section[], a: number, b: number, color: string | CanvasGradient) {
    c.beginPath()
    for (const p of points) c.lineTo(p.x + a * p.vx, p.y + a * p.vy)
    for (let i = points.length - 1; i >= 0; i--) {
      const p = points[i]!
      c.lineTo(p.x + b * p.vx, p.y + b * p.vy)
    }
    c.closePath()
    c.fillStyle = color
    c.fill()
  }

  function surface(points: Section[], front: boolean, low: boolean) {
    const silk = front
      ? grad(-518, 0, 517, 0, [[0, '#526dff'], [.084, '#41e4ff'], [.16, '#3788ff'], [.36, '#1234cd'],
        [.53, '#2755ff'], [.66, '#9674ff'], [.8, '#eeb6ff'], [.88, '#9d89ff'], [1, '#28bbff']])
      : grad(-518, 0, 517, 0, [[0, '#526dff'], [.12, '#9783ff'], [.33, '#2439be'], [.47, '#071249'],
        [.58, '#141578'], [.78, '#773dee'], [.92, '#47e9ff'], [1, '#28bbff']])
    strip(points, -1, 1, silk)
    // 整段绘制细丝，让高光在转弯处连续，避免逐块着色形成接缝。
    const n = low ? 8 : 17
    // 右端的正反边交换，接合处两道反光需同色、同宽。
    const reflection = grad(-610, 0, 515, 0, [[0, '#defeff'], [.5, '#a0faff'], [1, '#caf7ff']])
    const opposite = grad(300, 0, 515, 0, [[0, '#edd4ffa6'], [1, '#caf7ff']])
    for (let i = 0; i < n; i++) {
      const u = i / n
      const v = .13 + u * .86
      alpha(u * 3.1 / n, () => {
        strip(points, 1, v, reflection)
        strip(points, -1, -v, opposite)
      })
    }
    // 反光沿切线扫过正面，留出背面交叉处的投影。
    if (front) {
      const x = 274 * sin(turns * tau + .6)
      const shine = grad(x - 154, -89, x + 154, 89, [
        [0, '#e2fdff00'], [.4, '#94f0ff26'], [.57, '#feffff88'], [1, '#a4dcff00'],
      ])
      strip(points, -1, 1, shine)
    }
    const glint = grad(-610, -221, 610, 254, [[0, '#ffb0f9'], [.24, '#f8feff'], [.51, '#a3faff'], [.78, '#ffffff'], [1, '#ffb8ec']])
    for (const side of [-1, 1]) {
      strip(points, side * .99, side * 1.014, '#5264b5')
      strip(points, side * .948, side, glint)
      strip(points, side * .77, side * .782, '#f5ffff90')
      if (!low) strip(points, side * .882, side * .904, '#f5ffffaa')
    }
  }

  function labels(frame: Frame, front: boolean, sway: number) {
    const slots = min(20, frame.population)
    // 剩余人数很少时让名牌留在前段，避免一起转到不可见的背面。
    const few = slots <= 4
    for (let i = 0; i < slots; i++) {
      const lap = turns + (i + .47) / slots
      const t = few ? (i - (slots - 1) / 2) * .39 + .19 * sway : lap * tau + pi
      const p = mobiusSection(t, sway)
      if ((p.z >= 0) !== front) continue
      const open = step(.33, .66, abs(p.normal)) * step(.05, .28, abs(p.z / 304))
      // 名牌穿过背面交叉点时整张淡出，避免遮住前面的丝带。
      const visible = front ? open : open * step(132, 204, abs(p.x))
      alpha(visible, () => {
        c.translate(p.x, p.y)
        c.rotate(Math.atan(p.dy / p.dx))
        c.scale(p.scale, p.scale)
        c.beginPath()
        c.roundRect(-49, -22, 98, 44, 12)
        c.fillStyle = '#081969a6'
        c.fill()
        c.strokeStyle = '#ffffff9e'
        c.lineWidth = 1.4
        c.stroke()
        const slot = few ? i : i - floor(lap) * slots
        lettering(frame.person(slot).name, 0, 1, 28, '#ffffff', sans, 650, 1, 'center', 87)
      })
    }
  }

  function ribbon(frame: Frame, open: number) {
    const sway = sin(turns * tau)
    const n = frame.low ? 66 : 135
    for (const front of [false, true]) {
      // 前后两段在转弯处重叠约两个像素，消除抗锯齿的透底细线。
      const start = front ? 1.5 * pi - .004 : pi / 2
      const points = Array.from({ length: n + 1 }, (_, i) => mobiusSection(start + (front ? pi + .008 : pi) * i / n, sway))
      surface(points, front, frame.low)
      for (let j = 0; j < 6; j++) {
        const t = (turns + j / 3) * tau
        if ((cos(t) >= 0) !== front) continue
        const p = mobiusSection(t, sway)
        const x = p.x + p.vx, y = p.y + p.vy
        glow(x, y, 96, 58, '#edffff', .94)
        star(x, y, 16 + 7 * sin(t * 3))
      }
      alpha(1 - open, () => labels(frame, front, sway))
    }
  }

  function result(frame: Frame) {
    const { winners, reveal } = frame
    const solo = winners.length === 1
    if (!winners.length || winners.length > 12) return
    alpha(step(.36, .64, reveal), () => {
      lettering(prizeLine(frame), 800, 142, 57, blue, sans, 650, 4, 'center', 1250)
      if (solo) lettering('恭喜获奖', 800, 713, 46, blue, sans, 650, 13)
    })
    winners.forEach(({ label, name }, i) => {
      const { x, y, rows, cols } = places(winners.length, i)
      const dx = min(529, 1492 / cols), dy = rows === 3 ? 186 : 238
      const w = solo ? 1100 : .9 * dx, h = solo ? 325 : .78 * dy
      const progress = step(.33 + i * .017, .78 + i * .017, reveal)
      alpha(progress, () => {
        c.translate(800 + x * dx, (solo ? 445 : 493 + y * dy) + 75 * (1 - progress))
        c.beginPath()
        c.roundRect(-w / 2, -h / 2, w, h, h * .23)
        c.fillStyle = grad(-w / 2, -h / 2, w / 2, h / 2, [[0, '#ffffff'], [.7, '#f8fcffed'], [1, '#d6e6ff']])
        c.fill()
        c.strokeStyle = '#ffffff'
        c.lineWidth = 4
        c.stroke()
        const tag = label.slice(name.length)
        const size = solo ? 195 : min(103, w / 3.7, h * .52)
        lettering(name, 0, tag ? -h * .14 : 1, size, ink, sans, 750, solo ? 14 : 3, 'center', w * .91)
        if (tag) lettering(tag, 0, h * .29, h * .21, blue, sans, 600, 0, 'center', w * .91)
      })
    })
  }

  return frame => {
    const { title, gift, event, count, spin, reveal, elapsed } = frame
    const dt = clamp((elapsed - previous) / 100) * .1
    previous = elapsed
    const open = step(.04, .58, reveal)
    turns += dt * (.029 + .32 * spin) * (1 - open)
    layer('mist', background)
    alpha(1 - .68 * open, () => {
      c.translate(800, 445)
      const size = .96 + .09 * spin + .54 * open
      c.scale(size, size)
      c.rotate(-.052 + .03 * sin(turns * tau) - open * .2)
      ribbon(frame, open)
    })
    alpha(1 - step(0, .26, reveal), () => {
      lettering(event, 419, 420, 29, blue, sans, 600, 3, 'center', 228)
      lettering(title, 419, 488, 69, ink, sans, 800, 1, 'center', 237)
      lettering(gift || '本轮抽取', 1181, 377, 29, blue, sans, 600, 3, 'center', 230)
      lettering(count + ' 位', 1181, 449, 71, ink, sans, 750, 0, 'center', 240)
    })
    glow(800, 430, 914, 560, '#ffffff', sin(pi * open))
    result(frame)
  }
}

export default mobius

import { clamp, H, lerp, pi, places, prizeLine, rand, sans, step, tau, W, type Frame, type ScenePainter } from '../stage/art'

const { cos, floor, hypot, max, min, sin } = Math
const colors = ['#ff4d5e', '#ffb300', '#12b5a2', '#3f7cff', '#ff7fbd', '#8a5cf6']
const night = '#2b1650', cream = '#fff8ea', red = '#f0402f', deep = '#b3221b'
const dome = { x: 1080, y: 346, r: 262 }, size = 41

interface Ball { x: number; y: number; px: number; py: number; a: number; hue: string }

// 扭蛋机。舱内扭蛋按简单的碰撞规则滚动，只作展示，不参与抽取。
const capsule: ScenePainter = ({ c, alpha, glow, grad, dot, layer, lettering }) => {
  let last = 0, knob = 0, run = 0
  const balls: Ball[] = Array.from({ length: 22 }, (_, i) => {
    const x = (rand(i) - .5) * 300, y = 130 - floor(i / 6) * 74
    return { x, y, px: x, py: y, a: (rand(i + 40) - .5) * 1.4, hue: colors[i % colors.length] }
  })

  function advance(dt: number, stir: number, seed: number) {
    const limit = dome.r - size - 9, floorY = 176 - size
    for (const [i, b] of balls.entries()) {
      let vx = (b.x - b.px) * .985, vy = (b.y - b.py) * .985
      vy += 1500 * dt * dt
      if (stir) {
        // 舱底送风，把扭蛋沿右侧托起再落下。
        const lift = clamp((b.y + 40) / 200)
        vx += (-b.y * 7 + (rand(seed + i) - .5) * 2600) * stir * dt * dt
        vy -= lift * (4300 + rand(seed * 3 + i) * 2600) * stir * dt * dt
      }
      const speed = hypot(vx, vy), cap = 1300 * dt
      if (speed > cap) { vx *= cap / speed; vy *= cap / speed }
      b.px = b.x
      b.py = b.y
      b.x += vx
      b.y += vy
      b.a += vx / size
    }
    for (let k = 0; k < 5; k++) {
      for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
        const p = balls[i], q = balls[j]
        const dx = q.x - p.x, dy = q.y - p.y, d = hypot(dx, dy) || 1
        const push = (size * 2 - d) / 2
        if (push <= 0) continue
        p.x -= dx / d * push
        p.y -= dy / d * push
        q.x += dx / d * push
        q.y += dy / d * push
      }
      for (const b of balls) {
        const d = hypot(b.x, b.y)
        if (d > limit) { b.x *= limit / d; b.y *= limit / d }
        if (b.y > floorY) b.y = floorY
      }
    }
  }
  // 预先落稳，首帧和缩略图直接显示堆好的扭蛋。
  for (let i = 0; i < 200; i++) advance(1 / 60, 0, i)
  for (const b of balls) { b.px = b.x; b.py = b.y; b.a = (b.a % 1) * .7 }

  function rays() {
    c.fillStyle = '#ffc629'
    c.fillRect(0, 0, W, H)
    c.fillStyle = '#ffd44f'
    for (let i = 0; i < 24; i += 2) {
      const a = i * pi / 12, b = a + pi / 12
      c.beginPath()
      c.moveTo(800, 420)
      c.lineTo(800 + 1300 * cos(a), 420 + 1300 * sin(a))
      c.lineTo(800 + 1300 * cos(b), 420 + 1300 * sin(b))
      c.fill()
    }
    glow(800, 420, 760, 560, '#fff3c4', .8)
    for (let y = 0; y < 12; y++) for (let x = 0; x < 46; x++) {
      const r = 9 * (y / 12) ** 1.3
      dot(x * 36 + (y % 2) * 18, 640 + y * 25, r, '#ff9d1f')
    }
    c.fillStyle = '#ff8a14'
    c.fillRect(0, 812, W, 88)
    c.fillStyle = '#ffa233'
    c.fillRect(0, 812, W, 9)
  }

  function shell(x: number, y: number, r: number, hue: string, turn: number, text: string) {
    c.save()
    c.translate(x, y)
    c.rotate(turn)
    c.beginPath()
    c.arc(0, 0, r, 0, tau)
    c.fillStyle = '#fffdf6'
    c.fill()
    c.beginPath()
    c.arc(0, 0, r, .14, pi - .14)
    c.fillStyle = hue
    c.fill()
    c.beginPath()
    c.arc(0, 0, r, pi + .14, -.14)
    c.fillStyle = hue + '5c'
    c.fill()
    if (text) lettering(text, 0, 1, r * .5, night, sans, 800, 0, 'center', r * 1.62)
    c.restore()
    c.beginPath()
    c.arc(x, y, r, 0, tau)
    c.lineWidth = r * .055
    c.strokeStyle = '#2b165033'
    c.stroke()
    c.beginPath()
    c.arc(x, y, r * .76, pi * 1.12, pi * 1.42)
    c.lineWidth = r * .1
    c.lineCap = 'round'
    c.strokeStyle = '#ffffffd9'
    c.stroke()
    c.lineCap = 'butt'
  }

  function machine(f: Frame) {
    const { x, y, r } = dome
    c.save()
    c.translate(x, y)
    // 落影
    c.save()
    c.scale(1, .1)
    glow(0, 4720, 380, 380, '#7a2b00', .7)
    c.restore()
    // 玻璃舱
    dot(0, 0, r, '#e9fbff')
    glow(-60, -90, r, r, '#ffffff', .9)
    c.save()
    c.beginPath()
    c.arc(0, 0, r - 5, 0, tau)
    c.clip()
    balls.forEach((b, i) => {
      const who = f.population ? f.person(i + floor(run) * balls.length).name : ''
      shell(b.x, b.y, size, b.hue, b.a, Array.from(who).length > 6 ? who.slice(0, 6) : who)
    })
    c.restore()
    c.beginPath()
    c.arc(0, 0, r - 4, 0, tau)
    c.lineWidth = 9
    c.strokeStyle = '#ffffffd0'
    c.stroke()
    c.beginPath()
    c.arc(0, 0, r - 30, pi * 1.08, pi * 1.4)
    c.lineWidth = 17
    c.lineCap = 'round'
    c.strokeStyle = '#ffffffb8'
    c.stroke()
    c.beginPath()
    c.arc(0, 0, r - 30, pi * 1.46, pi * 1.5)
    c.stroke()
    c.lineCap = 'butt'
    // 机身
    c.fillStyle = grad(-240, 0, 240, 0, [[0, deep], [.16, red], [.55, '#ff6a4c'], [.86, red], [1, deep]])
    c.beginPath()
    c.moveTo(-196, 190)
    c.lineTo(196, 190)
    c.lineTo(240, 452)
    c.quadraticCurveTo(240, 470, 222, 470)
    c.lineTo(-222, 470)
    c.quadraticCurveTo(-240, 470, -240, 452)
    c.closePath()
    c.fill()
    // 顶盖与箍圈
    c.fillStyle = grad(-120, 0, 120, 0, [[0, deep], [.4, '#ff6a4c'], [1, deep]])
    c.beginPath()
    c.moveTo(-124, -226)
    c.quadraticCurveTo(0, -318, 124, -226)
    c.closePath()
    c.fill()
    dot(0, -284, 19, '#ffd34d')
    c.fillStyle = cream
    c.beginPath()
    c.roundRect(-216, 180, 432, 28, 14)
    c.fill()
    // 旋钮
    dot(-82, 318, 73, cream)
    dot(-82, 318, 59, '#ffd34d')
    c.save()
    c.translate(-82, 318)
    c.rotate(knob)
    c.fillStyle = deep
    c.beginPath()
    c.roundRect(-51, -14, 102, 28, 14)
    c.fill()
    c.restore()
    // 出口
    c.fillStyle = cream
    c.beginPath()
    c.roundRect(34, 244, 152, 150, 20)
    c.fill()
    c.fillStyle = grad(0, 256, 0, 384, [[0, '#4b0d14'], [1, '#8b1c1c']])
    c.beginPath()
    c.roundRect(46, 256, 128, 126, 13)
    c.fill()
    lettering(f.count ? '本轮 ' + f.count + ' 颗' : '已售罄', 0, 431, 29, cream, sans, 800, 4)
    c.restore()
  }

  function pitch(f: Frame) {
    const moving = f.phase === 'spinning' && f.population > 0
    const solid = (text: string, x: number, y: number, s: number, width: number, gap = 0) => {
      c.lineJoin = 'round'
      c.font = '900 ' + s + 'px ' + sans
      c.textAlign = 'left'
      c.textBaseline = 'middle'
      c.letterSpacing = gap + 'px'
      c.strokeStyle = night
      c.lineWidth = s * .16
      c.strokeText(text, x + s * .035, y + s * .05, width)
      c.fillStyle = cream
      c.fillText(text, x, y, width)
      c.letterSpacing = '0px'
    }
    const tag = moving ? prizeLine(f) : f.event
    c.font = '700 34px ' + sans
    c.letterSpacing = '2px'
    const wide = min(490, c.measureText(tag).width)
    c.letterSpacing = '0px'
    c.fillStyle = night
    c.beginPath()
    c.roundRect(128, 214, wide + 70, 62, 31)
    c.fill()
    lettering(tag, 164, 246, 34, '#ffd34d', sans, 700, 2, 'left', 490)
    solid(moving ? f.person(floor(run * 3)).name : f.title || f.event, 122, 400, moving ? 150 : 158, 620, 4)
    lettering(f.count ? (moving ? '正在摇匀……' : '转一下，开出 ' + f.count + ' 位幸运儿') : '本轮已结束', 128, 536, 42, night, sans, 700, 1, 'left', 620)
  }

  // 打开的扭蛋：下半碗托住名签，上盖翻到一旁。
  function opened(x: number, y: number, w: number, h: number, hue: string, p: number, tilt: number) {
    const r = h * .74
    const lid = step(.35, .8, p)
    c.save()
    c.translate(x, y)
    c.beginPath()
    c.ellipse(0, h * .5, w * .56, r * (w > 600 ? 1.05 : .86), 0, 0, pi)
    c.fillStyle = hue
    c.fill()
    c.beginPath()
    c.ellipse(-w * .3, h * .62, w * .12, r * .3, .5, pi * .5, pi)
    c.lineWidth = h * .05
    c.strokeStyle = '#ffffff70'
    c.stroke()
    c.save()
    c.translate(lerp(0, w * .4, lid), lerp(h * .3, -h * .56, lid))
    c.rotate(tilt * lid)
    c.beginPath()
    c.ellipse(0, 0, w * lerp(.56, .26, lid), r * lerp(.9, .55, lid), 0, pi, 0)
    c.closePath()
    c.fillStyle = hue + 'a6'
    c.fill()
    c.lineWidth = h * .03
    c.strokeStyle = '#ffffffb0'
    c.stroke()
    c.restore()
    c.restore()
  }

  function prizes(f: Frame) {
    const n = f.winners.length
    if (!n || n > 12) return
    const { reveal } = f
    const solo = n === 1, dense = n > 10
    alpha(step(.2, .4, reveal), () => {
      c.lineJoin = 'round'
      c.font = '900 ' + (dense ? 60 : 76) + 'px ' + sans
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.letterSpacing = '6px'
      c.strokeStyle = night
      c.lineWidth = 13
      const y = dense ? 70 : solo ? 130 : 118
      c.strokeText(prizeLine(f), 803, y + 4, 1200)
      c.fillStyle = cream
      c.fillText(prizeLine(f), 800, y, 1200)
      c.letterSpacing = '0px'
    })
    f.winners.forEach(({ name, label }, i) => {
      const { x, y, rows, cols } = places(n, i)
      const hue = colors[(i * 5 + floor(i / 5)) % colors.length]
      const dx = min(470, 1430 / cols), dy = rows === 3 ? 218 : 262
      const w = solo ? 900 : dx - 46, h = solo ? 272 : min(rows === 3 ? 90 : 112, w * .44)
      const tx = 800 + x * dx, ty = (solo ? 430 : rows === 3 ? 462 : 440) + y * dy
      const begin = .12 + i * .3 / max(4, n)
      const fly = step(begin, begin + .32, reveal), open = clamp((reveal - begin - .26) / .34)
      if (fly <= 0) return
      // 从出口落下，弹起后沿弧线飞到各自位置。
      const px = lerp(dome.x + 110, tx, fly), py = lerp(dome.y + 330, ty, fly) - sin(fly * pi) * 210
      if (open <= .04) {
        shell(px, py, lerp(44, solo ? 210 : h * .95, fly), hue, (1 - fly) * 7, '')
        return
      }
      opened(tx, ty, w, h, hue, open, .5 + rand(i) * .3)
      const card = step(.2, .7, open)
      const cw = w * lerp(.3, 1, card), ch = h * lerp(.3, 1, card)
      c.save()
      c.translate(tx, ty + (1 - card) * h * .3)
      c.rotate((rand(i + 5) - .5) * (solo ? .03 : .07))
      c.shadowColor = '#6a2b0055'
      c.shadowBlur = 16
      c.shadowOffsetY = 7
      c.fillStyle = '#fffdf7'
      c.beginPath()
      c.roundRect(-cw / 2, -ch / 2, cw, ch, solo ? 32 : 17)
      c.fill()
      c.shadowColor = 'transparent'
      alpha(step(.5, .8, open), () => {
        const tag = label.slice(name.length)
        const s = min(solo ? (tag ? 144 : 178) : h * .62, w * .84 / max(3, Array.from(name).length))
        lettering(name, 0, tag ? -h * .13 : h * .02, s, night, sans, 900, solo ? 10 : 2, 'center', w * .88)
        if (tag) lettering(tag.trim(), 0, h * .3, solo ? 46 : 25, '#7a5da8', sans, 700, 0, 'center', w * .88)
      })
      c.restore()
    })
    const burst = step(.36, .95, reveal)
    for (let i = 0; i < (f.low ? 70 : 150); i++) {
      const a = rand(i) * tau, d = (260 + rand(i + 60) * 760) * burst
      const x = 800 + cos(a) * d, y = 420 + sin(a) * d * .74 + burst * burst * 90
      // 定格后名签周围不留纸屑，避免遮住姓名。
      const clear = Math.abs(x - 800) < 740 && y > 40 && y < 800 ? 1 - step(.5, .85, burst) : 1
      if (!clear) continue
      c.save()
      c.translate(x, y)
      c.rotate(rand(i + 7) * 6 + burst * 4)
      c.globalAlpha = min(1, burst * 5) * clear
      c.fillStyle = i % 7 ? colors[i % colors.length] : '#fff'
      if (i % 3) c.fillRect(-6, -9, 12, 18)
      else { c.beginPath(); c.arc(0, 0, 8, 0, tau); c.fill() }
      c.restore()
    }
  }

  return f => {
    const dt = clamp((f.elapsed - last) / 100) * .1
    last = f.elapsed
    const calm = 1 - step(0, .16, f.reveal)
    const stir = f.phase === 'idle' ? 0 : f.spin * calm
    run += dt * (.02 + 4.2 * stir)
    knob += dt * 9 * stir
    if (dt > 0 && f.reveal < .5) {
      const steps = max(1, Math.ceil(dt * 90))
      for (let i = 0; i < steps; i++) advance(dt / steps, stir, floor(f.elapsed) + i)
    }
    layer('rays', rays)
    const leave = step(.14, .46, f.reveal)
    if (leave < 1) {
      c.save()
      const shake = f.reveal ? sin(f.reveal * 260) * 9 * calm : stir * sin(f.elapsed / 34) * 3
      c.translate(shake, leave * 880)
      machine(f)
      c.restore()
      alpha(1 - step(0, .18, f.reveal), () => pitch(f))
    }
    prizes(f)
  }
}

export default capsule

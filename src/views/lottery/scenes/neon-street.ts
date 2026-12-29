import { clamp, H, lerp, pi, places, prizeLine, rand, sans, step, tau, W, type Frame, type ScenePainter } from '../stage/art'

const { abs, floor, max, min, sin } = Math
const pink = '#ff3d8b', cyan = '#27e3ff', amber = '#ffb02e', red = '#ff4a3d', lime = '#7dff8a', violet = '#a779ff'
const hues = [pink, cyan, amber, lime, red, violet]
const road = 642

// 两侧招牌按纵深排布，离街心越近越小。
const signs = Array.from({ length: 14 }, (_, i) => {
  const side = i % 2 ? 1 : -1
  const z = floor(i / 2) / 6.4
  const near = 1 - z
  return {
    side, z,
    x: 800 + side * lerp(716, 262, z ** .72),
    y: lerp(300, 440, z) + (rand(i + 3) - .5) * 120 * near,
    w: lerp(112, 38, z), h: lerp(400, 150, z) * (.82 + rand(i + 9) * .26),
    hue: hues[(i * 5 + 1) % hues.length], seed: i,
  }
}).reverse()

// 启辉器跳几下才稳定点亮。
function strike(p: number) {
  if (p <= .08) return 0
  if (p < .14) return .9
  if (p < .27) return .08
  if (p < .32) return .7
  if (p < .44) return .12
  if (p < .5) return 1
  if (p < .55) return .5
  return 1
}

const neonStreet: ScenePainter = ({ c, alpha, glow, grad, dot, line, layer, lettering }) => {
  let last = 0, run = 0
  const mirror = document.createElement('canvas')
  mirror.width = 200
  mirror.height = 40
  const mirrored = mirror.getContext('2d')
  if (mirrored) mirrored.imageSmoothingQuality = 'high'

  function facade(side: number) {
    for (let i = 0; i < 6; i++) {
      const z = i / 6, z2 = (i + 1) / 6
      const x = 800 + side * lerp(800, 190, z ** .8), xx = 800 + side * lerp(800, 190, z2 ** .8)
      const roof = lerp(-60, 250, z) + rand(i * 7 + side + 3) * 60
      c.fillStyle = grad(0, roof, 0, road, [[0, '#0c0a1c'], [.6, '#171031'], [1, '#2a1541']])
      c.beginPath()
      c.moveTo(x, roof)
      c.lineTo(xx, roof + 34 * (1 - z))
      c.lineTo(xx, road + 2)
      c.lineTo(x, road + 2)
      c.fill()
      const cols = 5, floors = 12
      for (let a = 0; a < cols; a++) for (let b = 0; b < floors; b++) {
        const seed = i * 97 + a * 13 + b * 5 + (side + 1) * 311
        if (rand(seed) < .5) continue
        const wx = lerp(x, xx, (a + .3) / cols), wy = lerp(roof + 26, road - 80, b / floors)
        const lit = rand(seed + 1)
        c.fillStyle = lit > .78 ? '#ffd38a' : lit > .6 ? '#7fd3ff' : '#2b2350'
        c.globalAlpha = lit > .6 ? .62 : .85
        c.fillRect(wx, wy, abs(xx - x) / cols * .42, lerp(20, 9, z))
        c.globalAlpha = 1
      }
    }
  }

  function street() {
    c.fillStyle = grad(0, 0, 0, road, [[0, '#05040f'], [.55, '#1c0f38'], [1, '#6b1f62']])
    c.fillRect(0, 0, W, H)
    glow(800, 560, 560, 330, '#ff4b9a', .55)
    glow(800, 600, 260, 150, '#ffc07a', .6)
    for (let i = 0; i < 20; i++) {
      const x = 592 + i * 21, h = 60 + rand(i) * 190
      c.fillStyle = i % 2 ? '#1a1030' : '#221338'
      c.fillRect(x, 600 - h, 23, h + 44)
      for (let j = 0; j < h / 14; j++) if (rand(i * 17 + j) > .55) {
        c.fillStyle = '#ffce8a88'
        c.fillRect(x + 4 + rand(j) * 9, 606 - h + j * 14, 4, 5)
      }
    }
    facade(-1)
    facade(1)
    // 横跨街道的电线与灯串
    for (let i = 0; i < 7; i++) {
      const y = 70 + i * 52, w = 760 - i * 92
      c.beginPath()
      c.moveTo(800 - w, y)
      c.quadraticCurveTo(800 + sin(i) * 80, y + 74 - i * 5, 800 + w, y + 14 * sin(i * 3))
      c.strokeStyle = '#05030c'
      c.lineWidth = 3 - i * .3
      c.stroke()
    }
    c.fillStyle = grad(0, road - 6, 0, H, [[0, '#2a1238'], [.4, '#120a20'], [1, '#07050d']])
    c.fillRect(0, road - 6, W, H - road + 6)
  }

  // 灯管文字：外圈光晕叠加，管芯接近白色，断电时只剩灰色玻璃管。
  function tube(text: string, x: number, y: number, size: number, hue: string, power: number, width = W, gap = 0) {
    c.save()
    c.font = '700 ' + size + 'px ' + sans
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.lineJoin = 'round'
    if (gap) c.letterSpacing = gap + 'px'
    const base = c.globalAlpha
    if (power < .95) {
      c.globalAlpha = base * .75
      c.fillStyle = '#4b4560'
      c.fillText(text, x, y, width)
    }
    if (power > .02) {
      c.globalAlpha = base * power
      c.globalCompositeOperation = 'lighter'
      c.strokeStyle = hue + '1c'
      c.lineWidth = size * .42
      c.strokeText(text, x, y, width)
      c.strokeStyle = hue + '3d'
      c.lineWidth = size * .2
      c.strokeText(text, x, y, width)
      c.globalCompositeOperation = 'source-over'
      c.strokeStyle = hue
      c.lineWidth = size * .07
      c.strokeText(text, x, y, width)
      c.fillStyle = '#fffaf6'
      c.fillText(text, x, y, width)
    }
    c.restore()
  }

  function frame(x: number, y: number, w: number, h: number, r: number, hue: string, power: number, thick: number) {
    c.beginPath()
    c.roundRect(x, y, w, h, r)
    c.lineWidth = thick
    c.strokeStyle = '#4b4560'
    c.stroke()
    if (power < .02) return
    c.save()
    c.globalAlpha *= power
    c.globalCompositeOperation = 'lighter'
    for (const [k, a] of [[5, '22'], [2.6, '55']] as const) {
      c.lineWidth = thick * k
      c.strokeStyle = hue + a
      c.stroke()
    }
    c.globalCompositeOperation = 'source-over'
    c.lineWidth = thick
    c.strokeStyle = hue
    c.stroke()
    c.lineWidth = thick * .34
    c.strokeStyle = '#fff'
    c.stroke()
    c.restore()
  }

  function sideSigns(f: Frame, dim: number) {
    const t = f.elapsed / 1000
    for (const s of signs) {
      const flick = sin(t * (3 + s.seed) + s.seed * 9) > .985 ? .35 : 1
      const beat = f.spin ? .72 + .28 * sin(run * 5 + s.z * 9) : 1
      const power = dim * flick * beat
      const slot = floor(run * (1.6 + s.z) + s.seed * 1.7)
      const who = f.population ? f.person(slot * 5 + s.seed).name : f.event
      const chars = Array.from(who)
      c.save()
      c.translate(s.x, s.y)
      c.transform(1, -s.side * .13 * (1 - s.z), 0, 1, 0, 0)
      glow(0, 0, s.w * 2.3, s.h * .82, s.hue, .34 * power)
      c.fillStyle = '#0b0817e8'
      c.fillRect(-s.w / 2, -s.h / 2, s.w, s.h)
      line(s.side * s.w / 2, -s.h * .3, s.side * (s.w / 2 + 26 * (1 - s.z)), -s.h * .3, '#05030a', 5)
      frame(-s.w / 2 + 5, -s.h / 2 + 5, s.w - 10, s.h - 10, 9, s.hue, power, max(2, s.w * .034))
      if (chars.length <= 5) {
        const size = min(s.w * .64, s.h * .8 / max(2, chars.length))
        chars.forEach((ch, i) => tube(ch, 0, (i - (chars.length - 1) / 2) * size * 1.16, size, s.hue, power))
      } else {
        c.rotate(pi / 2)
        tube(who, 0, 0, s.w * .5, s.hue, power, s.h * .84)
      }
      c.restore()
    }
  }

  // 街心主招牌：待机显示奖项，转动时滚动姓名，灯珠沿边框追逐。
  function marquee(f: Frame, power: number) {
    if (power < .01) return
    const moving = f.phase === 'spinning' && f.spin > .4 && f.population > 0
    const x = 430, y = 176, w = 740, h = 306
    alpha(.94, () => {
      c.fillStyle = '#0a0716'
      c.beginPath()
      c.roundRect(x, y, w, h, 26)
      c.fill()
    })
    for (const dx of [-250, 250]) line(800 + dx, -10, 800 + dx, y, '#05030a', 8)
    glow(800, y + h / 2, 600, 300, moving ? cyan : pink, .3 * power)
    frame(x + 12, y + 12, w - 24, h - 24, 18, pink, power, 6)
    const beads = 64
    for (let i = 0; i < beads; i++) {
      const u = i / beads * (2 * (w + h))
      const [bx, by] = u < w ? [x + u, y] : u < w + h ? [x + w, y + u - w] : u < 2 * w + h ? [x + 2 * w + h - u, y + h] : [x, y + 2 * (w + h) - u]
      const on = (i - floor(run * 14)) % 4 === 0 || !f.spin && i % 2 === floor(f.elapsed / 420) % 2
      dot(bx, by, 5, on ? '#fff3cf' : '#6b4a2c')
      if (on) glow(bx, by, 20, 20, amber, .8 * power)
    }
    lettering(moving ? prizeLine(f) : f.event, 800, y + 66, 34, '#ffd9ec', sans, 600, 6, 'center', 640)
    if (moving) tube(f.person(floor(run * 3)).name, 800, y + 168, 128, cyan, power, 660, 6)
    else tube(f.title || f.event, 800, y + 160, 118, pink, power, 660, 8)
    lettering(f.count ? (moving ? '即将点亮 ' : '今夜点亮 ') + f.count + ' 位' : '本轮已结束', 800, y + 254, 32, '#aef4ff', sans, 500, 4)
  }

  function winners(f: Frame) {
    const n = f.winners.length
    if (!n || n > 12) return
    const { reveal } = f
    const solo = n === 1
    const at = (i: number) => clamp((reveal - .28 - i * .42 / max(3, n)) / .3)
    const title = strike(clamp((reveal - .18) / .26))
    tube(prizeLine(f), 800, solo ? 140 : n > 10 ? 78 : 112, solo ? 74 : 60, amber, title, 1200, 8)
    f.winners.forEach(({ name, label }, i) => {
      const { x, y, rows, cols } = places(n, i)
      const hue = hues[(i * 5 + floor(i / 5)) % hues.length]
      const dx = min(500, 1480 / cols), dy = rows === 3 ? 158 : 190
      const w = solo ? 1080 : dx - 28, h = solo ? 320 : rows === 1 ? 200 : dy - 32
      const px = 800 + x * dx, py = (solo ? 388 : rows === 3 ? 338 : 356) + y * dy
      const power = strike(at(i))
      const tag = label.slice(name.length)
      alpha(step(.16, .26, reveal), () => {
        c.fillStyle = '#0a0716f0'
        c.beginPath()
        c.roundRect(px - w / 2, py - h / 2, w, h, solo ? 30 : 16)
        c.fill()
        glow(px, py, w * .78, h * .95, hue, .42 * power)
        frame(px - w / 2 + 9, py - h / 2 + 9, w - 18, h - 18, solo ? 22 : 11, hue, power, solo ? 8 : 4)
        const size = min(solo ? (tag ? 150 : 186) : h * .5, w * .82 / max(3, Array.from(name).length))
        tube(name, px, py - (tag ? h * .11 : 0), size, hue, power, w * .84, solo ? 12 : 2)
        if (tag) alpha(power, () => lettering(tag.trim(), px, py + h * .28, solo ? 46 : 25, '#fff1da', sans, 600, 0, 'center', w * .84))
      })
    })
  }

  // 湿路面取上方画面缩小后倒置放大，插值自然形成拖长的倒影。
  function wetRoad(f: Frame) {
    const depth = H - road
    if (mirrored) {
      const s = c.canvas.width / W
      mirrored.drawImage(c.canvas, 0, 150 * s, W * s, (road - 156) * s, 0, 0, 200, 40)
      const bands = f.low ? 10 : 20
      c.save()
      c.imageSmoothingQuality = 'high'
      for (let i = 0; i < bands; i++) {
        const u = i / bands
        const shift = sin(i * 1.9 + f.elapsed / 620) * (2 + 11 * u)
        c.save()
        c.beginPath()
        c.rect(0, road + u * depth, W, depth / bands + .6)
        c.clip()
        c.globalAlpha = .85 * (1 - u * .5)
        c.translate(shift, road + depth * 1.12)
        c.scale(1, -1)
        c.drawImage(mirror, -16, 0, W + 32, depth * 1.12)
        c.restore()
      }
      c.restore()
    }
    c.fillStyle = grad(0, road, 0, H, [[0, '#08051200'], [.5, '#08051266'], [1, '#050309d0']])
    c.fillRect(0, road, W, depth)
  }

  function walkers(f: Frame) {
    const list: [number, number, string][] = [[150, 1.2, red], [318, .9, violet], [1290, .94, cyan], [1466, 1.24, amber]]
    list.forEach(([x, s, hue], i) => {
      const bob = sin(f.elapsed / 380 + i * 2) * 1.6
      c.save()
      c.translate(x, 884 + bob)
      c.scale(s, s)
      c.fillStyle = '#06040c'
      c.beginPath()
      c.roundRect(-22, -112, 44, 74, 15)
      c.roundRect(-17, -48, 14, 58, 5)
      c.roundRect(4, -48, 14, 58, 5)
      c.fill()
      dot(0, -126, 14, '#06040c')
      line(13, -84, 13, -176, '#06040c', 3)
      c.beginPath()
      c.moveTo(-64, -146)
      c.quadraticCurveTo(12, -232, 88, -146)
      c.quadraticCurveTo(50, -160, 12, -146)
      c.quadraticCurveTo(-26, -160, -64, -146)
      c.fillStyle = grad(0, -200, 0, -146, [[0, hue], [1, '#140a20']])
      c.fill()
      c.restore()
    })
  }

  return f => {
    const dt = clamp((f.elapsed - last) / 100) * .1
    last = f.elapsed
    run += dt * (.12 + 4.4 * f.spin) * (1 - step(0, .12, f.reveal))
    // 停抽后整条街先断电，再逐块点亮中奖招牌。
    const blackout = f.reveal ? 1 - .93 * step(0, .07, f.reveal) + .4 * step(.62, 1, f.reveal) : 1
    layer('street', street)
    if (blackout < 1) {
      c.fillStyle = '#04030a'
      c.globalAlpha = (1 - blackout) * .8
      c.fillRect(0, 0, W, H)
      c.globalAlpha = 1
    }
    sideSigns(f, f.reveal ? blackout * .55 : blackout)
    marquee(f, 1 - step(0, .1, f.reveal))
    winners(f)
    wetRoad(f)
    walkers(f)
    const t = f.elapsed / 1000
    c.beginPath()
    for (let i = 0; i < (f.low ? 80 : 190); i++) {
      const speed = 620 + rand(i) * 520
      const y = (rand(i + 90) * (H + 60) + t * speed) % (H + 60) - 40
      const x = (rand(i + 300) * (W + 120) - y * .1) - 20
      c.moveTo(x, y)
      c.lineTo(x - 3.4, y + 22 + rand(i + 5) * 22)
    }
    c.strokeStyle = '#cfe6ff3d'
    c.lineWidth = 1.3
    c.stroke()
    if (!f.low) for (let i = 0; i < 26; i++) {
      const age = (t * 1.6 + rand(i)) % 1
      const x = rand(i + floor(t * 1.6 + rand(i)) * 31) * W, y = road + 40 + rand(i + 71) * 200
      c.beginPath()
      c.ellipse(x, y, 4 + age * 22, 1.5 + age * 6, 0, 0, tau)
      c.strokeStyle = '#d7ecff'
      c.globalAlpha = .28 * (1 - age)
      c.lineWidth = 1.2
      c.stroke()
      c.globalAlpha = 1
    }
  }
}

export default neonStreet

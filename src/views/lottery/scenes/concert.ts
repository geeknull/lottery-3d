import { W, H, pi, tau, clamp, rand, step, places, prizeLine, sans, type ScenePainter, type Frame } from '../stage/art'

const { sin, cos, min, floor, abs, max } = Math
const snow = '#fff9eb', gold = '#ffb445', flare = '#ff4d26', teal = '#53eff3'
const sides = [-1, 1]

// 演唱会的灯光按舞台时钟编排，所有滚动姓名只作展示。
const concert: ScenePainter = ({ c, alpha, grad, line, glow, dot, layer, lettering, star }) => {
  let beat = 0, last = 0, track = 0

  function truss(x: number, y: number, endX: number, endY: number, h: number) {
    c.save()
    c.translate(x, y)
    c.rotate(Math.atan2(endY - y, endX - x))
    const length = Math.hypot(endY - y, endX - x)
    const n = Math.round(length / h)
    line(0, 0, length, 0, '#080a17b3', h)
    for (const k of sides) {
      line(0, k * h / 2, length, k * h / 2, '#0c0b17', 6)
      line(0, k * h / 2 - 1, length, k * h / 2 - 1, '#a9c9cc88', 1)
    }
    for (let j = 0; j < n; j++) {
      const a = (j % 2 - .5) * h
      line(j * length / n, a, (j + 1) * length / n, -a, '#151321', 5)
      line(j * length / n, a - 2, (j + 1) * length / n, -a - 2, '#8baeb699', 1.8)
    }
    c.restore()
  }

  function arena() {
    c.fillStyle = grad(0, 0, 0, 680, [[0, '#021126'], [.43, '#0a3553'], [.71, '#9f344a'], [.87, '#ff8146'], [1, '#080a1c']])
    c.fillRect(0, 0, W, H)
    glow(800, 426, 843, 685, '#ff4329', .88)
    for (let i = 0; i < 500; i++) {
      const x = rand(i * 3) * W, y = rand(i * 3 + 1) * 465
      dot(x, y, .3 + rand(i * 3 + 2) * 1.3, i % 7 ? '#abeafa66' : '#fff3cc')
    }
    for (const s of sides) {
      for (let j = 0; j < 3; j++) {
        truss(800 + s * (450 + j * 102), 660, 800 + s * (450 + j * 102), 132 + 47 * j, 23)
      }
      truss(800 + s * 397, 131, 800 + s * 701, 277, 26)
      // 成组悬挂的线阵音箱
      for (let i = 0; i < 12; i++) {
        const x = 800 + s * (660 + i * i * .11)
        c.fillStyle = '#080912'
        c.fillRect(x - 28, 282 + i * 19, 56, 18)
        line(x - 20, 284 + i * 19, x + 20, 284 + i * 19, '#5f5362', 1.3)
      }
      for (let k = 0; k < 7; k++) {
        const x = 800 + s * (454 + k * 28)
        const top = 205 + k * 29
        c.fillStyle = '#070b1d'
        c.fillRect(x - 12, top, 24, 570 - top)
        c.fillStyle = grad(x, top, x, 576, [[0, '#071023'], [.51, '#5d1335'], [1, '#ff5720']])
        c.fillRect(x - 9, top + 5, 18, 565 - top)
      }
    }
    truss(350, 128, 1250, 128, 29)
    truss(115, 574, 1485, 574, 20)
    c.fillStyle = '#130d1f'
    c.fillRect(157, 558, 1286, 92)
    for (let j = 0; j < 3; j++) line(135 - j * 33, 587 + j * 15, 1465 + j * 33, 587 + j * 15, j % 2 ? '#e5432c' : '#ffc263', 3)
    // 远处观众席，点光源沿看台抬高。
    for (let i = 0; i < 4800; i++) {
      const x = rand(i + 204) * W
      const y = 623 + 257 * rand(i * 7) - 88 * ((x - 800) / 800) ** 6
      dot(x, y + 9, 5 + rand(i) * 7, '#080817')
      if (i % 4 === 0) dot(x, y, rand(23 + i) * 2.3, [gold, '#ffe5d1', '#6ee3ee'][i % 3])
    }
    for (let i = 0; i < 160; i++) {
      const x = W * rand(i * 9 + 446), y = 708 + rand(i * 11) * 139
      const r = 8 + (y - 705) * .11
      dot(x, y, r, '#050512')
      line(x, y + r * 2, x, 920, '#050512', r * 4)
      if (i % 4 === 0) {
        const hand = x + sin(i) * r * 3.6
        line(x, y + r * 3, hand, y - r * 2, '#050512', r * .83)
        dot(hand, y - r * 2, .54 * r, '#050512')
      }
    }
  }

  function lamp(x: number, y: number, r: number, color: string) {
    glow(x, y, r * 5, r * 4, color, .8)
    glow(x, y, r * 10, r * .44, color, .62)
    dot(x, y, r * .53, snow)
  }

  // 光锥向远端张开，横向的雾化边缘与中心亮束分别绘制。
  function beam(x: number, y: number, angle: number, spread: number, color: string, power: number) {
    alpha(power, () => {
      c.translate(x, y)
      c.rotate(angle)
      const ray = grad(0, 0, 0, -920, [[0, '#fffbea'], [.1, color], [.41, color + '7a'], [1, color + '00']])
      for (const size of [1, .71, .33]) {
        c.beginPath()
        c.moveTo(-5, 0)
        c.lineTo(-spread * size, -920)
        c.lineTo(spread * size, -920)
        c.lineTo(5, 0)
        c.closePath()
        c.fillStyle = ray
        c.fill()
      }
    })
  }

  function lights(pulse: number, reveal: number) {
    c.save()
    c.globalCompositeOperation = 'lighter'
    for (const s of sides) {
      for (let i = 0; i < 5; i++) {
        const x = 800 + s * (235 + i * 83)
        const a = s * ((i - 1.45) * .32 + .18 * sin(beat * .29 + i * .6))
        beam(x, 158 + max(0, i - 2) * 46, a, 126, i % 2 ? '#ff9d51' : teal, .24 + pulse * .11)
      }
      for (let i = 0; i < 4; i++) {
        const x = 800 + s * (460 + i * 58)
        const a = s * ((i - 1) * .36 + sin(beat * .32 + i * .67) * .35)
        beam(x, 581, a, 111, i % 2 ? '#ff8b34' : teal, .26 + pulse * .13)
        lamp(x, 581, 12 + 6 * pulse, i % 2 ? gold : teal)
      }
      for (let j = 0; j < 7; j++) {
        const x = 800 + s * (454 + j * 28)
        const h = (331 - j * 29) * (.52 + .45 * sin(beat + j * .65)) * (1 - reveal)
        c.fillStyle = grad(0, 548 - h, 0, 567, [[0, snow], [.12, '#ffac36'], [1, '#d9180b']])
        for (let y = 566; y > 548 - h; y -= 10) c.fillRect(x - 8, y, 16, 6)
      }
    }
    c.restore()
    for (let i = -9; i <= 9; i++) {
      lamp(800 + i * 48, 147, 6 + 6 * (.5 + .5 * cos(i * .64 - beat)), i % 3 ? gold : teal)
    }
  }

  function marquee(f: Frame) {
    c.fillStyle = '#120a21e8'
    c.fillRect(300, 509, 1000, 58)
    const fixed = f.population < 8
    const slots = min(f.population, 8)
    const offset = fixed ? 0 : track * .5
    for (let i = 0; i < slots; i++) {
      const x = 800 + (i - (slots - 1) / 2 - offset % 1) * (slots === 7 ? 118 : 136)
      const index = floor(offset) + i
      const visible = fixed ? 1 : step(0, 84, 420 - abs(x - 800))
      alpha(visible, () => lettering(f.person(index).name, x, 539, 28, index % 2 ? '#ffd089' : snow, sans, 620, 1, 'center', 112))
    }
  }

  function screen(f: Frame, open: number) {
    const { reveal, winners, spin, title, count, event } = f
    const width = 858 + open * (winners.length === 1 ? 220 : 390)
    const x = 800 - width / 2
    c.save()
    c.fillStyle = '#070815'
    c.fillRect(x - 10, 163, width + 20, 414)
    c.beginPath()
    c.rect(x, 170, width, 397)
    c.clip()
    c.fillStyle = grad(0, 170, 0, 567, [[0, '#150928'], [.36, '#53102e'], [.82, '#ae1626'], [1, '#ff6131']])
    c.fillRect(x, 170, width, 397)
    glow(800, 504, 507, 458, '#ff5d09', 1)
    for (let i = 0; i < 17; i++) {
      c.beginPath()
      c.arc(800, 518, 120 + i * 20 + 12 * sin(i * .72 + beat * .4), pi, tau)
      c.strokeStyle = i % 4 ? '#ffbd6240' : '#ffb542a8'
      c.lineWidth = i % 4 ? 2 : 4
      c.stroke()
    }
    c.fillStyle = '#18071b48'
    for (let y = 172; y < 567; y += 5) c.fillRect(x, y, width, 1.1)
    alpha(1 - step(0, .3, reveal), () => {
      const t = step(.08, .89, spin)
      const col = grad(0, 298, 0, 434, [[0, snow], [.74, '#fff2d0'], [1, '#ffc069']])
      lettering(t > .5 ? title + '   /   ' + count + ' 位' : event, 800, 232, 36, snow, sans, 650, 4, 'center', 699)
      const slot = floor(track)
      const moving = t > .5 && f.population > 0
      const label = moving ? f.person(slot).name : title
      const size = 155 - 17 * sin(t * pi)
      lettering(label, 800, 355, size, '#811435', sans, 900, 9, 'center', 739)
      lettering(label, 800, 346, size, col, sans, 900, 9, 'center', 739)
      if (!moving) lettering((f.gift ? f.gift + '   ·   ' : '') + count + ' 位', 800, 467, 40, snow, sans, 650, 3, 'center', 715)
      if (moving) {
        for (let j = -33; j <= 33; j++) {
          const ht = 5 + 27 * abs(sin(j * .17 + beat) * cos(j * .91 - beat * .69))
          line(800 + j * 9, 465 - ht, 800 + j * 9, 465 + ht, snow, 4)
        }
      }
      marquee(f)
    })
    alpha(open * .7, () => {
      c.fillStyle = '#290619'
      c.fillRect(x, 170, width, 397)
    })
    if (winners.length > 0 && winners.length <= 12) {
      alpha(step(.28, .49, reveal), () => lettering(prizeLine(f), 800, 228, 49, '#ffdf9d', sans, 700, 6, 'center', width - 160))
      const solo = winners.length === 1
      winners.forEach(({ name, label }, i) => {
        const { x: dx, y, rows, cols } = places(winners.length, i)
        const w = (width - 80) / cols
        const p = step(.33 + i * .015, .71 + i * .015, reveal)
        alpha(p, () => {
          const tag = label.slice(name.length)
          const size = solo ? (tag ? 129 : 172) : min(w * .25, rows === 3 ? 52 : 86)
          const py = (solo ? 371 : 410) + y * (rows === 3 ? 95 : 138) + 45 * (1 - p)
          const px = 800 + w * dx
          lettering(name, px, py - (tag ? (solo ? 30 : 15) : 0), size, snow, sans, 820, solo ? 14 : 3, 'center', w * .89)
          if (tag) lettering(tag, px, py + (solo ? 76 : size * .56), solo ? 43 : 26, '#ffde9d', sans, 620, 0, 'center', w * .89)
        })
      })
      if (solo) alpha(step(.63, .9, reveal), () => lettering('恭喜获奖', 800, 510, 36, gold, sans, 600, 10, 'center', 720))
    }
    c.restore()
    for (const s of sides) line(800 + width * s / 2, 170, 800 + width * s / 2, 567, '#ffe4a3', 2)
  }

  return f => {
    const { elapsed, reveal, spin } = f
    const dt = clamp((elapsed - last) / 100) * .1
    last = elapsed
    beat += dt * (3 + 6 * spin) * (1 - reveal)
    track += dt * (.77 + 7 * spin) * (1 - step(0, .3, reveal))
    const open = step(.16, .56, reveal)
    const pulse = .5 + .5 * sin(beat * 2)
    layer('festival', arena)
    lights(pulse, open)
    screen(f, open)
    glow(800, 592, 1050, 128, flare, .51)
    for (let j = 0; j <= 20; j++) lamp(199 + j * 60, 606, 5 + 5 * sin(beat + j * .82) ** 2, gold)
    if (open) {
      for (const s of sides) for (let i = 0; i < 156; i++) {
        const u = (open * .91 + rand(i) * .76) % 1
        const x = 800 + s * (607 + u * (rand(i * 3 + 1) - .33) * 359)
        const y = 603 - (745 + 480 * rand(i + 42)) * u + 510 * u * u
        if (abs(x - 800) < 634 && y > 158) continue
        line(x, y, x - s * 4, y + 14 * rand(i + 29), i % 2 ? '#ffbe67' : '#fff1b4', 1 + 3 * rand(i))
        if (i % 19 === 0) star(x, y, 9)
      }
      glow(800, 400, 970, 559, '#fff2c6', sin(pi * open) * .93)
    }
    c.save()
    c.lineCap = 'round'
    for (let i = 0; i < (f.low ? 119 : 208); i++) {
      const x = rand(i * 3 + 56) * W
      const depth = rand(i + 827)
      const y = 682 + 225 * depth - 44 * ((x - 800) / 800) ** 6
      const size = 10 + 67 * depth ** 2
      const a = .55 * sin(beat * .45 + x * .009 + i) + .24 * sin(beat * .69)
      const color = rand(i + 19) < .49 ? teal : i % 3 ? '#ff5735' : gold
      const endX = x + size * sin(a), endY = y - size * cos(a)
      line(x, y, endX, endY, color + '35', 6 + 12 * depth)
      line(x, y, endX, endY, color, 2 + 6 * depth)
      line(x, y, endX, endY, '#ffffedcc', .9 + 2 * depth)
    }
    c.restore()
  }
}

export default concert

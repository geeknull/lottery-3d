import { H, W, lerp, pi, places, prizeLine, rand, sans, serif, step, tau, type Frame, type ScenePainter } from '../stage/art'

const { sin, cos, abs, min } = Math
const gold = '#ffd493', ivory = '#fff8e8'
const towers = [[382, 295, 57, '#86dcff'], [1290, 333, 72, '#7acce7'], [1382, 249, 58, '#ff647a'], [123, 232, 56, '#feae71']] as const

const scene: ScenePainter = art => {
  const { c, line, alpha, glow, star, dot, grad, lettering } = art

  function harbour() {
    c.fillStyle = grad(0, 0, 0, H, [[0, '#04091f'], [.23, '#0b1b44'], [.55, '#175487'], [.72, '#ce6670'], [.78, '#ffa270'], [.79, '#103256'], [1, '#020d23']])
    c.fillRect(0, 0, W, H)
    glow(940, 630, 750, 270, '#e87770', .8)
    glow(520, 460, 660, 215, '#b468bb', .4)
    for (let i = 0; i < 400; i++)
      dot(W * rand(i), 560 * rand(i * 17), rand(i + 1) * 1.4, '#e2f5ff98')
    const sunset = ['#ef9f87', '#fff2dc', '#62e3ff', '#ff5669', '#4496ff']
    for (let l = 0; l < 3; l++) {
      for (let i = 0, x = -40; x < W; i++) {
        const id = l * 661 + i, w = 19 + 43 * rand(id + 38), h = 20 + (50 + abs(x - 800) * .14) * rand(2 * id + 20) + 27 * (3 - l)
        const y = 704 - h, col = ['#513958', '#192550', '#091331'][l]
        c.fillStyle = col
        c.fillRect(x, y, w, h)
        c.fillRect(x + 7, y - 11, w * .61, 20)
        const led = sunset[id % 5]
        for (let a = x + 4; a < x + w - 4; a += 7)
          for (let b = y + 6; b < 700; b += 8)
            if (rand(a * 51 + b) > .61) {
              c.fillStyle = led + (rand(a + b) > .65 ? 'bd' : '6b')
              c.fillRect(a, b, 4, 3)
            }
        if (rand(id + 1) > .52)
          line(x, y, x + w, y, led, 2)
        if (i % 7 === 0) {
          line(x + 15, y, x + 15, y - 35, col, 2)
          dot(x + 15, y - 35, 2, '#ff4747')
        }
        x += w - 3
      }
    }
    for (const [x, h, w, neon] of towers) {
      const y = 705 - h
      c.fillStyle = '#0a1635'
      c.fillRect(x - w / 2, y, w, h)
      for (let j = 7; j < h; j += 8)
        line(x - w / 2 + 6, y + j, x + w / 2 - 6, y + j, neon + (j % 3 ? '70' : 'ad'), 3)
      line(x - w / 2, y, x - w / 2, 699, neon, 3)
      line(x + w / 2, y, x + w / 2, 700, neon, 3)
      line(x - w / 2, y, x + w / 2, y, neon, 3)
      line(x, y - 42, x, y, neon, 2)
      dot(x, y - 42, 3, '#ff515a')
      glow(x, y, 65, 55, neon, .3)
    }
    for (const s of [-1, 1])
      line(241 + 52 * s, 697, 241, 368, '#142140', 12)
    line(241, 660, 241, 303, '#ffe0c0', 3)
    for (const [y, r] of [[337, 9], [425, 26], [565, 41]]) {
      dot(241, y, r, '#e32b52')
      glow(241, y, 106, 100, '#fa324a', .57)
      line(241 - r, y, 241 + r, y, ivory, 4)
      dot(241, y, 5, '#ffffff')
    }
    for (let i = 0; i < 52; i++) {
      const x = i * 31, y = 680 - 27 * cos(i * .16)
      dot(x, y, 3, gold)
      glow(x, y, 41, 24, '#ff8629', .78)
      line(x, y, x + 31, 680 - 27 * cos((i + 1) * .16), gold, 2)
    }
    c.fillStyle = '#06142e'
    c.fillRect(0, 704, W, 196)
    for (let i = 0; i < 5900; i++) {
      const x = rand(i) * W, y = rand(i + 13) * 194, dx = sin(y * .6) * 18
      const col = sunset[Math.floor(x / 57) % 5]
      line(x + dx, 705 + y, x + dx + rand(i + 628) * 50, 705 + y, col + (i % 3 ? '3c' : '77'), 1 + rand(x) * 2)
    }
    c.fillStyle = grad(0, 700, 0, 900, [[0, '#040e2400'], [1, '#001637cb']])
    c.fillRect(0, 700, W, 200)
    glow(820, 702, 866, 12, '#ffb276', .7)
  }

  function foil(y: number, size: number) {
    return grad(0, y - size * .62, 0, y + size * .6, [[0, ivory], [.38, '#fffef1'], [.65, ivory], [.96, gold]])
  }

  // 以爆开的瞬间为零，负值是升空阶段。每朵焰火只需两笔尾迹和一笔高光。
  function firework(cx: number, cy: number, r: number, col: string, seed: number, t: number, low: boolean) {
    if (t >= 1 || t < -.48)
      return
    if (t < 0) {
      const u = (t + .48) / .48, x = lerp(800, cx, u), y = lerp(675, cy, 1 - (1 - u) * (1 - u))
      line(x, y, x + (800 - cx) * .1, y + 56, grad(x, y, x, y + 56, [[0, ivory], [1, col + '00']]), 3)
      star(x, y, 19)
      return
    }
    const amount = 1 - (1 - t) ** 3
    glow(cx, cy, r * 1.35, r * 1.3, col, .62 * (1 - t))
    glow(cx, cy, 72, 72, ivory, .84 * (1 - t))
    alpha(1 - step(.68, 1, t), () => {
      const count = low ? 64 : 145
      const points = new Path2D()
      for (let band = 0; band < 2; band++) {
        c.beginPath()
        for (let i = 0; i < count; i++) {
          if ((i % 5 === 0) !== (band === 1))
            continue
          const a = i * tau / count + seed + rand(i + seed * 102) * .02, d = r * (.29 + rand(i * 55 + seed) * .76)
          const l = amount * d, x = cx + cos(a) * l, y = cy + sin(a) * l + 98 * t * t
          const tail = l * (.3 + .59 * rand(i + 139))
          c.moveTo(cx + cos(a) * tail, cy + sin(a) * tail + 21 * t * t)
          c.quadraticCurveTo(x - cos(a) * (l - tail) * .42, y - sin(a) * (l - tail) * .42 - 39 * t * t, x, y)
          const size = 1.5 + rand(i * 12) * 1.7
          points.moveTo(x + size, y)
          points.arc(x, y, size, 0, tau)
        }
        c.strokeStyle = band === 0 ? col + 'ce' : ivory
        c.lineWidth = band === 0 ? 1.7 : 2.25
        c.stroke()
      }
      c.fillStyle = ivory
      c.fill(points)
      glow(cx, 798, r * .74, 177, col, .37 * amount)
    })
  }

  function nightSky({ elapsed, reveal, low }: Frame) {
    const t = elapsed / 1000
    const cycle = (duration: number, offset: number) => (t / duration + offset + .48) % 1.95 - .48
    alpha(1 - step(.14, .48, reveal), () => {
      firework(290, 190, 248, '#ff7552', 11, cycle(1.73, .47), low)
      firework(1414, 176, 241, '#fd9a46', 17, cycle(1.56, .39), low)
      firework(1201, 284, 160, '#7cefff', 3, cycle(1.29, .53), low)
      firework(128, 225, 193, '#78cfff', 22, cycle(1.42, 1.36), low)
      if (!low)
        firework(1465, 313, 218, '#ff6493', 5, cycle(1.41, 1.11), low)
    })
    if (reveal > 0) {
      firework(800, 339, 471, '#ffbd52', 8, (reveal - .24) * 2.4, low)
      alpha(step(.38, .75, reveal), () => {
        firework(89, 45, 289, '#ff7f56', 13, .47 + sin(t * .95) * .21, low)
        firework(1543, 92, 271, '#ffbc5d', 14, .39 + sin(t * 1.12) * .18, low)
        firework(1181, -52, 189, '#57d1ff', 15, .34 + sin(t * .97) * .13, low)
      })
    }
    for (let i = 0; i < (low ? 35 : 96); i++) {
      const x = W * rand(i + 4) + sin(t * 1.7 + i) * 19
      const y = 717 + rand(i + 14) * 175
      alpha((.46 + .42 * cos(t * 3 + 2 * i)) * (900 - y) / 192, () => {
        line(x, y, x + 11 + 19 * rand(i) * cos(i + t), y, i % 2 ? '#83f1ff' : '#ffdd98', 1.6)
      })
    }
  }

  function shootingStars(frame: Frame) {
    const { elapsed, spin, reveal } = frame
    const now = elapsed / 1000, collapse = step(.01, .26, reveal)
    alpha(step(.26, .69, spin) * (1 - collapse), () => {
      for (let j = 0; j < 3; j++) {
        const n = [5, 7, 9][j], R = 278 + j * 169
        for (let i = 0; i < n; i++) {
          const a = (i - (n - 1) / 2) * (.49 - j * .049) + .065 * sin(now * 3.1 + j)
          const d = (R + sin(now * 4 + j) * 12) * (1 - collapse * .87)
          const x = 800 + sin(a) * d, y = 639 - cos(a) * d * .87
          const h = step(.23 + .04 * i, .71 + .036 * i, spin)
          const yy = lerp(666, y, h), xx = lerp(800, x, h)
          const color = j === 0 ? '#ff8b43' : j === 1 ? '#5bdcff' : '#ff5887'
          const sx = lerp(xx, 800, .21), sy = lerp(yy, 687, .38)
          const tail = grad(xx, yy, sx, sy, [[0, ivory], [.14, color + 'ce'], [1, color + '00']])
          c.lineWidth = 2.7
          c.strokeStyle = tail
          c.beginPath()
          c.moveTo(xx, yy)
          c.quadraticCurveTo(xx, yy + 34, sx, sy)
          c.stroke()
          glow(xx, yy, 67, 58, color, .96)
          star(xx, yy, 13)
          if (frame.population && (i % 2 === 1 || j !== 0))
            alpha(h * (1 - collapse), () => {
              glow(xx, yy - 32, 97, 43, '#060a29', 1)
              c.shadowColor = '#011123'
              c.shadowBlur = frame.low ? 0 : 8
              const label = frame.person(i + [0, 5, 12][j] + Math.floor(now * 4)).name
              lettering(label, xx, yy - 28, 34, '#fff9dc', sans, 650, 0, 'center', 146)
            })
        }
      }
      glow(800, 585, 359, 123, '#08122c', .95)
      lettering(frame.title + '  ·  ' + frame.count + ' 位', 800, 586, 52, ivory, serif, 700, 1, 'center', 635)
    })
  }

  function honours(frame: Frame) {
    const { reveal, winners, event } = frame
    const count = winners.length
    if (!count || count > 12)
      return
    const single = count === 1
    const lift = step(.35, .67, reveal)
    const header = single ? 166 : 113
    alpha(lift, () => {
      const y = header - lift * 9
      for (const side of [-1, 1]) {
        line(800 + side * 379, y, 800 + side * 595, y, gold, 1.65)
        star(800 + side * 369, y, 12)
      }
      lettering(event, 800, y, 36, gold, sans, 500, 3, 'center', 667)
      lettering(prizeLine(frame), 800, y + 93, 55, ivory, serif, 600, 3, 'center', 1090)
    })
    winners.forEach(({ label }, i) => {
      const { x, y, rows, cols } = places(count, i)
      const delay = .012 * i
      const fly = step(.27 + delay, .77 + delay, reveal)
      const pitch = min(423, 1450 / cols), rowHeight = rows === 3 ? 132 : 168
      const size = single ? 191 : cols <= 3 ? 88 : 66
      const tx = lerp(800 + x * 14, 800 + x * pitch, fly)
      const ty = lerp(412 + y * 19, (single ? 460 : 433) + y * rowHeight, fly)
      const scale = .07 + .93 * fly + sin(fly * pi) * .085
      alpha(step(.15, .72, fly), () => {
        c.translate(tx, ty)
        c.scale(scale, scale)
        glow(0, 0, single ? 545 : 189, single ? 165 : 76, '#071127', .83)
        if (!single) {
          const yy = rows === 3 ? 51 : 64
          line(-121, yy, 121, yy, grad(-121, 0, 121, 0, [[0, gold + '00'], [.5, gold + 'ea'], [1, gold + '00']]), 1.7)
          star(0, yy, 7)
        }
        const gap = single ? 25 : label.length === 2 ? 17 : 4, width = single ? 1100 : pitch - 24
        c.shadowColor = '#ff6935'
        c.shadowBlur = frame.low ? 0 : 19
        lettering(label, 0, 2, size + 4, '#ffb653', serif, 800, gap, 'center', width)
        c.shadowColor = '#071127'
        c.shadowBlur = frame.low ? 0 : 9
        lettering(label, 0, 0, size, foil(0, size), serif, 800, gap, 'center', width)
      })
    })
    if (single)
      alpha(step(.75, .95, reveal), () => {
        for (const side of [-1, 1])
          line(800 + side * 118, 622, 800 + side * 228, 622, gold, 1.65)
        glow(800, 622, 192, 51, '#071127', .98)
        lettering('恭喜获奖', 800, 622, 37, gold, sans, 600, 5, 'center', 220)
      })
  }

  return frame => {
    const { spin, reveal, event, title, gift, count } = frame
    art.layer('harbour', harbour)
    nightSky(frame)
    if (reveal < .26)
      shootingStars(frame)
    alpha(1 - step(.04, .52, spin), () => {
      glow(800, 302, 568, 402, '#060b29', .94)
      lettering(event, 800, 122, 42, gold, sans, 600, 5, 'center', 735)
      lettering(title, 800, 293, 162, foil(293, 162), serif, 800, 11, 'center', 1020)
      lettering([gift, '本轮 ' + count + ' 位'].filter(Boolean).join('  ·  '), 800, 460, 43, ivory, sans, 600, 1, 'center', 829)
    })
    alpha(step(.2, .57, reveal), () => {
      c.fillStyle = grad(0, 0, 0, 747, [[0, '#04091722'], [.23, '#060e29c6'], [.88, '#040c23d6'], [1, '#04091700']])
      c.fillRect(0, 0, W, 747)
    })
    if (reveal > .26)
      honours(frame)
  }
}

export default scene

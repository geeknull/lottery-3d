import { H, W, places, prizeLine, rand, sans, serif, step, tau, type Art, type Frame, type ScenePainter } from '../stage/art'

const { sin, cos, abs, min } = Math
const gold = '#ffcd79'
const ivory = '#fff4d3'
const horizon = 699

// 固定的远山、塔灯与湖面倒影只绘制一次。
function paintValley({ c, line, dot, glow, grad }: Art) {
  c.fillStyle = grad(0, 0, 0, H, [
    [0, '#051224'], [.37, '#10344a'], [.61, '#377383'], [.75, '#ec9960'], [.78, '#325e67'], [1, '#041425'],
  ])
  c.fillRect(0, 0, W, H)
  glow(800, 643, 770, 356, '#ff945b', .76)
  for (let i = 0; i < 1110; i++) {
    dot(rand(i * 7) * W, rand(i * 7 + 1) * 605, .4 + rand(i + 4) * 1.25, i % 4 ? '#f8efd667' : '#fbcc7554')
  }
  glow(1146, 180, 251, 243, '#ffdca7', .35)
  dot(1146, 180, 81, grad(0, 91, 0, 260, [[0, '#fffae2'], [1, '#e4b686']]))
  for (let i = 0; i < 74; i++) {
    glow(rand(i + 105) * W, 192 + rand(i + 500) * 418, 130 + rand(i) * 268, 2 + rand(i + 13) * 12, '#ffebbc', .06 + rand(i + 72) * .14)
  }
  const hills = ['#4a686e', '#2a545e', '#133d4f', '#0a2b3a', '#061928']
  hills.forEach((color, layer) => {
    c.beginPath()
    c.moveTo(0, horizon)
    for (let x = 0; x <= W; x += 2) {
      const f = x + layer * 277
      const s = .5 + .23 * sin(f / 78) + .14 * cos(f / 31) + .056 * cos(f / 12) + .03 * cos(f / 4) + .019 * rand(f)
      const y = horizon - ((5 - layer) * 36 + abs(x - 820) * .27) * (s + .19) + 13 * layer
      c.lineTo(x, min(y, horizon))
    }
    c.lineTo(W, horizon)
    c.closePath()
    c.fillStyle = grad(0, 420, 0, horizon, [[0, color], [.82, color], [1, layer < 3 ? '#528893' : color]])
    c.fill()
    if (layer < 4) glow(823, 599 + layer * 22, 850, 64, '#fff0b3', .17)
  })

  for (let i = 0; i < 120; i++) {
    const x = rand(i) * W
    const y = horizon - rand(7 * i + 32) * 22 - 2
    if (abs(x - 812) < 207) continue
    c.fillStyle = '#06121f'
    c.fillRect(x - 13, y, 26, horizon - y)
    for (let j = 0; j < 4; j++) {
      if (rand(i + j) > .4) line(x - 10 + j * 6, y + 2, x - 10 + j * 6, y + 7, gold, 2.5)
    }
  }
  for (const [x, floors] of [[1202, 7], [444, 4]]) {
    line(x, horizon, x, horizon - floors * 21 - 44, '#08151c', 3)
    for (let floor = 0; floor < floors; floor++) {
      const w = 44 - 4 * floor
      const y = horizon - floor * 21
      c.fillStyle = '#051622'
      c.fillRect(x - w * .67, y - 20, 1.34 * w, 22)
      for (let j = -2; j <= 2; j++) line(x + w * j * .22, y - 10, x + w * j * .22, y - 3, '#ffc160', 3)
      c.beginPath()
      c.moveTo(x - w, y - 18)
      c.quadraticCurveTo(x - w * .8, y - 11, x, y - 34)
      c.quadraticCurveTo(x + w * .8, y - 11, x + w, y - 18)
      c.quadraticCurveTo(x, y - 3, x - w, y - 18)
      c.fill()
      dot(x - w, y - 16, 2, gold)
      dot(x + w, y - 16, 2, gold)
    }
    glow(x, horizon - 35, 155, 78, '#ff9745', .21)
  }
  for (let i = 0; i < 3200; i++) {
    const x = rand(13 * i) * W
    const v = rand(13 * i + 3)
    const y = horizon + 201 * v
    const glint = abs(x - 800) < 40 + v * 122 || abs(x - 1202) < 30 + v * 50 || abs(x - 444) < 21 + v * 43
    const color = glint ? (i % 2 ? '#ffb25b96' : '#efd89f60') : (i % 3 ? '#071e2c63' : '#4f97a340')
    line(x, y, x + 4 + rand(i) * 45, y, color, .5 + 2 * v)
  }
  glow(800, horizon, 535, 103, '#ffaf56', .51)
  glow(800, horizon, 420, 4, '#ffde99', .86)
}

function lantern(art: Art, x: number, y: number, size: number, tilt: number, label: string) {
  const { c, glow, grad, line, dot, lettering } = art
  c.save()
  c.translate(x, y)
  c.rotate(tilt)
  c.scale(size, size)
  glow(0, 30, 208, 227, '#ff6818', .49)
  c.fillStyle = grad(0, -90, 0, 89, [[0, '#b82d12'], [.22, '#fd5a16'], [.69, '#ffba49'], [1, '#fff9ad']])
  c.strokeStyle = '#ffc669'
  c.lineWidth = 2
  c.beginPath()
  c.moveTo(-57, -72)
  c.quadraticCurveTo(0, -100, 57, -72)
  c.quadraticCurveTo(80, -18, 42, 75)
  c.quadraticCurveTo(0, 95, -42, 75)
  c.quadraticCurveTo(-80, -18, -57, -72)
  c.fill()
  c.stroke()
  c.save()
  c.clip()
  for (const side of [-1, 1]) {
    c.fillStyle = '#a1281273'
    c.beginPath()
    c.moveTo(side * 35, -90)
    c.lineTo(side * 28, 90)
    c.lineTo(side * 80, 90)
    c.lineTo(side * 80, -90)
    c.fill()
    line(side * 35, -90, side * 28, 90, '#ffcc7999', 1.5)
  }
  glow(0, 66, 105, 109, '#fff38c', .9)
  c.restore()
  c.beginPath()
  c.ellipse(0, 74, 42, 10, 0, 0, tau)
  c.fillStyle = '#ffe880'
  c.fill()
  c.stroke()
  glow(0, 65, 59, 49, '#ffef82', .94)
  dot(0, 73, 6, ivory)
  if (label) {
    const chars = Array.from(label)
    if (chars.length <= 4) {
      const pitch = min(36, 118 / chars.length)
      chars.forEach((ch, i) => lettering(ch, 0, -8 + (i - (chars.length - 1) / 2) * pitch, pitch * .9, '#6d1808', serif, 800, 0, 'center', 42))
    } else {
      lettering(label, 0, -5, 28, '#6d1808', serif, 800, 0, 'center', 97)
    }
  }
  c.restore()
}

function paintLanternPrize({ c, grad, dot, glow, star, lettering }: Art, label: string, solo: boolean) {
  glow(0, 3, 242, 242, '#fd7124', .6)
  c.fillStyle = grad(-126, 0, 126, 0, [
    [0, '#9d2010'], [.1, '#e33c0d'], [.25, '#ffa02b'], [.47, '#ffe88e'],
    [.77, '#ffad36'], [.9, '#e5420f'], [1, '#9b200c'],
  ])
  c.strokeStyle = '#ffbf54'
  c.lineWidth = 2
  c.beginPath()
  c.moveTo(-106, -106)
  c.quadraticCurveTo(0, -148, 106, -106)
  c.quadraticCurveTo(141, -33, 87, 105)
  c.quadraticCurveTo(0, 137, -87, 105)
  c.quadraticCurveTo(-141, -33, -106, -106)
  c.closePath()
  c.fill()
  c.stroke()
  c.save()
  c.clip()
  c.fillStyle = grad(0, -126, 0, 114, [[0, '#901800bb'], [.33, '#eb540022'], [.55, '#ffdb6644'], [.92, '#fff5a3ce'], [1, '#ffb51e']])
  c.fillRect(-139, -135, 278, 270)
  for (const side of [-1, 1]) {
    c.save()
    c.scale(1, side)
    for (let j = 0; j < 3; j++) {
      c.beginPath()
      c.moveTo(-120, 79 + 6 * j)
      c.quadraticCurveTo(0, 126 + 6 * j, 120, 79 + 6 * j)
      c.strokeStyle = j === 1 ? '#b94017' : '#ffec9c'
      c.lineWidth = j === 1 ? 6 : 2
      c.stroke()
    }
    for (let j = -5; j <= 5; j++) {
      c.save()
      c.translate(18 * j, 89 - j * j * .56)
      for (let n = 0; n < 5; n++) {
        c.rotate(tau / 5)
        dot(0, 4, 2.55, '#b9411d')
      }
      dot(0, 0, 2.2, ivory)
      c.restore()
    }
    c.restore()
  }
  glow(0, 29, 137, 145, '#fff5b2', .93)
  c.restore()
  c.fillStyle = '#ffef93'
  c.beginPath()
  c.ellipse(0, 108, 86, 15, 0, 0, tau)
  c.fill()
  c.stroke()
  glow(0, 108, 87, 44, '#ffca42', .93)
  star(0, 108, 16)

  const chars = Array.from(label)
  if (solo && chars.length <= 4) {
    const pitch = min(61, 162 / chars.length)
    chars.forEach((ch, n) => lettering(ch, 0, -4 + (n - (chars.length - 1) / 2) * pitch, pitch * .95, '#61190b', serif, 800, 0, 'center', 90))
  } else {
    lettering(label, 0, -4, chars.length === 2 ? 69 : 61, '#61190b', serif, 800, 2, 'center', 191)
  }
}

function showWinners(art: Art, frame: Frame) {
  const { winners, reveal } = frame
  const { c, alpha, glow, lettering } = art
  const count = winners.length
  if (!count || count > 12) return
  alpha(step(.28, .54, reveal), () => {
    glow(800, 118, 670, 127, '#07182a', .92)
    lettering(frame.event, 800, 64, 36, gold, serif, 600, 3, 'center', 827)
    lettering(prizeLine(frame), 800, 143, 62, ivory, serif, 700, 3, 'center', 1300)
  })
  winners.forEach(({ label }, i) => {
    const { x, y, rows } = places(count, i)
    const enter = step(.29 + .04 * (y + 1) + abs(x) * .02, .82, reveal)
    alpha(step(.05, .4, enter), () => {
      const size = (count === 1 ? 1.95 : rows === 1 ? 1.08 : rows === 2 ? 1 : .77) * (.31 + .69 * enter)
      c.translate(800 + x * 290 * (.48 + .52 * enter), 493 + y * (rows === 3 ? 209 : 302) + 232 * (1 - enter))
      c.rotate(sin(i * 2 + 1) * (1 - enter) * .28)
      c.scale(size, size)
      paintLanternPrize(art, label, count === 1)
    })
  })
}

// 左右错开航迹，待机时让名字随灯升起，抽奖时按节拍轮换。
const tracks = [
  [90, 1.04, .81], [238, .72, .31], [385, .65, .64], [526, .68, .23], [663, .76, .65],
  [784, .5, .21], [922, .63, .51], [1063, .67, .26], [1216, .65, .61], [1350, .9, .26], [1490, 1.03, .53],
]

function floatNames(art: Art, frame: Frame) {
  const { elapsed, spin, population, person, low } = frame
  const { alpha, dot, glow } = art
  const t = elapsed / 1000
  for (let i = 0; i < (low ? 52 : 126); i++) {
    const x = rand(8 * i) * W + 55 * sin(i + t)
    const y = 669 - (rand(12 * i) * 730 + t * 37) % 744
    alpha(abs(x - 800) < 371 && y < 510 ? .12 : .85, () => {
      if (i % 6 === 0) lantern(art, x, y, .074 + .11 * rand(i * 9), .15 * sin(i), '')
      else {
        glow(x, y, 16, 18, '#ff8528', .7)
        dot(x, y, 1.4 + rand(i) * 2.3, gold)
      }
    })
  }

  tracks.forEach(([origin, scale, offset], i) => {
    const progress = offset + t * .05 + spin * .36
    const u = progress % 1
    const x = origin + sin(i * 7 + t * 1.2) * 20
    const y = 817 - u * 930
    const beat = spin > .72 ? Math.floor(t * 3) : 0
    const label = population ? person(Math.floor(progress) * tracks.length + i + beat).name : ''
    const room = step(269, 406, abs(x - 800)) + step(423 - spin * 270, 599 - spin * 259, y)
    const center = step(.45, 1, spin) * (1 - step(111, 154, abs(x - 800))) * step(383, 445, y)
    alpha(step(0, .11, u) * min(1, room) * (1 - center), () => {
      lantern(art, x, y, scale * (1.16 - u * .23), .14 * sin(i + t), label)
    })
  })
}

const scene: ScenePainter = art => frame => {
  const { spin, reveal, title, count, gift, event } = frame
  const { c, alpha, grad, glow, lettering, layer } = art
  const dim = step(0, .34, reveal)
  layer('valley', () => paintValley(art))
  alpha(1 - dim, () => floatNames(art, frame))
  alpha(1 - step(.05, .65, spin), () => {
    glow(800, 345, 558, 309, '#051b2d', .76)
    lettering(event, 800, 168, 43, gold, serif, 600, 4, 'center', 620)
    lettering(title, 800, 324, 157, grad(0, 245, 0, 427, [[0, ivory], [.4, '#fffef1'], [1, gold]]), serif, 800, 14, 'center', 685)
    lettering([gift, '本轮 ' + count + ' 位'].filter(Boolean).join('  ·  '), 800, 465, 46, ivory, sans, 500, 2, 'center', 649)
  })
  alpha(step(.72, 1, spin) * (1 - dim), () => {
    glow(800, 155, 407, 157, '#06253b', .92)
    lettering(title + '  ·  ' + count + ' 位', 800, 149, 62, ivory, serif, 700, 3, 'center', 648)
  })
  alpha(dim, () => {
    c.fillStyle = grad(0, 0, 0, 716, [[0, '#03122584'], [.25, '#061727e6'], [.86, '#061322e3'], [1, '#06132200']])
    c.fillRect(0, 0, W, 720)
  })
  alpha(step(.45, 1, spin) * (1 - step(.24, .48, reveal)), () => {
    const rise = step(0, .38, reveal)
    const y = 590 - rise * 154
    glow(800, y, 350, 330, '#ff912d', .32 + rise * .56)
    lantern(art, 800, y, 1.2 + rise * 1.4, 0, '如意')
  })
  showWinners(art, frame)
}

export default scene

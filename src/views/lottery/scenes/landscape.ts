import { H, W, clamp, lerp, places, rand, serif, step, tau, type Frame, type ScenePainter } from '../stage/art'

const { sin, cos, min } = Math
const seal = '#ad3421', oil = '#073936', pigment = '#b58131', paper = '#fff3d8'
const hand = '"Kaiti SC","STKaiti","KaiTi",' + serif

const scene: ScenePainter = art => {
  const { c, alpha, dot, glow, grad, line, lettering } = art
  const paths = new Map<string, Path2D>()

  function wash(x: number, y: number, u: number, v: number, ...colors: string[]) {
    return grad(x, y, u, v, colors.map((f, i) => [i / (colors.length - 1), f]))
  }

  function trace(path: string, fill?: string | CanvasGradient | null, stroke?: string, w = 1) {
    let shape = paths.get(path)
    if (!shape) {
      shape = new Path2D(path)
      paths.set(path, shape)
    }
    if (fill) {
      c.fillStyle = fill
      c.fill(shape)
    }
    if (stroke) {
      c.strokeStyle = stroke
      c.lineWidth = w
      c.stroke(shape)
    }
  }

  function sealMark(x: number, y: number, str: string, s = 1) {
    c.save()
    c.translate(x, y)
    c.rotate(-.037)
    c.scale(s, s)
    c.fillStyle = seal
    c.beginPath()
    c.roundRect(-19, -38, 38, 76, 4)
    c.fill()
    c.strokeStyle = '#ffe3b2'
    c.lineWidth = 1
    c.strokeRect(-16, -35, 32, 70)
    Array.from(str).forEach((t, i) => lettering(t, 0, -16 + i * 31, 27, paper, serif, 700, 0, 'center', 30))
    c.restore()
  }

  function palace(x: number, y: number, s: number) {
    c.save()
    c.translate(x, y)
    c.scale(s, s)
    line(0, 0, 0, -130, oil, 2)
    dot(0, -126, 3, pigment)
    for (let i = 0; i < 4; i++) {
      c.save()
      c.translate(0, -12 - i * 26)
      c.scale(1 - .145 * i, 1)
      c.fillStyle = '#994929'
      c.fillRect(-25, -11, 50, 24)
      for (let j = -2; j <= 2; j++)
        line(j * 10, -10, j * 10, 10, j % 2 ? paper : oil, 4)
      trace('M-49 -17 Q-34 -7 -12 -23 L0 -35 12 -23 Q35 -7 49 -17 Q43 -7 25 -6 L-25 -6Q-42 -7 -49 -17', oil, '#e9c985', 1.5)
      line(-31, 9, 31, 9, oil, 3)
      c.restore()
    }
    c.restore()
  }

  // 皴法纹理按山脊高度裁切，和树木、水纹一起绘入底图。
  function ridge(id: number, heights: number[], base: number, colors: string[]) {
    function level(x: number) {
      const pos = clamp(x / W) * (heights.length - 1), u = Math.min(heights.length - 2, Math.floor(pos))
      const summit = lerp(heights[u], heights[u + 1], step(0, 1, pos - u))
      const detail = sin(x * .043 + id) * 12 + sin(.081 * x + id) * 6 + sin(x * .17 + id) * 3
      return min(base, summit + detail + sin(x * .34) * 2 + rand(x + id) * 4)
    }
    const crest = new Path2D()
    crest.moveTo(-2, base)
    for (let x = 0; x <= 1600; x += 2)
      crest.lineTo(x, level(x))
    crest.lineTo(1601, base)
    crest.closePath()
    c.save()
    c.clip(crest)
    const top = min(...heights)
    c.fillStyle = wash(0, top, 0, base, ...colors)
    c.fillRect(0, 0, W, H)
    for (let j = 0; j < 185; j++) {
      const x = rand(206 * j + 12 + id) * 1650 - 25, y = level(x) - 6, z = (base - y) * (.25 + rand(j + 13) * .85)
      if (z < 10)
        continue
      const dx = (x > 800 ? -1 : 1) * (rand(7 * j + 73) - .4) * z * .78
      const w = rand(j + 853) * 45
      c.save()
      c.translate(x, y)
      c.transform(1, 0, dx / z, 1, 0, 0)
      c.fillStyle = wash(0, 0, 0, z, j % 3 ? '#00253329' : '#fffdd029', '#ffefd000')
      c.beginPath()
      c.moveTo(0, 0)
      c.lineTo(-w, 0)
      c.bezierCurveTo(-w * .65, z * .3, -w * 1.4, z * .6, -1, z)
      c.quadraticCurveTo(-w * .8, z * .72, 0, 0)
      c.fill()
      for (let l = 0; l < 3; l++) {
        const u = l * 4
        c.strokeStyle = j % 5 ? '#062e3a29' : '#fff2ab48'
        c.lineWidth = .75
        c.beginPath()
        c.moveTo(u, 0)
        c.bezierCurveTo(u + 9, z * .26, u - 19, z * .45, u, z * .89)
        c.stroke()
      }
      c.restore()
    }
    c.fillStyle = wash(0, base - (base - top) * .4, 0, base, '#faf1ce00', '#faf1ce44', '#faf1cebd')
    c.fillRect(0, top, W, base - top)
    c.restore()
    c.strokeStyle = '#f2c362'
    c.lineWidth = 1.8
    c.stroke(crest)
    if (id > 1)
      for (let i = 0; i < 186; i++) {
        const x = rand(i + 52 * id) * 1600, y = level(x), s = rand(i + 120) * 1.9
        if (y > base - 30 || s < .56)
          continue
        line(x, y + 3, x - 1, y - s * 8, '#0a433b', 1.1)
        for (let t = 0; t < 4; t++)
          dot(x + sin(t * 2) * s * 2, y - s * (4 + t * 1.7), s * (1.2 + rand(i + t)), (t + i) % 8 ? '#0f5348' : '#cca23f')
      }
  }

  function landscape() {
    c.fillStyle = wash(0, 0, 0, 900, '#e7d19f', '#fff7dd', '#fdebc7', '#fff5c8', '#639c8a')
    c.fillRect(0, 0, W, H)
    glow(730, 190, 1030, 600, '#fff8e0', .94)
    dot(343, 200, 119, wash(343, 81, 343, 319, '#ce3017', '#f37939', '#ffc994'))
    for (let j = 0; j < 3; j++) {
      c.beginPath()
      c.arc(343, 200, 127 + 9 * j, 0, tau)
      c.strokeStyle = '#bb8c425f'
      c.lineWidth = j === 0 ? 2 : .7
      c.stroke()
    }
    for (let j = 0; j < 19; j++) {
      const x = rand(j + 420) * 1770 - 140, y = rand(j + 90) * 295
      c.save()
      c.translate(x, y)
      c.scale(.34 + rand(j + 500) * .76, .16 + rand(j + 14) * .45)
      trace('M-286 16Q-196 7 -68 10 Q-44 -11 -20 -9Q21 -55 59 -21Q92 -25 105 -8 Q188 -4 282 1L70 4Q59 19 36 19Z', '#fff3d169', '#c7954188', 1.7)
      line(-85, 23, 44, 23, '#ab751b66', 1.5)
      c.restore()
    }
    ridge(0, [253, 122, 230, 271, 300, 382, 342, 421, 342, 390, 307, 311, 209, 124, 259, 194, 237], 518, ['#658d81', '#c2c6a1', '#fff4d3'])
    ridge(1, [345, 202, 348, 272, 386, 362, 472, 410, 460, 430, 374, 362, 287, 362, 256, 172, 379], 587, ['#116177', '#529285', '#a2bc96', '#fff5ce'])
    palace(1198, 341, .82)
    ridge(2, [254, 334, 418, 485, 389, 502, 544, 578, 556, 528, 540, 439, 346, 436, 397, 344, 257], 649, ['#083957', '#065d78', '#287e73', '#aaca91', '#ffffde'])
    for (let j = 0; j < 680; j++) {
      const x = rand(j * 19) * 1600, y = 649 + rand(j + 88) * 251
      line(x, y, x + rand(6 * j) * 110, y, j % 2 ? '#fff1b57c' : '#64775e43', rand(j + 31) * 2)
    }
    ridge(3, [363, 432, 385, 512, 550, 591, 628, 765, 836, 907, 850, 710, 590, 547, 483, 539, 362], 763, ['#092e40', '#0e5560', '#328974', '#81b385', '#f6ecb1'])
    ridge(4, [585, 697, 798, 760, 882, 929, 927, 979, 1076, 977, 1041, 987, 932, 870, 751, 718, 574], 1100, ['#073344', '#0a5758', '#45876c', '#c6b266'])
    for (let i = 0; i < 5; i++)
      glow(130 + rand(i + 629) * 1320, 501 + rand(i + 24) * 140, 620, 50, '#fff8de', .66)
    for (let j = 0; j < 11500; j++) {
      c.fillStyle = j % 2 ? '#ffefb12a' : '#48240d13'
      c.fillRect(rand(j + 1) * W, rand(5 * j + 82) * H, .73 + rand(j + 20) * 3, 1.2)
    }
  }

  function riverLife(now: number) {
    for (let j = 0; j < 7; j++) {
      c.save()
      c.translate(1940 - (750 + 64 * now) % 2240 + 40 * j, 120 + sin(j * 2) * 12 - 22 * j + 2.8 * j * j)
      c.scale(.5 + rand(j) * .77, 1 - .4 * sin(j + 6 * now))
      trace('M-19 -10Q-10 -12 0 -1Q10 -10 22 -6Q9 -6 0 5Q-9 -9 -19 -10', oil)
      c.restore()
    }
    c.save()
    c.translate(845 + 145 * cos(now * .26), 801 + 5 * sin(3 * now))
    for (let i = 0; i < 32; i++) {
      const x = rand(i) * 240 - 120
      line(x, rand(i + 18) * 38, x + rand(i + 51) * 86, rand(i + 18) * 38, i % 2 ? '#1c4f4566' : '#fff7b380', 1.7)
    }
    trace('M-85 -19Q-12 -9 83 -20L63 -4Q24 3 -56 -3Z', oil, '#f8d286', 2)
    trace('M-5 -19Q3 -43 12 -44H43Q57 -41 63 -19Z', '#995029', oil, 2)
    for (let j = 0; j < 5; j++)
      line(1 + j * 12, -19, 9 + j * 10, -42, paper, 1.7)
    line(-23, -29, -80, 4, oil, 2)
    dot(-24, -40, 5, oil)
    trace('M-24 -49L-36 -41H-11ZM-24 -40L-35 -17H-15Z', oil)
    c.restore()
  }

  function nameStream(frame: Frame, layer: number, exit: number) {
    const { spin: run, low } = frame
    const now = frame.elapsed / 1000
    const pulse = now * .71 + run * 1.4
    const n = layer ? 26 : 36, spacing = layer ? 142 : 94
    const pos = (x: number) => (layer ? 605 : 405 - 22 * run) + sin(x * .0055 + layer * .58 + now) * 43 - 18 * cos(x * .0027 - now * .6)
    alpha(1 - exit, () => {
      for (let j = 0; j < 13; j += low ? 2 : 1) {
        c.beginPath()
        for (let x = -5; x < 1611; x += low ? 13 : 7)
          c.lineTo(x, pos(x) + (j - 6) * (2.5 + 2 * sin(x * .006)) + 6 * cos(x * .01 + j))
        c.strokeStyle = j % 4 ? '#ffcf5eab' : '#fff3bc'
        c.lineWidth = j % 4 ? 1 : 3
        c.stroke()
      }
    })
    for (let i = 0; i < n; i++) {
      const distance = spacing * i + (layer ? 706 : 441) * pulse + 130
      const x = distance % (n * spacing) - 180
      if (x > 1760)
        continue
      const y = pos(x), s = (layer ? 1 : .59) * (1 + .12 * cos(.006 * x + now)) * (1 - .82 * exit)
      const key = layer ? i + 36 : i, inked = key % 4 === 0
      const turn = Math.floor(distance / (n * spacing))
      const person = frame.population ? frame.person(key + 62 * turn).name : ''
      alpha(1 - exit, () => {
        c.translate(lerp(x, 800, exit), lerp(y, 445, exit))
        c.rotate(.16 * cos(now * 4 + i))
        c.scale(s, s)
        c.shadowOffsetY = 8
        c.shadowBlur = low ? 0 : 9
        c.shadowColor = '#0523216b'
        trace('M-45 -87L-32 -101H32L45 -87V98L0 83L-45 98Z', inked ? '#104037' : wash(0, -100, 0, 97, '#ffedb4', '#fff6df', '#fbe9b7'), '#db9e41', 2)
        c.shadowColor = 'transparent'
        trace('M-39 -83L-28 -94H28L39 -83V90L0 76L-39 90Z', null, '#b28131', 1.7)
        dot(0, -78, 7, pigment)
        dot(0, -78, 4, inked ? paper : seal)
        const chars = Array.from(person)
        if (chars.length <= 5) {
          const pitch = min(44, 140 / chars.length)
          chars.forEach((ch, m) => lettering(ch, 0, (m - (chars.length - 1) / 2) * pitch + 3, pitch * .93, inked ? paper : oil, serif, 700, 0, 'center', 60))
        } else {
          c.rotate(Math.PI / 2)
          lettering(person, 0, 0, 32, inked ? paper : oil, serif, 700, 0, 'center', 138)
        }
      })
    }
  }

  function drawScroll(frame: Frame) {
    const { winners, reveal, title, gift } = frame
    const count = winners.length
    if (!count || count > 12)
      return
    const solo = count === 1
    const open = step(.28, .73, reveal)
    const edge = 84 + open * (solo ? 360 : 602), height = solo ? 227 : count > 10 ? 290 : 250
    alpha(step(.12, .34, reveal), () => {
      c.save()
      c.translate(800, 450)
      c.shadowColor = '#032d2b85'
      c.shadowBlur = 40
      c.shadowOffsetY = 18
      c.fillStyle = wash(-edge, 0, edge, 0, '#d4b883', '#fff2c8', '#fff6e0', '#fff2c8', '#d4b883')
      c.fillRect(-edge, -height, 2 * edge, height * 2)
      c.shadowColor = 'transparent'
      for (let j = 0; j < 2; j++) {
        c.lineWidth = j ? 1 : 3
        c.strokeStyle = pigment
        c.strokeRect(-edge + 13 + j * 6, -height + 14 + j * 6, 2 * (edge - 13 - j * 6), 2 * (height - 14 - j * 6))
      }
      for (const side of [-1, 1]) {
        c.save()
        c.translate(side * edge, 0)
        const silk = (col: string[]) => wash(-29, 0, 29, 0, ...col)
        c.fillStyle = silk(['#281d11', '#be8b39', '#fff0a0', '#99601b', '#352614'])
        c.fillRect(-20, -height - 56, 40, 2 * height + 112)
        c.fillStyle = silk(['#071e19', '#0b4c45', '#59947c', '#104a43', '#062922'])
        c.fillRect(-29, -height - 6, 58, 2 * height + 12)
        for (const t of [-1, 1])
          for (const d of [0, 8, 27])
            line(-29, t * (height - d), 29, t * (height - d), '#f2c464', d === 0 ? 8 : 2)
        c.restore()
      }
      alpha(1 - step(.38, .54, reveal), () => sealMark(0, 0, '揭晓', 2.3))
      alpha(step(.54, .73, reveal), () => {
        const width = edge * 2 - 156
        lettering(title, 0, -height + 76, 58, seal, hand, 700, 7, 'center', width * .72)
        for (const t of [-1, 1]) {
          line(t * width * .39, -height + 76, t * width * .5, -height + 76, pigment, 1.6)
          dot(t * width * .39, -height + 76, 4, pigment)
        }
        lettering(gift || '恭喜获奖', 0, height - 72, 42, '#67401c', serif, 600, 6, 'center', width)
      })
      winners.forEach(({ label }, i) => {
        const { x, y, cols, rows } = places(count, i)
        const lift = step(.58 + i * .012, .845 + i * .012, reveal)
        alpha(lift, () => {
          if (solo) {
            lettering(label, -33, 5 + 29 * (1 - lift), 171, oil, hand, 700, 14, 'center', 610)
            alpha(step(.81, 1, reveal), () => sealMark(333, 41, '大吉', 1.18))
          } else {
            const pitch = min(415, (2 * edge - 145) / cols)
            const cy = y * (rows === 3 ? 99 : 107)
            const size = cols < 4 ? 84 : 65
            if (i % cols !== 0) {
              const divider = (x - .5) * pitch
              line(divider, cy - 31, divider, cy + 31, '#c4944d', 1.3)
            }
            lettering(label, x * pitch, cy + (1 - lift) * 28, size, oil, serif, 700, label.length === 2 ? 16 : 3, 'center', pitch - 24)
          }
        })
      })
      c.restore()
    })
    glow(800, 450, 870, 430, '#fff9cd', .26 * (1 - open))
  }

  return frame => {
    const { spin, reveal, title, count, gift } = frame
    const now = frame.elapsed / 1000, exit = step(0, .4, reveal)
    art.layer('landscape', landscape)
    riverLife(now)
    alpha(1 - exit, () => {
      const scale = 1 - .23 * spin
      c.translate(800, 145 - 12 * spin)
      c.scale(scale, scale)
      glow(0, 15, 548, 225, '#fff7db', .82)
      lettering(title, -20, 0, 125, oil, hand, 700, 16, 'center', 570)
      sealMark(300, 4, '大赏')
      lettering([gift, count + ' 位'].filter(Boolean).join('  ·  '), 0, 102, 43, '#663a18', serif, 600, 3, 'center', 776)
    })
    if (exit < 1) {
      nameStream(frame, 0, exit)
      nameStream(frame, 1, exit)
    }
    for (let i = 0; i < (frame.low ? 52 : 140); i++) {
      const x = rand(i + 129) * 1600 + sin(i + now) * 42, y = 905 - ((rand(i + 71) * 840 + now * 32) % 840)
      c.save()
      c.translate(x, y)
      c.rotate(i + now)
      c.fillStyle = i % 2 ? '#ffe99ca8' : '#ce9b3ccc'
      c.fillRect(-2, -1, rand(i) * 8 + 1, rand(i + 76) * 5 + 1)
      c.restore()
    }
    if (reveal > .12)
      drawScroll(frame)
  }
}

export default scene

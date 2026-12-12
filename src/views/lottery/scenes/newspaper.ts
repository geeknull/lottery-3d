import {
  H, W, pi, places, prizeLine, rand, sans, step, tau,
  type Frame, type ScenePainter,
} from '../stage/art'

const red = '#ff4720', ink = '#1b1815', stock = '#fff2d4', paper = '#fffae8', accent = '#f13b13'

// 印刷网点和细颗粒每场只生成一次，不读取主画布上的名单或头像。
function printTexture(c: CanvasRenderingContext2D) {
  const tile = document.createElement('canvas')
  tile.width = tile.height = 180
  const brush = tile.getContext('2d')
  if (!brush) return {}
  const pixels = brush.createImageData(180, 180)
  for (let i = 0; i < pixels.data.length; i += 4) {
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = rand(i) * 255
    pixels.data[i + 3] = 28
  }
  brush.putImageData(pixels, 0, 0)
  const grain = c.createPattern(tile, 'repeat')
  brush.clearRect(0, 0, 180, 180)
  brush.fillStyle = '#45140738'
  for (let x = 5; x < 180; x += 10) {
    for (let y = 5; y < 180; y += 10) {
      brush.moveTo(x + 2.5, y)
      brush.arc(x, y, 2.5, 0, tau)
    }
  }
  brush.fill()
  return { dots: c.createPattern(tile, 'repeat'), grain }
}

const newspaper: ScenePainter = ({ c, dot, line, grad, lettering, layer }) => {
  const { dots, grain } = printTexture(c)

  function block(x: number, y: number, w: number, h: number, fill: string | CanvasPattern | CanvasGradient) {
    c.fillStyle = fill
    c.fillRect(x, y, w, h)
  }

  function mark(x: number, y: number, r: number, color: string, rays = 8) {
    c.save()
    c.translate(x, y)
    for (let i = 0; i < rays; i++) {
      block(-.115 * r, -r, .23 * r, r, color)
      c.rotate(tau / rays)
    }
    c.restore()
  }

  function heavy(text: string, x: number, y: number, size: number, color: string, width: number, stroke = .025) {
    c.font = '900 ' + size + 'px ' + sans
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.lineWidth = size * stroke
    c.lineJoin = 'round'
    c.fillStyle = c.strokeStyle = color
    c.strokeText(text, x, y, width)
    c.fillText(text, x, y, width)
  }

  function burst(x: number, y: number, radius: number, color: string) {
    c.beginPath()
    for (let i = 0; i < 40; i++) {
      const a = i * pi / 20, r = i % 2 ? radius * .866 : radius
      c.lineTo(x + r * Math.cos(a), y + r * Math.sin(a))
    }
    c.closePath()
    c.strokeStyle = ink
    c.lineWidth = 5
    c.stroke()
    c.fillStyle = color
    c.fill()
  }

  function backdrop() {
    block(0, 0, W, H, red)
    c.save()
    c.translate(970, 430)
    for (let i = 0; i < 38; i++) {
      c.rotate(tau / 38)
      c.beginPath()
      c.moveTo(0, 0)
      c.lineTo(-62, -1270)
      c.lineTo(52, -1270)
      c.fillStyle = i % 2 ? '#8d1a071c' : '#ffb73651'
      c.fill()
    }
    c.restore()
    if (dots) block(0, 0, W, H, dots)
  }

  function logo(x: number, y: number, scale: number) {
    c.save()
    c.translate(x, y)
    c.scale(scale, scale)
    mark(0, 0, 44, ink, 10)
    heavy('幸运快报', 222, -3, 80, ink, 324)
    c.restore()
  }

  function cover(frame: Frame) {
    c.save()
    c.translate(397 - frame.spin * 902, 436)
    c.rotate(-.081 - .2 * frame.spin)
    logo(-272, -301, .95)
    for (let a = 0; a < 162;) {
      const width = 2 + Math.floor(rand(a) * 6)
      block(160 + a, -336, width, 67, ink)
      a += width + 2 + Math.floor(rand(a + 10) * 5)
    }
    line(-313, -222, 321, -222, ink, 8)
    line(-313, -207, 321, -207, ink, 2)
    c.save()
    c.scale(1, 1.14)
    heavy(frame.title, -2, -43, 204, ink, 620, .066)
    heavy(frame.title, 6, -51, 204, paper, 620, .05)
    c.restore()
    line(-313, 87, 321, 87, ink, 7)
    heavy(frame.gift || '本轮抽奖', -98, 162, 66, ink, 417)
    block(138, 110, 183, 110, ink)
    lettering(frame.count + ' 位', 230, 164, 58, paper, sans, 800, 0, 'center', 159)
    line(-313, 246, 321, 246, ink, 3)
    line(-313, 256, 321, 256, ink, 7)
    lettering(frame.event || 'THE LUCKY POST', 6, 310, 40, ink, sans, 800, 6, 'center', 630)
    c.restore()
  }

  function ticket(frame: Frame, index: number, y: number) {
    const serial = index + 1
    const negative = serial % 7 === 0
    const fg = negative ? paper : ink
    block(-159, y - 86, 318, 172, negative ? ink : paper)
    for (const side of [-1, 1]) {
      for (let a = 0; a < 5; a++) dot(side * 144, y - 70 + a * 34, 5.5, '#a83510')
      line(side * 129, y - 78, side * 129, y + 78, fg, 1.4)
      dot(side * 159, y - 86, 9, red)
    }
    c.save()
    c.setLineDash([7, 5])
    line(-136, y + 85, 136, y + 85, fg, 2)
    c.restore()
    mark(-100, y - 49, 12, accent)
    lettering('Nº  ' + String(serial).padStart(3, '0'), 108, y - 49, 22, fg, 'monospace', 600, 1, 'right', 178)
    lettering(frame.person(index).name, 0, y + 11, 60, fg, sans, 900, 0, 'center', 232)
    line(-104, y + 62, 104, y + 62, fg, 2)
  }

  // 两侧纸带反向运动。按票的高度循环，可持续抽奖任意时长。
  function rolls(frame: Frame, travel: number) {
    const { spin, reveal, population } = frame
    if (!population) return
    const turn = step(0, .29, reveal)
    c.save()
    c.translate(1340 - 540 * spin, 450)
    c.rotate(.198 - .41 * spin + .34 * turn - .1 * step(.36, 1, reveal))
    c.scale(1 + .22 * turn, 1 + .22 * turn)
    for (const j of [3, 2, -3, -2, 1, -1, 0]) {
      if (!spin && (j < -1 || j > 1)) continue
      c.save()
      c.translate(j * 342 - (j < -1 ? 960 * (1 - spin) : 0), 0)
      c.rotate(j * .011)
      const pos = 134 * j + (j % 2 ? -1 : 1) * travel * (1 + .17 * j)
      const top = Math.floor(pos / 172)
      block(-172, -1100, 331, 2200, '#39100866')
      for (let i = -5; i <= 5; i++) {
        const y = i * 172 + pos - top * 172
        if (Math.abs(y) > 758) continue
        const id = i - top + (j + 3) * 13
        ticket(frame, ((id % population) + population) % population, y)
      }
      const yy = 310 * Math.sin(j * 3.3 + frame.elapsed * .003)
      block(-159, yy - 690, 318, 1380, grad(0, yy - 690, 0, yy + 690, [
        [0, '#66270f00'], [.22, '#68290d19'], [.34, '#6b2f0d47'], [.46, '#fffde92d'],
        [.7, '#fffeee09'], [.82, '#58241032'], [1, '#61270b00'],
      ]))
      c.restore()
    }
    c.restore()
  }

  function badge(frame: Frame) {
    const size = step(.3, 1, frame.spin) * (1 - step(.03, .26, frame.reveal))
    if (!size) return
    c.save()
    c.translate(800, 451)
    c.rotate(-.06 + Math.sin(frame.elapsed * .008) * .049)
    c.scale(size, size)
    burst(0, 14, 309, ink)
    burst(0, 0, 309, red)
    mark(0, -156, 39, paper, 10)
    heavy('抽奖中', 5, -30, 136, ink, 409, .058)
    heavy('抽奖中', 0, -37, 136, paper, 409, .043)
    line(-172, 65, 172, 65, ink, 5)
    heavy(frame.title + ' · ' + frame.count + ' 位', 0, 120, 49, ink, 404)
    c.restore()
  }

  function winners(frame: Frame, impact: number) {
    const count = frame.winners.length
    if (count === 1) {
      const name = frame.winners[0].label
      c.save()
      c.scale(1, 1.04 + .07 * impact)
      heavy(name, 3, 23, 217, '#ff6036', 815, .039)
      heavy(name, -5, 13, 217, ink, 815, .018)
      c.restore()
      for (const side of [-1, 1]) {
        mark(side * 488, 9, 53, accent, 10)
        mark(side * 536, -73, 20, ink)
      }
      const t = step(.5, .94, frame.reveal)
      c.lineCap = 'round'
      c.strokeStyle = accent
      c.lineWidth = 9
      c.beginPath()
      c.moveTo(-389, 161)
      c.quadraticCurveTo(-389 + 330 * t, 161 - 33 * t, -389 + t * 772, 161 - 50 * t + 45 * t * t)
      c.stroke()
      return
    }
    frame.winners.forEach((person, i) => {
      const { rows, cols, x, y } = places(count, i)
      const width = 1204 / cols, height = 300 / rows
      const cx = x * width, cy = 17 + y * height
      if (i % cols) line(cx - width / 2, cy - height / 2, cx - width / 2, cy + height / 2, ink, 2)
      else if (i) line(-602, cy - height / 2, 602, cy - height / 2, ink, 2)
      lettering(String(i + 1).padStart(2, '0'), cx, cy - height * .27, Math.min(40, height * .22),
        accent, 'monospace', 800, 0, 'center', width - 21)
      heavy(person.label, cx, cy + height * .1, Math.min(height * .48, width / 3.3), ink, width - 21)
    })
  }

  function print(frame: Frame, impact: number) {
    const scan = step(.39, .67, frame.reveal)
    if (scan < 1) {
      c.save()
      c.beginPath()
      c.rect(-606, -133 + 305 * scan, 1212, 305 * (1 - scan))
      c.clip()
      block(-606, -133, 1212, 305, red)
      for (let j = -10; j < 14; j++) {
        const x = j * 69 + frame.elapsed * .31 % 69
        line(x - 160, 174, x, -137, '#96230560', 17)
      }
      heavy('即将揭晓', 1, 14, 185, ink, 760, .04)
      heavy('即将揭晓', -6, 6, 185, paper, 760, .032)
      c.restore()
    }
    if (scan > 0) {
      c.save()
      c.beginPath()
      c.rect(-607, -134, 1214, 306 * scan)
      c.clip()
      winners(frame, impact)
      c.restore()
    }
  }

  function headline(frame: Frame) {
    const { reveal, winners } = frame
    const news = step(.13, .38, reveal)
    if (!news || !winners.length || winners.length > 12) return
    const land = step(.38, .65, reveal), impact = Math.sin(pi * step(.52, .78, reveal))
    c.save()
    c.translate(800 + 74 * (1 - news), 450 + 599 * (1 - news))
    c.rotate(-1.61 * (1 - news) - .074 + .04 * land)
    const s = .17 + .83 * news + .041 * impact
    c.scale(s, s)
    for (let j = 2; j >= 0; j--) {
      c.save()
      c.rotate(j === 2 ? -.065 : j === 1 ? .1 : 0)
      block(-658, -348, 1328, 716, '#29160866')
      block(-664, -358, 1328, 716, j === 2 ? '#eedbb6' : j === 1 ? stock : paper)
      c.restore()
    }
    logo(-554, -253, 1.27)
    lettering(frame.event || 'The Lucky Post', 210, -259, 53, ink, 'Georgia,serif', 800, 0, 'center', 454)
    line(-602, -169, 602, -169, ink, 9)
    line(-602, -154, 602, -154, ink, 3)
    print(frame, impact)
    line(-604, 194, 604, 194, ink, 5)
    block(-605, 212, 1210, 102, ink)
    heavy(prizeLine(frame), -149, 259, 61, paper, 835, .015)
    mark(322, 263, 17, red)
    lettering(winners.length + ' 位', 455, 263, 60, paper, sans, 900, 0, 'center', 208)
    block(-664, -358, 1328, 716, grad(0, -358, 0, 358, [
      [0, '#a7824b09'], [.46, '#42250900'], [.496, '#4726101a'], [.5, '#fffedd59'],
      [.54, '#ffffff00'], [1, '#96583917'],
    ]))
    block(-664, -358, 1328, 716, grad(-664, 0, 664, 0, [
      [0, '#b18c4f10'], [.49, '#ffebba00'], [.5, '#512d0f12'], [.505, '#ffffff27'],
      [.58, '#fffdfa00'], [1, '#b8803510'],
    ]))
    c.translate(582, -277)
    c.rotate(.22 - .11 * land)
    burst(4, 7, 118, ink)
    burst(0, 0, 118, red)
    heavy('号外', 0, -5, 68, paper, 158)
    c.restore()
  }

  function confetti(reveal: number) {
    const colors = [ink, red, '#ffb203', paper]
    for (let i = 0; i < 73; i++) {
      const sign = i % 2 ? 1 : -1, j = rand(i + 14)
      const v = step(.45 + .1 * j, .9 + i * .001, reveal)
      if (v < .02) continue
      c.save()
      c.translate(800 + sign * (622 + 237 * rand(i + 8) * v + 103 * rand(i + 15)), 535 + 720 * v * v - 1370 * v * j)
      c.rotate(v * 12 + j * 2)
      block(-8, -15, 14, 27 * Math.sin(v * 7 + i), colors[i % 4])
      c.restore()
    }
  }

  let travel = 0, previous = 0
  return frame => {
    travel += Math.max(0, frame.elapsed - previous) * (.025 + 1.78 * frame.spin) * (1 - step(0, .25, frame.reveal))
    previous = frame.elapsed
    layer('newspaper', backdrop)
    if (frame.spin < 1) cover(frame)
    rolls(frame, travel)
    badge(frame)
    headline(frame)
    if (frame.reveal > .45) confetti(frame.reveal)
    if (grain && !frame.low) block(0, 0, W, H, grain)
  }
}

export default newspaper

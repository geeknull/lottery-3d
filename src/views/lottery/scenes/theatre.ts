import { H, W, pi, places, prizeLine, rand, sans, serif, step, type Art, type Frame, type ScenePainter } from '../stage/art'

const { abs, cos, min, sin } = Math
const sides = [-1, 1]
const braid = [[9, '#4b1a0b'], [6, '#b27132'], [2, '#ffe39e']] as const
const foil = ['#e7a443', '#ffdb80', '#fff6bf', '#c17d33']

function piping(c: CanvasRenderingContext2D) {
  for (const [width, color] of braid) {
    c.lineWidth = width
    c.strokeStyle = color
    c.stroke()
  }
}

// 顶幕的金边和流苏沿同一条抛物线下垂。
function valance({ c, grad, line }: Art, mid: number, w: number, h: number) {
  c.save()
  c.translate(mid, -9)
  c.beginPath()
  c.moveTo(-w, 0)
  c.quadraticCurveTo(0, h * 2, w, 0)
  c.closePath()
  c.save()
  c.shadowBlur = 24
  c.shadowColor = '#080005'
  c.shadowOffsetY = 15
  c.fillStyle = '#28030d'
  c.fill()
  c.clip()
  c.shadowColor = 'transparent'
  for (let j = 0; j < 6; j++) {
    const b = h * (1 - j * .183)
    c.beginPath()
    c.moveTo(-w, -12)
    c.quadraticCurveTo(0, 2 * b + 12, w, -12)
    c.closePath()
    c.fillStyle = grad(0, b - h * .38, 0, b, [
      [0, '#160208'], [.52, '#350210'], [.84, '#ac1730'], [.96, '#600617'], [1, '#29000c'],
    ])
    c.fill()
  }
  c.fillStyle = grad(-w, 0, w, 0, [
    [0, '#0d0108f5'], [.22, '#16010866'], [.5, '#ff6a4214'], [.78, '#16010866'], [1, '#0d0108f5'],
  ])
  c.fillRect(-w, 0, w * 2, h)
  c.restore()
  for (let x = -w; x < w; x += 3) {
    const y = h * (1 - (x / w) ** 2)
    line(x, y, x, y + 7 + rand(x) * 8, rand(x + 8) > .48 ? '#de9b51' : '#7a381d', 2)
  }
  c.beginPath()
  for (const y of [0, -9]) {
    c.moveTo(-w, y)
    c.quadraticCurveTo(0, h * 2 + y, w, y)
  }
  piping(c)
  c.restore()
}

// 启幕时同时收紧顶端、束带和裙摆。褶皱沿各自的曲线向束带汇聚。
function curtain({ c, grad, line, dot }: Art, open: number, low: boolean) {
  const wide = 610 - 280 * open, tie = 187 - 103 * open, tail = 336 - 180 * open
  function fold(u: number) {
    c.moveTo(wide * u, -40)
    c.bezierCurveTo((wide - 67) * u, 206, (tie + 162) * u, 473, tie * u, 552)
    c.bezierCurveTo(tie * u, 642, (tail - 17) * u, 780, tail * u, 936)
  }
  c.save()
  c.beginPath()
  fold(1)
  c.lineTo(-1, 936)
  c.lineTo(-1, -40)
  c.closePath()
  c.shadowBlur = 42
  c.shadowColor = '#040002'
  c.fillStyle = '#210008'
  c.fill()
  c.shadowColor = 'transparent'
  c.clip()
  const strands = low ? 17 : 36
  for (let i = 0; i < 9; i++) {
    const u = (i + rand(i) * .22) / 9, v = (i + 1 + rand(i + 1) * .22) / 9
    c.lineWidth = wide * (v - u) / strands + 1
    for (let j = 0; j < strands; j++) {
      const q = j / strands
      const lum = (.09 + .92 * sin(q * pi) ** 2.3) * (.7 + rand(i + 1) * .35)
      c.beginPath()
      fold(u + (v - u) * q)
      c.strokeStyle = `rgb(${25 + lum * 155},${1 + lum * 14},${12 + lum * 30})`
      c.stroke()
    }
  }
  c.fillStyle = grad(0, 0, 0, H, [
    [0, '#10010ace'], [.29, '#30000933'], [.43, '#ff805015'], [.61, '#19000bc7'], [.79, '#25000c36'], [1, '#0e0109ed'],
  ])
  c.fillRect(0, 0, wide, H)
  c.fillStyle = grad(0, 0, tie * 1.1, 0, [[0, '#130009c7'], [1, '#13000900']])
  c.fillRect(0, 0, tie * 1.1, H)
  c.restore()
  c.beginPath()
  fold(1)
  fold(.962)
  piping(c)
  c.beginPath()
  for (let i = 0; i < 4; i++) {
    c.moveTo(-7, 514 + i * 11)
    c.quadraticCurveTo(tie * .55, 569 + i * 10, tie + 5, 542 + i * 9)
  }
  const x = tie + 30
  c.moveTo(tie, 560)
  c.quadraticCurveTo(tie + 39, 594, x, 658)
  piping(c)
  for (let j = -17; j <= 17; j++) line(x + j * .4, 673, x + j, 742 - abs(j) * .33, j % 3 ? '#b66224' : '#ffd983', 1.7)
  const metal = grad(x - 10, 0, x + 10, 0, [[0, '#632812'], [.35, '#ffdf92'], [1, '#a05a21']])
  for (let j = 0; j < 3; j++) dot(x, 655 + j * 12, 10, metal)
}

function stage(art: Art, open: number, low: boolean) {
  const { c, grad, glow, dot, line, star } = art
  c.fillStyle = grad(0, 0, 0, H, [[0, '#070105'], [.34, '#21050a'], [.78, '#460d12'], [.86, '#190309'], [1, '#080306']])
  c.fillRect(0, 0, W, H)
  glow(800, 685, 960, 620, '#bc4216', .29 + .19 * open)
  for (let i = -40; i <= 40; i++) {
    const angle = i * .037
    line(800, 798, 800 + 1150 * sin(angle), 798 - 1150 * cos(angle), '#ffbd5a13', i % 4 === 0 ? 2 : .8)
  }
  c.fillStyle = grad(0, 748, 0, H, [[0, '#140206'], [.25, '#762a13'], [.52, '#39100c'], [1, '#080104']])
  c.fillRect(0, 748, W, H - 748)
  for (let i = -18; i <= 18; i++) {
    const x = 800 + i * 48
    line(x, 748, 800 + i * 87, H, '#07000188', 1.1)
    dot(x, 753, 4, '#ffdf99')
    glow(x, 755, 37, 19, '#ffb33f', .6)
    glow(800 + i * 52, 800, 12, 61, '#ffab48', .15)
  }
  glow(800, 411, 690 + open * 170, 374, '#190008', .79)
  for (const d of sides) {
    c.save()
    c.translate(800 + d * 800, 0)
    c.scale(-d, 1)
    curtain(art, open, low)
    c.restore()
  }
  for (const d of sides) valance(art, 800 + d * 370, 330, 167)
  for (const d of sides) valance(art, 800 + d * 761, 346, 217)
  valance(art, 800, 403, 117)
  for (const x of [383, 1217]) {
    glow(x, 80, 122, 104, '#ffab3b', .33)
    star(x, 80, 21, .96)
  }
}

// 灯位紧贴顶幕下沿，外侧两盏随侧幕向外移动。
function spotlight({ c, grad, glow }: Art, x: number, y: number, target: number, power: number) {
  const w = 224, h = 767 - y
  c.save()
  c.translate(x, y)
  c.transform(1, 0, (target - x) / h, 1, 0, 0)
  c.fillStyle = grad(-w, 0, w, 0, [
    [0, '#ffcd7000'], [.19, '#fda74727'], [.5, '#ffeeb296'], [.81, '#fda74727'], [1, '#ffcd7000'],
  ])
  c.globalAlpha *= power
  c.beginPath()
  c.moveTo(-6, 0)
  c.lineTo(-w, h)
  c.lineTo(w, h)
  c.lineTo(6, 0)
  c.fill()
  c.restore()
  glow(x, y, 67, 38, '#ffdf9f', power)
  glow(target, 766, w * 1.2, 36, '#ffb451', power)
}

function ornament({ line, grad, dot, star }: Art, y: number, w: number) {
  for (const d of sides) {
    const x = 800 + d * w
    line(800 + d * 33, y, x, y, grad(800, y, x, y, [[0, '#fbc979'], [1, '#e48d3620']]), 1.6)
    line(800 + d * 39, y + 5, 800 + d * w * .75, y + 5, '#ffc87966', .8)
    dot(800 + d * 26, y, 2.5, '#ffdd8e')
  }
  star(800, y, 18, .93)
}

function gold({ c, grad, lettering }: Art, text: string, x: number, y: number, size: number, width: number, gap: number) {
  const ink = grad(0, y - size / 2, 0, y + size / 2, [
    [0, '#fffad6'], [.22, '#ffeca8'], [.43, '#f5c678'], [.5, '#f9d993'], [.58, '#fff7c5'], [.83, '#edb15e'], [1, '#ac5824'],
  ])
  c.save()
  c.shadowColor = '#170305'
  c.shadowBlur = 12
  lettering(text, x, y + 4, size, '#7e351b', serif, 800, gap, 'center', width)
  c.shadowBlur = 0
  lettering(text, x, y, size, ink, serif, 800, gap, 'center', width)
  c.restore()
}

function awards(art: Art, frame: Frame) {
  const { c, alpha, glow, lettering, line, star } = art
  const { winners, reveal, compact, low, elapsed } = frame
  const n = winners.length
  // 更大的名单由宿主显示可滚动总榜，进入分组近景后再绘制姓名。
  if (!n || n > 12) return
  const solo = n === 1, dense = n > 10
  alpha(step(.24, .51, reveal), () => {
    lettering('恭喜获奖', 800, dense ? 189 : 211, compact ? 54 : 32, '#ffd187', serif, 700, 13)
    gold(art, prizeLine(frame), 800, dense ? 262 : 302, solo ? 56 : 62, 790, 5)
    ornament(art, dense ? 322 : 366, 264)
  })
  winners.forEach(({ name, label }, i) => {
    const { x, y, cols } = places(n, i)
    const dx = min(442, 1200 / cols)
    const a = step(.43 + .15 * i / n, .84 + .15 * i / n, reveal)
    const px = 800 + x * dx, py = 528 + y * (dense ? 120 : 129) + (1 - a) * 37
    const tag = label.slice(name.length)
    const width = solo ? 900 : dx * .9
    alpha(a, () => {
      glow(px, py, solo ? 436 : 164, solo ? 173 : 84, '#ffad42', .16)
      if (solo) {
        gold(art, name, px, py - (tag ? 39 : 0), tag ? 142 : 177, width, 9)
        if (tag) lettering(tag, px, py + 83, 48, '#ffdf9f', sans, 600, 1, 'center', width)
        ornament(art, 672, 346)
      } else {
        const size = tag ? 58 : min(dx * .28, dense ? 72 : 87)
        gold(art, name, px, py - (tag ? 16 : 0), size, width, 3)
        if (tag) lettering(tag, px, py + 37, 30, '#ffdf9f', sans, 600, 0, 'center', width)
        else {
          line(px - 63, py + 55, px + 63, py + 55, '#fcc97888')
          star(px, py + 55, 7, .9)
        }
      }
    })
  })
  const t = elapsed / 1000
  alpha(step(.21, .64, reveal), () => {
    for (let i = 0; i < (low ? 84 : 170); i++) {
      const x = rand(i + 591) * W + sin(t * 2 + i) * 29
      const y = (rand(i + 250) * H + t * (53 + rand(i + 178) * 54) + reveal * 156) % H
      if (y > 152 && y < 726 && abs(x - 800) < (solo ? 480 : 633)) continue
      c.save()
      c.translate(x, y)
      c.rotate(i + t * 1.8)
      c.fillStyle = foil[i % foil.length]
      c.fillRect(-2, -3, 5 * cos(t * 3 + i), 4 + rand(i + 10) * 10)
      c.restore()
      if (i % 12 === 0) star(x, y, 9, .7)
    }
  })
}

const theatre: ScenePainter = art => {
  const { layer, dot, alpha, glow, star, lettering } = art
  return frame => {
    const { elapsed, reveal, phase, count, population, compact, low } = frame
    const t = elapsed / 1000, open = step(.04, .67, reveal)
    // 只缓存帷幕的两个静止姿态。过渡帧直接绘制，名单和扫光始终在底图之外。
    if (open === 0 || open === 1) layer(open ? 'open' : 'closed', () => stage(art, open, low))
    else stage(art, open, low)
    for (const d of sides) {
      const offset = 265 + 155 * open
      const y = 158 - 167 * ((offset - 370) / 330) ** 2
      spotlight(art, 800 + d * offset, y, 800 + d * (127 + 302 * open + 97 * cos(t * 1.13)), .2 + .2 * open)
      spotlight(art, 800 + d * 134, 96, 800 - d * (118 + 86 * sin(t * 1.62)), .1 + .12 * open)
    }
    for (let j = 0; j < (low ? 78 : 184); j++) {
      const y = (rand(413 + j) * H + H - t * (14 + 23 * rand(j + 55)) % H) % H
      dot(rand(j) * W, y, rand(j + 3) * 1.7 + .4, '#ffdb8380')
    }
    const flash = sin(pi * step(.06, .6, reveal))
    if (flash > .01) {
      glow(800, 435, 608, 410, '#f49a41', .46 * flash)
      glow(800, 430, 482, 7, '#fff4b7', .45 * flash)
      star(800, 430, 36 * flash, flash)
    }
    alpha(1 - step(.02, .3, reveal), () => {
      const moving = phase !== 'idle' && population > 0
      const headline = moving ? frame.person(Math.floor(elapsed / 110)).name : frame.title
      const kicker = moving ? prizeLine(frame) : count ? '即将揭晓' : '本轮已结束'
      lettering(kicker, 800, 275, compact ? 61 : 43, '#ffe1a3', serif, 600, 8, 'center', 680)
      ornament(art, 335, 246)
      gold(art, headline || frame.event, 800, 465, moving ? 156 : 118, moving ? 740 : 898, 10)
      ornament(art, 586, 270)
      const caption = count ? (moving ? '抽奖中' : '本轮抽取') + '  ·  ' + count + ' 位' : '暂无可抽名额'
      lettering(caption, 800, 651, compact ? 55 : 34, '#ffdf9f', sans, 500, 5)
    })
    awards(art, frame)
  }
}

export default theatre

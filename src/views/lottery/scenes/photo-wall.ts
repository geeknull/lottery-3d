import {
  H, W, lerp, pi, places, prizeLine, rand, sans, step,
  type Frame, type Person, type ScenePainter,
} from '../stage/art'

const blue = '#1039c6'
const deep = '#142460'
const lemon = '#ffdb32'
const milk = '#fffdfa'
const papers = ['#ffbdcd', '#4adbc4', '#ff993f', '#b1a7ff', '#ffc3a6', '#e0f26b', '#83dffe', '#ff737f']
const heart = [
  '01110001110',
  '11111011111',
  '11111111111',
  '01111111110',
  '00111111100',
  '00011111000',
  '00001110000',
  '00000100000',
]

const photoWall: ScenePainter = ({ c, avatar, alpha, dot, glow, line, lettering, layer }) => {
  function paper(x: number, y: number, w: number, h: number, color: string, r = 0) {
    c.fillStyle = color
    c.beginPath()
    c.roundRect(x, y, w, h, r)
    c.fill()
  }

  function spark(x: number, y: number, r: number, color: string, angle: number) {
    c.save()
    c.translate(x, y)
    c.rotate(angle)
    c.beginPath()
    c.moveTo(0, -r)
    for (let j = 0; j < 4; j++) {
      c.quadraticCurveTo(0, 0, r, 0)
      c.rotate(pi / 2)
    }
    c.fillStyle = color
    c.fill()
    c.restore()
  }

  function backdrop() {
    paper(0, 0, W, H, blue)
    glow(800, 480, 990, 770, '#198bff', .92)
    c.save()
    c.translate(800, 450)
    c.rotate(-.14)
    for (let j = -10; j <= 10; j++) {
      line(j * 90, -700, j * 90, 700, '#b7dfff2b', 2)
      line(-990, j * 90, 990, j * 90, '#b7dfff2b', 2)
    }
    c.restore()
  }

  function portrait(person: Person) {
    const image = avatar(person)
    const tone = person.id.charCodeAt(person.id.length - 1) || person.name.charCodeAt(0) || 0
    paper(-100, -100, 200, 200, papers[tone % papers.length])
    if (image && image.naturalWidth && image.naturalHeight) {
      const w = image.naturalWidth, h = image.naturalHeight, size = Math.min(w, h)
      // 没有显式宽高的 SVG 用目标框渲染，避免按默认固有尺寸裁掉首字。
      if (w === h || image.src.startsWith('data:image/svg')) c.drawImage(image, -100, -100, 200, 200)
      else c.drawImage(image, (w - size) / 2, (h - size) / 2, size, size, -100, -100, 200, 200)
    } else {
      // 外链图片未就绪或离线时保留身份，避免把其他人的头像放进中奖照。
      dot(0, 0, 74, '#ffffff77')
      lettering(Array.from(person.name)[0] || '★', 0, 0, 94, deep, sans, 800, 0, 'center', 133)
    }
  }

  function photo(person: Person, x: number, y: number, width: number, angle: number, flip = 1, winner = false) {
    c.save()
    c.translate(x, y)
    c.rotate(angle)
    c.scale(width / 220 * flip, width / 220)
    paper(-108, -129, 220, 282, '#031b7d77', 5)
    paper(-110, -137, 220, 274, milk, 5)
    c.translate(0, -27)
    portrait(person)
    lettering(winner ? person.label : person.name, 0, 131, 43, deep, sans, 800, 0, 'center', 199)
    c.restore()
  }

  // 只绘制固定数量的照片，换面时才改变参与者。旋转不读写抽奖随机流。
  function wall(frame: Frame, zoom: number, turns: number) {
    if (!frame.population) return
    const fold = frame.spin
    const stride = frame.population > 11 ? 11 : 1
    const scale = 1 + .35 * zoom - .095 * fold
    c.save()
    c.translate(800, 450)
    c.scale(scale, scale)
    c.rotate(-.095 * (1 - fold) + .034 * Math.sin(frame.elapsed * .006) * fold)
    for (let y = 0; y < heart.length; y++) {
      for (let x = 0; x < heart[y].length; x++) {
        const inHeart = heart[y][x] === '1'
        const id = y * 11 + x
        const d = inHeart ? fold : fold * 4
        const cx = lerp((x - 5) * 194, (x - 5) * 107, d)
        const cy = lerp((y - 3.5) * 234, (y - 3.5) * 119, d)
        const width = lerp(181, 89, fold) * (inHeart ? 1 : 1 - fold)
        if (width < 1 || Math.abs(cy) * scale > 670 || Math.abs(cx) * scale > 980) continue
        const t = turns + rand(id) * .9
        const index = id + Math.floor(t) * stride
        const flip = lerp(1, .08 + .92 * Math.abs(Math.sin(pi * t)) ** .36, fold * (1 - zoom))
        photo(frame.person(index), cx, cy, width, .045 * Math.sin(frame.elapsed * .003 + id), flip)
      }
    }
    c.restore()
  }

  function labels(frame: Frame, twist: number) {
    const intro = 1 - step(0, .68, frame.spin)
    alpha(intro, () => {
      c.translate(800, 446)
      c.scale(intro, intro)
      c.rotate(.04)
      paper(-412, -207, 824, 430, '#101e7277', 47)
      paper(-410, -220, 820, 434, lemon, 48)
      paper(-398, -208, 796, 410, blue, 40)
      lettering(frame.event || '全员合影', 0, -146, 48, milk, sans, 700, 4, 'center', 700)
      lettering(frame.title, 0, -18, 172, lemon, sans, 900, 6, 'center', 536)
      const subtitle = [frame.gift, '本轮 ' + frame.count + ' 位'].filter(Boolean).join('  ·  ')
      lettering(subtitle, 0, 128, 58, milk, sans, 700, 1, 'center', 710)
      for (const side of [-1, 1]) spark(322 * side, -20, 51, milk, twist)
    })
    alpha(step(.5, .95, frame.spin) * (1 - step(0, .15, frame.reveal)), () => {
      c.translate(800, 448)
      c.rotate(-.048)
      paper(-266, -66, 532, 146, deep, 70)
      paper(-266, -77, 532, 146, lemon, 70)
      lettering(frame.title + ' 抽奖中', 0, -10, 69, deep, sans, 900, 3, 'center', 470)
    })
  }

  function shutter() {
    for (const x of [-1, 1]) {
      for (const y of [-1, 1]) {
        const a = 800 + 648 * x, b = 450 + 348 * y
        line(a, b, a - 100 * x, b, milk, 13)
        line(a, b, a, b - 100 * y, milk, 13)
      }
    }
    dot(800, 450, 159, milk)
    dot(800, 450, 146, deep)
    dot(800, 450, 116, blue)
    lettering('咔嚓', 800, 443, 90, lemon, sans, 900, 0, 'center', 206)
  }

  function winners(frame: Frame, land: number, twist: number) {
    const n = frame.winners.length
    if (!n || n > 12) return
    c.translate(800, 440)
    c.scale(.64 + .36 * land, .64 + .36 * land)
    if (n === 1) {
      // 单人中奖照两侧只放星光，不再展示其他参与者的正面照片。
      for (const side of [-1, 1]) {
        spark(side * 376, 5, 106, lemon, twist)
        spark(side * 512, -192, 52, milk, twist)
        spark(side * 548, 259, 73, milk, -twist)
        spark(side * 662, 64, 31, '#9df7fa', twist)
      }
      c.save()
      c.rotate(-.055 + .022 * step(.42, 1, frame.reveal))
      photo(frame.winners[0], 0, 60, 493, 0, 1, true)
      c.rotate(.096)
      paper(-100, -279, 200, 53, '#ffde2fe8')
      c.restore()
    } else {
      frame.winners.forEach((person, i) => {
        const { x, y, cols, rows } = places(n, i)
        const width = Math.min(432, 1320 / cols, 480 / rows)
        const fly = step(.34 + .011 * i, .68 + .011 * i, frame.reveal)
        photo(person, x * width * 1.135, 66 + y * width * 1.39 + 495 * (1 - fly), width,
          .04 * Math.sin(i * 7 + 1), 1, true)
      })
    }
    paper(-555, -399, 1110, 107, lemon, 56)
    lettering(prizeLine(frame) + '  ·  ' + n + ' 位', 0, -350, 57, deep, sans, 800, 1, 'center', 1028)
  }

  let turns = 0, previous = 0
  return frame => {
    const { reveal, elapsed } = frame
    const zoom = step(0, .31, reveal), land = step(.31, .67, reveal)
    const twist = .16 + Math.sin(elapsed * .003) * .17
    turns += Math.max(0, elapsed - previous) * frame.spin * (1 - zoom) / 510
    previous = elapsed
    layer('photo-wall', backdrop)
    for (let i = 0; i < 23; i++) {
      spark(rand(i) * W, rand(i + 81) * H, 11 + 18 * rand(i + 3), i % 3 ? '#93b8ff' : lemon, twist)
    }
    alpha(1 - land, () => wall(frame, zoom, turns))
    labels(frame, twist)
    alpha(zoom * (1 - land), shutter)
    alpha(land, () => winners(frame, land, twist))
    alpha(step(.26, .35, reveal) * (1 - step(.35, .56, reveal)), () => paper(0, 0, W, H, milk))
  }
}

export default photoWall

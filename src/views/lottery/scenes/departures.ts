import { clamp, H, pi, prizeLine, rand, sans, step, W, type Frame, type Person, type ScenePainter } from '../stage/art'

const { floor, max, min, sin } = Math
const amber = '#ffc52e', paper = '#f5f0e3', green = '#56e39a', ink = '#0b0d10'
const upper = '#272c34', lower = '#1d2128'
const left = 176, right = 1424, top = 232, rows = 7, pitch = 68

// 翻牌大屏。每格由上下两片组成，换字时上片折下，露出下一个字。
const departures: ScenePainter = ({ c, alpha, glow, grad, dot, line, layer, lettering }) => {
  let last = 0, turn = 0

  function traveller(x: number, y: number, s: number, luggage: boolean) {
    c.save()
    c.translate(x, y)
    c.scale(s, s)
    dot(0, -158, 17, ink)
    c.fillStyle = ink
    c.beginPath()
    c.roundRect(-27, -138, 54, 82, 19)
    c.roundRect(-22, -72, 19, 80, 7)
    c.roundRect(4, -72, 19, 80, 7)
    if (luggage) {
      c.roundRect(44, -58, 42, 62, 6)
      c.roundRect(51, -96, 4, 42, 1)
      c.roundRect(74, -96, 4, 42, 1)
      c.roundRect(51, -98, 27, 5, 2)
    }
    c.fill()
    c.restore()
  }

  function hall() {
    c.fillStyle = grad(0, 0, 0, H, [[0, '#0c1420'], [.5, '#21354a'], [.79, '#d98a5c'], [.86, '#ffcf8e'], [.862, '#2a2a33'], [1, '#0b0c11']])
    c.fillRect(0, 0, W, H)
    glow(1180, 770, 620, 180, '#ffd694', .8)
    for (let i = 0; i <= 8; i++) line(i * 200, 0, i * 200, 776, '#0a1019', i % 2 ? 7 : 15)
    line(0, 690, W, 690, '#0a1019', 8)
    // 抛光地面映出窗外余晖。
    c.fillStyle = grad(0, 776, 0, H, [[0, '#6c4a3f'], [.35, '#2a2229'], [1, '#0a0b10']])
    c.fillRect(0, 776, W, H - 776)
    for (let i = 0; i <= 8; i++) glow(i * 200 + 100, 800, 64, 30, '#ffc27a', .28)
    c.fillStyle = ink
    for (const x of [420, 1180]) c.fillRect(x - 7, 0, 14, 110)
    // 屏体
    c.save()
    c.shadowColor = '#000c'
    c.shadowBlur = 46
    c.shadowOffsetY = 20
    c.fillStyle = '#0e1115'
    c.beginPath()
    c.roundRect(134, 66, 1332, 668, 14)
    c.fill()
    c.restore()
    c.strokeStyle = '#3c434d'
    c.lineWidth = 2
    c.stroke()
    const crowd: [number, number, boolean][] = [[58, 1.12, true], [196, .98, false], [260, 1.02, true], [1330, .97, true], [1450, 1.06, false], [1540, 1.18, true]]
    for (const [x, s, bag] of crowd) traveller(x, 893, s, bag)
  }

  function plane(x: number, y: number, s: number) {
    c.save()
    c.translate(x, y)
    c.rotate(pi / 4)
    c.scale(s, s)
    c.fillStyle = ink
    c.beginPath()
    c.ellipse(0, 0, 4.4, 25, 0, 0, pi * 2)
    c.moveTo(-3, -7)
    c.lineTo(-25, 9)
    c.lineTo(-25, 14)
    c.lineTo(0, 6)
    c.lineTo(25, 14)
    c.lineTo(25, 9)
    c.lineTo(3, -7)
    c.moveTo(-2, 14)
    c.lineTo(-10, 22)
    c.lineTo(-10, 26)
    c.lineTo(0, 22)
    c.lineTo(10, 26)
    c.lineTo(10, 22)
    c.lineTo(2, 14)
    c.fill()
    c.restore()
  }

  function leaf(text: string, x: number, y: number, w: number, h: number, size: number, color: string, head: boolean, fold: number) {
    if (fold < .02) return
    c.save()
    c.translate(x + w / 2, y + h / 2)
    c.scale(1, fold)
    c.beginPath()
    c.rect(-w / 2, head ? -h / 2 : 0, w, h / 2)
    c.clip()
    c.fillStyle = head ? upper : lower
    c.fillRect(-w / 2, -h / 2, w, h)
    if (text) lettering(text, 0, h * .035, size, color, sans, 700, 0, 'center', w * .9)
    if (fold < 1) {
      c.fillStyle = '#000'
      c.globalAlpha *= (1 - fold) * .55
      c.fillRect(-w / 2, -h / 2, w, h)
    }
    c.restore()
  }

  function flap(text: string, before: string, p: number, x: number, y: number, w: number, h: number, size: number, color = paper) {
    if (p <= 0 || p >= 1) {
      c.fillStyle = upper
      c.fillRect(x, y, w, h / 2)
      c.fillStyle = lower
      c.fillRect(x, y + h / 2, w, h / 2)
      const shown = p >= 1 ? text : before
      if (shown) lettering(shown, x + w / 2, y + h * .535, size, color, sans, 700, 0, 'center', w * .9)
    } else {
      leaf(text, x, y, w, h, size, color, true, 1)
      leaf(before, x, y, w, h, size, color, false, 1)
      if (p < .5) leaf(before, x, y, w, h, size, color, true, 1 - 2 * p)
      else leaf(text, x, y, w, h, size, color, false, 2 * p - 1)
    }
    c.fillStyle = '#ffffff17'
    c.fillRect(x, y, w, 1.4)
    // 小字的分割线收细，避免看成删除线。
    c.fillStyle = h > 120 ? '#08090b' : '#08090b8c'
    c.fillRect(x, y + h / 2 - h * .009, w, max(1.2, h * .018))
  }

  const letter = (person: Person, i: number) => Array.from(person.name)[i] ?? ''

  // 每行整体换人，相邻格依次落下。
  function name(person: Person, before: Person, clock: (i: number) => number, x: number, y: number, cells: number, w: number, h: number, size: number, color = paper) {
    const wide = Array.from(person.name).length > cells || Array.from(before.name).length > cells
    if (wide) {
      flap(person.name, before.name, clock(0), x, y, cells * w - 5, h, size, color)
      return
    }
    for (let i = 0; i < cells; i++) flap(letter(person, i), letter(before, i), clock(i), x + i * w, y, w - 5, h, size, color)
  }

  function headings(y: number) {
    lettering('序号', left + 48, y, 24, '#a7afba', sans, 500, 2)
    lettering('旅客', left + 176, y, 24, '#a7afba', sans, 500, 2, 'left')
    lettering('状态', right - 154, y, 24, '#a7afba', sans, 500, 2)
  }

  function timetable(f: Frame) {
    const { elapsed, spin, reveal, population } = f
    const clear = step(.02, .2, reveal)
    headings(194)
    for (let row = 0; row < rows; row++) {
      const y = top + row * pitch
      const lit = f.phase !== 'idle'
      // 待机时整屏逐行轮换，转动时所有行连续翻动。
      const cycle = rows * 760
      const at = elapsed + cycle * 40 - row * 760
      const shown = floor(at / cycle), since = at % cycle
      const speed = turn + rand(row + 7) * 5
      const base = lit ? floor(speed) : shown
      const person = f.person(base * rows + row), before = f.person((base - 1) * rows + row)
      const clock = (i: number) => lit
        ? clamp((speed - base) * 1.7 - i * .07)
        : clamp((since - i * 55) / 260)
      const blank: Person = { ...person, name: '' }
      const out = clamp((clear - row * .06) * 1.8)
      const no = String(row + 1).padStart(2, '0')
      flap(out > 0 ? '' : no[0], no[0], out, left, y, 45, 58, 38, amber)
      flap(out > 0 ? '' : no[1], no[1], out, left + 50, y, 45, 58, 38, amber)
      if (out > 0) name(blank, person, () => out, left + 176, y, 10, 73, 58, 44)
      else if (population) name(person, before, clock, left + 176, y, 10, 73, 58, 44)
      else name(blank, blank, () => 1, left + 176, y, 10, 73, 58, 44)
      const state = lit ? '呼叫中' : '候机'
      flap(out > 0 ? '' : state, lit ? '候机' : state, out > 0 ? out : lit ? step(.1, .8, spin) : 1, right - 254, y, 200, 58, 32, lit ? amber : '#c9d0d8')
      const blink = lit && !clear && sin(elapsed / 90 + row) > 0
      dot(right - 18, y + 29, 9, blink ? amber : '#3a414b')
      if (blink) glow(right - 18, y + 29, 34, 34, amber, .7)
    }
  }

  function boarding(f: Frame) {
    const { winners, reveal } = f
    const n = winners.length
    if (!n || n > 12 || reveal < .2) return
    const solo = n === 1
    const settle = (row: number, i: number) => clamp((reveal - .24 - row * .4 / max(4, n) - i * .026) / .1)
    alpha(step(.2, .34, reveal), () => {
      lettering(solo ? '请以下旅客登机' : '请以下 ' + n + ' 位旅客登机', left, 194, 30, '#c9d0d8', sans, 500, 3, 'left')
      lettering(prizeLine(f), right, 194, 38, amber, sans, 700, 3, 'right', 640)
    })
    const lamp = (x: number, y: number, on: number) => {
      dot(x, y, 9, on >= 1 ? green : '#3a414b')
      if (on >= 1) glow(x, y, 36, 36, green, .75)
    }
    if (solo) {
      const { name: full, label } = winners[0]
      const chars = Array.from(full)
      const wide = chars.length > 7
      const cells = wide ? 1 : chars.length
      const w = wide ? 1180 : min(292, 1236 / cells), h = min(344, wide ? 300 : w * 1.22)
      const x = 800 - w * cells / 2, y = 420 - h / 2
      for (let i = 0; i < cells; i++) {
        const p = clamp((reveal - .3 - i * .11) / .15)
        // 落定前多翻几张，让每一格都有停住的瞬间。
        const spinCell = p <= 0 ? f.person(floor(turn * 2) + i * 3) : null
        flap(wide ? full : chars[i], letter(spinCell ?? f.person(i), 0), p || clamp((turn * 2) % 1), x + i * w + 5, y, w - 10, h, wide ? 170 : w * .74, p >= 1 ? '#fffaf0' : paper)
      }
      const tag = label.slice(full.length).replace(/[（）]/g, '')
      const done = step(.78, .92, reveal)
      alpha(done, () => {
        lettering(tag || '恭喜获奖', 800, 664, 46, green, sans, 600, tag ? 1 : 12, 'center', 1000)
        for (const side of [-1, 1]) lamp(800 + side * (tag ? 270 : 190), 664, 1)
      })
      return
    }
    const cols = n > 6 ? 2 : 1
    const lines = Math.ceil(n / cols)
    const h = min(88, 462 / lines - 10), gap = 480 / lines
    const span = (right - left - (cols - 1) * 44) / cols
    winners.forEach(({ name: full, label }, i) => {
      const col = floor(i / lines), row = i % lines
      const x = left + col * (span + 44), y = top + row * gap + (gap - h) / 2 - 4
      const no = String(i + 1).padStart(2, '0')
      const cells = cols === 2 ? 5 : 8
      const w = cols === 2 ? 68 : 88
      const nx = x + (cols === 2 ? 88 : 132)
      flap(no, '', settle(i, 0), x, y, cols === 2 ? 74 : 108, h, min(42, h * .56), amber)
      const target: Person = winners[i]
      const running = f.person(floor(turn) + i * 5)
      name(target, running, k => settle(i, k + 1), nx, y, cells, w, h, min(cols === 2 ? 48 : 62, h * .72), '#fffaf0')
      const done = settle(i, cells)
      const tag = label.slice(full.length).replace(/[（）]/g, '')
      const sx = nx + cells * w + 8
      const sw = x + span - sx - 40
      flap(tag || '登机', '呼叫中', done, sx, y, sw, h, min(cols === 2 ? 25 : 36, h * .5), done >= .5 ? green : amber)
      lamp(x + span - 14, y + h / 2, done)
    })
  }

  return f => {
    const dt = clamp((f.elapsed - last) / 100) * .1
    last = f.elapsed
    turn += dt * (1.2 + 6.6 * f.spin) * (1 - step(.7, 1, f.reveal))
    layer('hall', hall)
    c.fillStyle = amber
    c.beginPath()
    c.roundRect(134, 66, 1332, 88, [14, 14, 0, 0])
    c.fill()
    plane(192, 110, 1)
    lettering(f.event || '幸运出发', 244, 112, 44, ink, sans, 800, 3, 'left', 560)
    const caption = f.count ? f.title + '　本次 ' + f.count + ' 位' : f.title + '　本轮已结束'
    lettering(f.reveal ? '登机口开放' : caption, 1420, 112, 36, ink, sans, 700, 2, 'right', 560)
    if (f.reveal < .22) timetable(f)
    boarding(f)
    if (f.reveal >= .2 && f.winners.length > 12) headings(194)
    // 屏面反光扫过
    const sweep = (f.elapsed / 5200) % 1
    if (!f.reduced && !f.low) {
      c.save()
      c.beginPath()
      c.rect(136, 156, 1328, 576)
      c.clip()
      c.translate(-400 + sweep * 2600, 0)
      c.transform(1, 0, -.36, 1, 0, 0)
      c.fillStyle = grad(0, 0, 190, 0, [[0, '#ffffff00'], [.5, '#ffffff0b'], [1, '#ffffff00']])
      c.fillRect(0, 150, 190, 590)
      c.restore()
    }
  }
}

export default departures

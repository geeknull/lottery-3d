import { H, W, clamp, pi, places, prizeLine, rand, sans, step, tau, type Frame, type ScenePainter } from '../stage/art'

const { cos, sin, min, floor } = Math
const ice = '#87f9ff'
const white = '#eeffff'
const blue = '#1dbbff'
const sides = [-1, 1]

const corridor: ScenePainter = ({ c, alpha, glow, grad, layer, line, star, lettering }) => {
  let distance = 0
  let previous = 0

  function background() {
    c.fillStyle = '#030b1c'
    c.fillRect(0, 0, W, H)
    glow(800, 450, 1080, 667, '#045782', .78)
    glow(800, 450, 560, 385, '#030b1c', 1)
  }

  // 两面墙以相同的纵深分层，墙上字牌的上下缘都指向屏幕中心的消失点。
  function wall(frame: Frame, side: number, column: number, r: number) {
    const x = 340 * side * r
    for (let row = -4; row <= 4; row++) {
      const y = row * 42.5 * r
      const beam = cos(column * 3 + row * 2.7 + distance * .54) > .88
      c.save()
      c.translate(x, y)
      c.transform(.49 * r, .49 * r * y / x, 0, r, 0, 0)
      c.fillStyle = beam ? '#039ccb' : '#123957'
      c.strokeStyle = beam ? white : '#63dfeeb0'
      c.lineWidth = 1.1
      c.fillRect(-44, -18, 88, 36)
      c.strokeRect(-44, -18, 88, 36)
      if (beam) glow(0, 0, 89, 37, '#29eefe', .51)
      if (frame.population) {
        const index = 18 * column + (side > 0 ? 9 : 0) + row + 4
        lettering(frame.person(index).name, 0, 1, 21, white, sans, 550, 0, 'center', 81)
      }
      c.restore()
    }
  }

  function tunnel(frame: Frame) {
    const { spin, reveal, low } = frame
    const grow = 1 + step(.18, .48, reveal) * 1.65
    c.save()
    c.translate(800, 450)
    c.scale(grow, grow)
    c.rotate(.065 * spin * sin(distance * .61))
    for (let j = -1; j < 8; j++) {
      const z = j + distance % 1
      const r = 1.142 ** z, x = 340 * r, y = 198 * r
      if (x * grow > 922) break
      const column = floor(distance) + 7 - j
      c.lineWidth = 1.5
      c.strokeStyle = '#3defff2e'
      c.strokeRect(-x, -y, x * 2, y * 2)
      if (z < 0) continue
      alpha(step(0, 1.4, z), () => {
        for (const side of sides) {
          wall(frame, side, column, r)
          line(-x, side * y, x, side * y, '#48f7ff85', 2)
          line(-x, side * y * 1.029, x, side * y * 1.029, '#75eaff47', 1.5)
          if (column % 3 !== 0) continue
          for (const d of sides) {
            glow(x * .64 * d, y * side, 133 * r, 16 * r, blue, .95)
            line(x * .42 * d, y * side, x * .86 * d, y * side, '#c8ffff', 3 * r)
          }
        }
      })
    }
    for (const side of sides) for (const sign of sides) {
      glow(375 * side, 216 * sign, 366, 67, '#38efff', .47)
      glow(375 * side, 216 * sign, 230, 8, white, .98)
      star(375 * side, 216 * sign, 18)
      for (let l = 0; l <= 17; l++) {
        const v = side * l / 17
        line(v * 340, sign * 198, v * 992, sign * 578, '#79f7ff65', l === 17 ? 4 : 1)
        if (l % 3 === 0) line(v * 366, sign * 213, v * 927, sign * 542, '#90fff925', 8)
      }
    }
    for (let j = 0; j < (low ? 85 : 315); j++) {
      const t = tau * rand(j + 79), r = ((rand(j + 180) + distance * .17) % 1) * .85 + .4
      const x = cos(t) * 900, y = sin(t) * 503
      const end = r + .007 + spin * .072
      line(x * r, y * r, x * end, y * end, '#88f5ff7f', 1.1 + 2 * rand(j))
    }
    for (let i = 0; i < 2; i++) {
      const t = (distance * .16 + i * .5) % 1, r = 2.66 ** t
      alpha(spin * sin(t * pi), () => {
        c.lineWidth = 12 * r
        c.strokeStyle = '#0df1ff3c'
        c.strokeRect(-359 * r, -208 * r, 718 * r, 416 * r)
        c.lineWidth = 3 * r
        c.strokeStyle = ice
        c.strokeRect(-359 * r, -208 * r, 718 * r, 416 * r)
      })
    }
    c.restore()
  }

  function chamfer(w: number, h: number, d: number) {
    c.beginPath()
    c.moveTo(-w + d, -h)
    c.lineTo(w, -h)
    c.lineTo(w, h - d)
    c.lineTo(w - d, h)
    c.lineTo(-w, h)
    c.lineTo(-w, -h + d)
    c.closePath()
  }

  function plaque(label: string, w: number, h: number, solo: boolean) {
    const d = solo ? 46 : 21
    for (const s of sides) {
      glow(w * s, 0, solo ? 68 : 36, h * 1.56, blue, .53)
      glow(0, h * s, w * 1.31, 22, blue, .74)
    }
    chamfer(w, h, d)
    c.fillStyle = grad(0, -h, 0, h, [[0, '#39d6fb88'], [.16, '#05456bdb'], [.55, '#03213bec'], [.84, '#054467d8'], [1, '#45f7ffaa']])
    c.fill()
    c.strokeStyle = ice
    c.lineWidth = 2.5
    c.stroke()
    chamfer(w - 9, h - 9, d - 4)
    c.strokeStyle = '#92ffff52'
    c.lineWidth = 1.5
    c.stroke()
    for (const s of sides) {
      line(s * w, -s * h, s * w, s * (h - d), white, 4)
      line(s * w, -s * h, s * (w - d), -s * h, white, 5)
      glow(s * w, -s * h, 57, 16, white, .73)
      for (let j = 0; j < 5; j++) line(j * 11 - 25, s * (h - 15), j * 11 - 19, s * (h - 24), ice, 3)
    }
    lettering(label, 0, 1, solo ? 194 : min(w * .51, h * .74), white, sans, 700, solo ? 26 : 3, 'center', w * 1.73)
  }

  function portal() {
    for (let j = 0; j < 8; j++) {
      const r = 1 + j * j * .016
      c.lineWidth = 1.5
      c.strokeStyle = '#56dcff31'
      c.strokeRect(800 - 723 * r, 450 - 353 * r, 1446 * r, 706 * r)
    }
    for (const s of sides) {
      const y = 450 + s * 353
      glow(800, y, 860, 145, blue, .4)
      glow(800, y, 660, 8, white, .85)
      for (let j = -10; j <= 10; j++) {
        const v = j * .1
        line(800 + 723 * v, y, 800 + 1030 * v, 450 + 503 * s, '#66deff66', 1.4)
        line(800 + 723 * s, 450 + 353 * v, 800 + 1030 * s, 450 + 503 * v, '#66deff66', 1.4)
      }
      for (const sign of sides) {
        glow(800 + 723 * sign, y, 183, 51, blue, .6)
        star(800 + 723 * sign, y, 23)
      }
    }
  }

  function present(frame: Frame) {
    const { winners, reveal } = frame
    const solo = winners.length === 1
    alpha(step(.39, .7, reveal), () => {
      lettering(prizeLine(frame), 800, 181, 62, white, sans, 600, 3, 'center', 1260)
    })
    winners.forEach(({ label }, i) => {
      const { x, y, cols, rows } = places(winners.length, i)
      const v = step(.4 + i * .01, .87 + i * .01, reveal)
      const z = .06 + .94 * v
      const dx = min(520, 1410 / cols), dy = rows === 3 ? 179 : 253
      alpha(step(.04, .58, v), () => {
        c.translate(800 + x * dx * z, 450 + (51 + y * dy) * z)
        c.scale(z, z)
        plaque(label, solo ? 470 : .44 * dx, solo ? 202 : .414 * dy, solo)
      })
    })
  }

  return frame => {
    const { elapsed, spin, reveal, title, count, gift, winners } = frame
    const dt = clamp((elapsed - previous) / 100) * .1
    previous = elapsed
    distance += dt * (.37 + 5.1 * spin) * (1 - step(.14, .47, reveal))
    layer('depth', background)
    alpha(1 - step(.17, .43, reveal), () => tunnel(frame))
    alpha(1 - step(.03, .69, spin), () => {
      lettering(frame.event, 800, 325, 33, ice, sans, 500, 3, 'center', 397)
      for (const s of sides) line(800 + 216 * s, 325, 800 + 278 * s, 325, ice, 1.6)
      const foil = grad(0, 395, 0, 516, [[0, '#c6ffff'], [.55, white], [1, '#56dfff']])
      lettering(title, 800, 452, 127, foil, sans, 700, 15, 'center', 541)
      lettering((gift ? gift + '  ·  ' : '') + '本轮 ' + count + ' 位', 800, 573, 36, white, sans, 500, 1, 'center', 528)
    })
    alpha(step(.7, 1, spin) * (1 - step(0, .25, reveal)), () => {
      lettering(title + '  ·  ' + count + ' 位', 800, 450, 54, white, sans, 600, 4, 'center', 523)
    })
    const flash = sin(pi * step(.18, .55, reveal))
    glow(800, 450, 792, 430, '#02d0ff', .82 * flash)
    glow(800, 450, 985, 25, white, flash)
    alpha(step(.31, .57, reveal), portal)
    if (winners.length && winners.length <= 12) present(frame)
  }
}

export default corridor

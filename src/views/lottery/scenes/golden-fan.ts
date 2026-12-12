import { H, W, pi, places, prizeLine, rand, sans, serif, step, tau, type Frame, type ScenePainter } from '../stage/art'

const { abs, sin, cos, max, min, pow } = Math
const gold = '#ffda8a', ivory = '#fff0bd', theme = '#340406'

// 卷轴的水波纹固定在纸面上，展开时只移动两侧的裁切边。
function waveBorder() {
  const waves = new Path2D()
  for (const s of [-1, 1]) {
    for (let j = 0; j < 3; j++)
      for (let i = -9; i <= 9; i++) {
        const x = 85 * i + (j % 2) * 42.5, y = s * (219 - j * 21)
        for (let r = 10; r <= 44; r += 9) {
          waves.moveTo(x - s * r, y)
          waves.arc(x, y, r, s === 1 ? pi : 0, s === 1 ? tau : pi)
        }
      }
  }
  return waves
}

const scene: ScenePainter = art => {
  const { c, dot, alpha, glow, grad, lettering, line, star } = art
  const waves = waveBorder()

  function silkBackdrop() {
    c.fillStyle = theme
    c.fillRect(0, 0, W, H)
    glow(800, 480, 1090, 950, '#ce2712', .98)
    for (let j = 0; j < 130; j++) {
      const x = rand(j + 40) * 2000 - 180, sz = 38 + rand(j + 502) * 137
      const curve = new Path2D()
      curve.moveTo(x, -1)
      curve.bezierCurveTo(x + 20, 220, x + sin(j) * 80, 750, x + 170 * (x - 800) / 800, 930)
      curve.lineTo(x + sz + 170 * (x - 800) / 800, 930)
      curve.bezierCurveTo(x + sz + sin(j) * 80, 750, x + sz + 20, 220, x + sz, -1)
      curve.closePath()
      c.fillStyle = grad(x, 300, x + sz, 300, [[0, '#ff562400'], [.5, j % 2 ? '#fc350f10' : '#18000219'], [1, '#ff562400']])
      c.fill(curve)
    }
    glow(780, -60, 720, 630, '#ff5125', .48)
    for (let j = 0; j < 98; j++) {
      const p = rand(j + 13)
      alpha(.15 + .68 * p, () => {
        c.translate(W * rand(j * 3 + 1), H * rand(j * 3 + 2))
        c.rotate(p * tau)
        c.fillStyle = gold
        c.fillRect(0, 0, 1 + p ** 4 * 9, 1 + p ** 4 * 4)
      })
    }
  }

  function foil(y: number, size: number) {
    return grad(0, y - size * .62, 0, y + size * .6, [[0, ivory], [.38, '#fffef1'], [.65, ivory], [.96, gold]])
  }

  function fan(frame: Frame) {
    const { spin, reveal, population, person, elapsed } = frame
    const burst = step(.19, .72, reveal)
    const motion = spin * (1 - burst), dark = step(0, .22, reveal)
    const angle = elapsed / 1000 * 1.38 + spin * 3.64
    const first = Math.floor(elapsed / (spin > .75 ? 156 : 1600))
    c.save()
    const spread = 1.31 - motion * .26 + burst * .54 + .09 * sin(angle) - .66 * dark * (1 - burst)
    c.translate(800, 1136 - motion * 99 + burst * 311)
    c.rotate(.071 * sin(angle * 1.4))
    const r = 737, seg = 31, w = spread * 2 / seg
    const satin = c.createRadialGradient(0, 0, 180, 0, 0, r)
    const shades: [number, string][] = [[0, '#340205'], [.45, '#86120b'], [.84, '#e33614'], [1, '#8c0a04']]
    shades.forEach(s => satin.addColorStop(...s))
    const arc = (radius: number, color: string, thickness: number) => {
      c.beginPath()
      c.arc(0, 0, radius, -pi / 2 - spread, -pi / 2 + spread)
      c.lineWidth = thickness
      c.strokeStyle = color
      c.stroke()
    }
    c.beginPath()
    c.moveTo(0, 0)
    c.arc(0, 0, r, -pi / 2 - spread, -pi / 2 + spread)
    c.closePath()
    c.fillStyle = satin
    c.fill()
    for (let j = 0; j < seg; j++) {
      c.save()
      c.rotate((j - 15) * w)
      const a = r * sin(w * .5)
      const peak = pow(max(0, cos((j - 15) * .52 + angle * 2)), 5)
      const fold = grad(-a, 0, a, 0, [[0, '#340000be'], [.47, '#ffc15d24'], [.5, peak > .66 ? '#ffd5838c' : '#fead653c'], [1, '#260101ba']])
      c.beginPath()
      c.moveTo(0, 0)
      c.lineTo(-a, -r)
      c.lineTo(a, -r)
      c.closePath()
      c.fillStyle = fold
      c.fill()
      line(0, -185, a, -r, '#f5b75577', 1.5)
      line(.5, -r * .32, 0, -r * .64, '#d9864690', 2)
      line(0, -r * .856, 0, -r * .975, '#e5af678e', 1)
      if (j % 2 === 0)
        star(0, -r + 43, 8)
      if (peak > .01)
        glow(0, -r + 42, 53 + peak * 14, 118, '#ff981b', peak * .57)
      for (const side of [-1, 1]) {
        c.save()
        c.scale(side, 1)
        c.beginPath()
        c.moveTo(0, -r + 52)
        c.quadraticCurveTo(.8 * a, -r + 26, a, -r + 54)
        c.quadraticCurveTo(.9 * a, -r + 41, a * .5, -r + 40)
        c.strokeStyle = '#fff3adbb'
        c.lineWidth = 1.6
        c.stroke()
        c.restore()
      }
      if (dark < 1 && population) {
        for (let l = 0; l < (frame.low ? 2 : 3); l++) {
          const text = person(first + j + seg * l).name
          const chars = Array.from(text)
          const y = -r + 114 + l * 137, fs = (l === 0 ? 32 : l === 1 ? 27 : 22) * (1 - motion * .16)
          const pitch = min(fs * 1.22, 111 / max(chars.length, 1))
          alpha((1 - dark) * (.96 - l * .2), () => {
            if (chars.length <= 5) {
              chars.forEach((ch, i) => lettering(ch, 0, y + (i - (chars.length - 1) / 2) * pitch, min(pitch * .92, fs), ivory, serif, 600, 0, 'center', fs * 1.18))
            } else {
              c.save()
              c.translate(0, y)
              c.rotate(pi / 2)
              lettering(text, 0, 0, fs, ivory, serif, 600, 0, 'center', 110)
              c.restore()
            }
            dot(0, y + 61, 2.5, gold)
          })
        }
      }
      c.restore()
    }
    for (const b of [-25, -15, 0, 4, 9, 29, 52, 176, 309, 435, 442])
      arc(r - b, b < 0 ? '#f7b65fa0' : gold, b === 4 ? 6 : 1.5)
    for (let j = 0; j < seg * 8 + 1; j += frame.low ? 2 : 1) {
      c.save()
      c.rotate((j - seg * 4) * w / 8)
      line(0, -r - 15, 0, -r - 15 - (j % 4 ? 4 : 10), '#f7c272a6', 1.45)
      c.restore()
    }
    for (const v of [-1, 1]) {
      const t = spread * .55 * v + .09 * sin(angle)
      glow(sin(t) * r, -cos(t) * r, 193, 150, '#ff8c21', .53)
      star(sin(t) * r, -cos(t) * r, 29)
    }
    c.restore()
  }

  function looseGold(frame: Frame) {
    const t = frame.elapsed / 1000
    const launch = step(.13, .92, frame.reveal)
    for (let i = 0; i < (frame.low ? 44 : 110); i++) {
      const speed = rand(i + 138)
      const angle = (rand(i * 6) - .5) * pi * 1.12
      const x = W * rand(i * 14 + 3) + sin(angle) * launch * 443 + sin(t + i) * 45
      const y = 971 - (rand(i * 8 + 23) * 1080 + t * (speed + 1) * 40 + cos(angle) * launch * 585) % 1080
      alpha((.32 + .65 * speed) * (abs(x - 800) < 471 && y < 353 ? .31 : 1), () => {
        c.translate(x, y)
        c.rotate(i + t * (speed + 1) * 1.8)
        c.fillStyle = i % 3 ? gold : ivory
        c.fillRect(0, 0, (4 + speed * 9) * sin(i + t * 2), 3 + speed)
      })
    }
  }

  function scroll(frame: Frame) {
    const { reveal, winners } = frame
    const count = winners.length
    if (!count || count > 12)
      return
    const one = count === 1, u = step(.28, .75, reveal), w = 27 + u * (one ? 530 : 670), ink = '#7b140d'
    const silk = (x: number, r: number) => grad(x - r, 0, x + r, 0, [[0, '#693207'], [.17, '#e8a743'], [.34, '#fff9bc'], [.68, '#e5a754'], [1, '#6d2107']])
    alpha(step(.28, .46, reveal), () => {
      c.translate(800, 432)
      lettering(prizeLine(frame), 0, -301, 66, foil(-301, 66), serif, 800, 4, 'center', 880)
      for (const s of [-1, 1]) {
        line(s * 469, -300, s * 584, -300, gold, 2)
        star(s * 464, -300, 13)
      }
      c.save()
      c.shadowColor = '#3b0606a6'
      c.shadowOffsetY = 22
      c.shadowBlur = 24
      c.fillStyle = grad(-w, 0, w, 0, [[0, '#945119'], [.07, '#ffdb8a'], [.28, '#ffeca8'], [.65, '#fff0b6'], [.92, '#ffda87'], [1, '#8c410d']])
      c.fillRect(-w, -203, 2 * w, 406)
      c.restore()
      c.save()
      c.beginPath()
      c.rect(-w, -203, 2 * w, 406)
      c.clip()
      c.strokeStyle = '#b66b192f'
      c.lineWidth = 1.5
      c.stroke(waves)
      for (const s of [-1, 1]) {
        for (const z of [171, 180])
          line(-w, s * z, w, s * z, '#a64b13', z === 171 ? 1 : 3)
      }
      winners.forEach(({ label }, i) => {
        const { x, y, cols, rows } = places(count, i)
        const pitch = min(400, 1278 / cols)
        const dx = one ? -41 : x * pitch
        const dy = y * (rows === 3 ? 94 : 138)
        const a = step(.39 + abs(dx) * .00056, .68 + abs(dx) * .00053, reveal)
        alpha(a, () => {
          const size = one ? 193 : rows === 3 ? 66 : cols < 4 ? 93 : 69
          lettering(label, dx, dy + 22 * (1 - a), size, ink, serif, 800, one ? 26 : label.length === 2 ? 17 : 3, 'center', one ? 742 : pitch - 25)
          if (!one && y < (rows - 1) / 2) {
            const middle = dy + (rows === 3 ? 47 : 69)
            line(dx - 86, middle, dx + 86, middle, '#bc651d8a', 1.5)
            dot(dx, middle, 5, '#bd5218')
          }
        })
      })
      if (one)
        alpha(step(.75, .93, reveal), () => {
          c.translate(385, 58)
          c.rotate(.065)
          c.fillStyle = '#bd2816'
          c.fillRect(-30, -52, 60, 104)
          c.strokeStyle = '#ffe295'
          c.strokeRect(-26, -48, 52, 96)
          for (let j = 0; j < 2; j++)
            lettering('大吉'[j], 0, j * 42 - 21, 38, '#fff4c5', serif, 800, 0, 'center', 48)
        })
      c.restore()
      for (const x of [-w, w]) {
        c.fillStyle = silk(x, 22)
        c.fillRect(x - 22, -234, 44, 468)
        for (const s of [-1, 1]) {
          c.fillStyle = silk(x, 27)
          c.fillRect(x - 27, s * 240 - 14, 54, 28)
          c.fillStyle = silk(x, 24)
          c.fillRect(x - 24, s * 208 - 5, 48, 10)
          star(x - 7, s * 209, 11 + 18 * sin(u * pi))
        }
      }
    })
  }

  return frame => {
    const { reveal, spin, count, title, gift, event } = frame
    art.layer('silk', silkBackdrop)
    fan(frame)
    looseGold(frame)
    alpha(1 - step(.04, .6, spin), () => {
      for (const s of [-1, 1]) {
        line(800 + s * 350, 94, 800 + s * 514, 94, gold, 1.7)
        star(800 + s * 337, 94, 12)
      }
      lettering(event, 800, 94, 35, gold, sans, 600, 3, 'center', 630)
      lettering(title, 800, 213, 144, foil(213, 144), serif, 800, 18, 'center', 1062)
      lettering([gift, '本轮 ' + count + ' 位'].filter(Boolean).join('  ·  '), 800, 329, 38, ivory, sans, 500, 1, 'center', 1030)
    })
    alpha(step(.53, 1, spin) * (1 - step(.01, .27, reveal)), () => {
      lettering(title + '  ·  ' + count + ' 位', 800, 172, 61, ivory, serif, 600, 4, 'center', 913)
    })
    const close = step(0, .25, reveal)
    const flash = close * (1 - step(.25, .62, reveal))
    alpha(close * .17 + flash * .48, () => {
      c.fillStyle = theme
      c.fillRect(0, 0, W, H)
    })
    alpha(flash, () => {
      glow(800, 435, 383, 243, '#ffab48', .98)
      star(800, 435, 21 + close * 48)
    })
    if (reveal > .28)
      scroll(frame)
  }
}

export default scene

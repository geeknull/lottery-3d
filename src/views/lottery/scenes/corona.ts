import { H, W, clamp, lerp, pi, places, rand, sans, serif, step, tau, type Frame, type ScenePainter } from '../stage/art'
import { createHeartbeatLight, heartbeatMotion } from './corona-heartbeat'

const { sin, cos, max, min } = Math
const radius = 342
const gold = '#ffcf83'
const ivory = '#fff1ce'
const night = '#07090d'
const orange = '#ff933c'

// 球面的经线间距随纬度变化，极点处减少卡片，避免贴图被挤成一束。
const belts = Array.from({ length: 17 }, (_, row) => {
  const latitude = (row - 8) * pi / 17
  const size = cos(latitude)
  const columns = max(5, Math.round(19 * size))
  return { latitude, size, columns, offset: row % 2 / 2, height: sin(latitude) }
})
const seats = belts.reduce((n, belt) => n + belt.columns, 0)

const corona: ScenePainter = art => {
  const { c, layer, alpha, dot, line, glow, star, grad, lettering } = art
  const heartbeatLight = createHeartbeatLight(art)
  let turn = 0
  let previous = 0
  const foil = (y: number, size: number) => grad(0, y - size / 2, 0, y + size / 2,
    [[0, ivory], [.38, '#fffef1'], [.65, ivory], [1, gold]])

  function background() {
    c.fillStyle = night
    c.fillRect(0, 0, W, H)
    glow(805, 510, 980, 640, '#112133', .65)
    glow(1330, 320, 680, 600, '#513520', .46)
    c.save()
    c.translate(1000, 400)
    c.rotate(-.36)
    for (let i = 0; i < 150; i++) {
      const x = rand(i + 80) * 2060 - 1030
      const y = (rand(i + 260) + rand(i + 560) - 1) * 370
      glow(x, y, 60 + rand(i) * 270, 35 + rand(i + 34) * 140, i % 3 ? '#bc8142' : '#587397', .025 + rand(i) * .037)
    }
    c.restore()
    for (let j = 0; j < 810; j++) {
      const x = W * rand(3 * j + 1), y = H * rand(3 * j + 2), p = rand(3 * j + 3)
      if (p > .988) star(x, y, 3 + rand(j) * 7, .76)
      else dot(x, y, .42 + p ** 3 * 1.45, j % 3 ? '#ffcf8375' : '#fff1ce9f')
    }
  }

  function prominences(speed: number, low: boolean) {
    c.save()
    c.globalCompositeOperation = 'lighter'
    const phase = turn * .24
    const sizes = [1.24, .58, 1.17, .78, .52, .44]
    const angles = [3.58, 4.05, .52, 2.15, 5.64, 1.06]
    angles.forEach((origin, j) => {
      const angle = phase * .22 + origin
      const size = sizes[j] * (1 + .18 * sin(turn + j))
      c.save()
      c.rotate(angle)
      c.translate(radius, 0)
      glow(0, 0, 196 * size, 202 * size, '#f9620e', .49)
      glow(0, 0, 88 * size, 82 * size, '#ff9e23', .61)
      const width = 59 * size
      for (let i = 0; i < (low ? 16 : 36); i++) {
        const v = rand(i + 35 * j), d = rand(i + j * 211)
        const h = (38 + 89 * v + speed * 65) * size
        c.beginPath()
        c.moveTo(-6, width * (d - 1) * 1.14)
        c.bezierCurveTo(h * (.8 + .22 * sin(21 * v + phase)), -width * (.42 + d),
          h, 1.86 * width * (v + sin(phase + j) * .51), 22, width * (d + .31))
        c.quadraticCurveTo(6, width * (d + .28), -17, width * (d + .69))
        c.strokeStyle = i % 4 ? '#fe63131b' : '#fdad3430'
        c.lineWidth = .6 + d ** 3 * 2.3
        c.stroke()
      }
      c.restore()
    })
    for (let i = 0; i < (low ? 180 : 880); i++) {
      const a = rand(i + 561) * tau, x = cos(a), y = sin(a)
      const width = .56 + .27 * cos(7 * a - 5 * phase) + .18 * sin(27 * a + phase)
      const size = rand(i + 100) ** 4 * width * (105 + speed * 150) + 2
      const skew = size * .12 * sin(a * 17 + phase)
      line(x * radius, y * radius, x * (radius + size) - skew * y, y * (radius + size) + skew * x,
        i % 5 ? '#ff79201c' : '#ffcd602b', .5 + rand(i + 2104))
      if (i % 3 === 0) {
        const r = radius + size * 1.5 + rand(i + 43) * 38
        dot(x * r, y * r, .4 + 1.24 * rand(i + 900), '#ffd99d99')
      }
    }
    c.restore()
  }

  function cards({ person, population, low }: Frame, speed: number) {
    const height = radius * pi / belts.length * .86
    let offset = 0
    for (const belt of belts) {
      const { latitude, size, columns, height: s } = belt
      const width = radius * size * tau / columns * .91
      for (let i = 0; i < columns; i++) {
        const initial = (i + belt.offset) * tau / columns + .115
        const longitude = (initial > pi ? initial - tau : initial) + turn
        const x = sin(longitude), z = cos(longitude), depth = size * z
        if (depth < .015) continue
        const beam = max(0, cos(latitude * 3 - longitude + turn * 1.3)) ** 8 * (.32 + .68 * speed)
        const light = clamp(.35 + .5 * (1 - depth) ** 2 + .15 * sin(i * 12 + latitude) + .19 * cos(longitude * 3 + .6))
        c.save()
        c.translate(radius * size * x, radius * s)
        c.transform(z, 0, -s * x, size, 0, 0)
        c.globalAlpha *= .3 + .69 * light
        c.fillStyle = low ? '#472517' : grad(-width / 2, -height / 2, width / 2, height / 2,
          [[0, '#cd855e'], [.085, '#874e28'], [.52, '#38211c'], [1, '#161624']])
        c.strokeStyle = '#ffc578'
        c.beginPath()
        c.roundRect(-width / 2, -height / 2, width, height, 5)
        c.lineWidth = 1.6 + beam * 2.8
        c.stroke()
        c.globalAlpha *= .44 + .38 * beam
        c.fill()
        if (beam > .4) glow(width * .44, -height * .46, 35, 25, '#ffad57', beam)
        c.restore()
        if (depth < .1 || !population) continue
        // 名单超出球面容量时，只在卡片转到背面后换人。
        const lap = Math.floor((longitude + pi) / tau)
        const index = offset + i + (population > seats ? lap * seats : 0)
        c.save()
        c.translate(radius * size * x, radius * s)
        c.transform(z, 0, -s * x, size, 0, 0)
        c.globalAlpha *= .45 + depth * .55
        lettering(person(index).name, 0, 2, 25, ivory, sans, 550, 0, 'center', width * .9)
        c.restore()
      }
      offset += columns
    }
  }

  function planet(frame: Frame, speed: number, eclipse: number) {
    glow(0, 0, radius * 1.65, radius * 1.65, '#ffb064', .74)
    const halo = c.createRadialGradient(0, 0, radius * .97, 0, 0, radius * 1.5)
    halo.addColorStop(0, '#ffe3a4')
    halo.addColorStop(.07, '#ffb55785')
    halo.addColorStop(.22, '#e68f393d')
    halo.addColorStop(1, '#c3832900')
    dot(0, 0, radius * 1.51, halo)
    prominences(speed, frame.low)
    c.save()
    c.rotate(-.338)
    c.beginPath()
    c.arc(0, 0, radius, 0, tau)
    c.fillStyle = '#080b11'
    c.fill()
    c.clip()
    glow(-287, -215, 390, 335, '#ad652d', .75)
    glow(284, 232, 305, 254, '#bf7730', .59)
    glow(0, 30, 421, radius, '#142132', .74)
    alpha(1 - eclipse, () => cards(frame, speed))
    const rim = c.createRadialGradient(0, 0, radius * .77, 0, 0, radius)
    rim.addColorStop(0, '#d9934500')
    rim.addColorStop(.75, '#e99a3d22')
    rim.addColorStop(.94, '#f5ba6a92')
    rim.addColorStop(1, '#fff7ce')
    dot(0, 0, radius, rim)
    c.restore()
    const angle = 3.965 + turn * .31, x = cos(angle) * radius, y = sin(angle) * radius
    glow(x, y, 175, 165, '#ff9125', .76)
    glow(x, y, 240, 6, '#ffdf8f', 1)
    star(x, y, 32)
  }

  function horizon(frame: Frame) {
    const bloom = step(.27, .66, frame.reveal)
    const flash = step(.25, .4, frame.reveal) * (1 - step(.4, .72, frame.reveal))
    const y = 584 + bloom * 143
    const r = 557 + bloom * 225
    c.save()
    c.translate(800, y + r)
    const halo = c.createRadialGradient(0, 0, r * .95, 0, 0, r + 385)
    halo.addColorStop(0, '#ffaf2a00')
    halo.addColorStop(.1, '#ffb747b2')
    halo.addColorStop(.18, '#f598354d')
    halo.addColorStop(1, '#f79f3800')
    dot(0, 0, r + 385, halo)
    dot(0, 0, r, night)
    c.restore()
    glow(800, y, 650, 120, orange, .36)
    glow(800, y, 488, 12, gold, .85)
    star(800, y, 23)
    glow(800, 450, 920, 550, orange, flash * .82)
    glow(800, 450, 870, 14, ivory, flash)
    for (let i = 0; i < (frame.low ? 138 : 612); i++) {
      const a = rand(i + 181) * tau, p = rand(i + 381)
      const length = (.7 + p * .85) * (60 + 730 * (1 - (1 - bloom) ** 2))
      const x = 800 + cos(a) * length, y = 450 + sin(a) * length * .67
      line(x, y, x + cos(a) * (1 + 38 * flash), y + sin(a) * (1 + 38 * flash), '#ffcf835c', 1 + p)
    }
  }

  function present({ reveal, title, gift, winners }: Frame) {
    const solo = winners.length === 1
    alpha(step(.48, .82, reveal), () => {
      lettering(title, 800, 162, 76, foil(162, 76), serif, 700, 5, 'center', 1180)
      if (gift) lettering(gift, 800, 251, 44, ivory, sans, 500, 2, 'center', 1140)
      if (solo) lettering('恭 喜 获 奖', 800, 626, 39, gold, sans, 500, 3, 'center', 800)
    })
    winners.forEach(({ label }, i) => {
      const { x, y, rows, cols } = places(winners.length, i)
      const fly = step(.4 + i * .009, .84 + i * .009, reveal)
      const width = solo ? 984 : min(466, 1420 / cols)
      const height = rows === 3 ? 124 : 167
      const size = solo ? 190 : min(104, height * .5, width * .24)
      alpha(step(.08, .65, fly), () => {
        c.translate(800 + x * width * fly, 450 + (y * height + (solo ? 0 : 29)) * fly)
        const scale = lerp(.06, 1, fly) + .08 * sin(fly * pi)
        c.scale(scale, scale)
        glow(0, 0, width * .64, size * 1.3, night, .9)
        lettering(label, 0, 0, size, foil(0, size), serif, 800, solo ? 22 : 4, 'center', width * .91)
        if (!solo) {
          const edge = width * .42, baseline = height * .37
          line(-edge, baseline, edge, baseline, grad(-edge, 0, edge, 0, [[0, '#ffcf8300'], [.5, gold], [1, '#ffcf8300']]), 2)
          star(0, baseline, 8)
        }
      })
    })
  }

  return frame => {
    const { elapsed, reveal, title, count, gift, event, winners } = frame
    const pulse = frame.heartbeat && !frame.reduced ? heartbeatMotion(frame.heartbeat) : undefined
    const spin = pulse?.gather ?? frame.spin
    const dt = clamp((elapsed - previous) / 100) * .1 * (pulse?.tempo ?? 1)
    previous = elapsed
    turn += dt * (.056 + 3.9 * spin) * (1 - step(0, .38, reveal))
    layer('sky', background)
    const eclipse = step(.05, .38, reveal)
    const x = 1105 - spin * 305, y = 446 - spin * 24
    const scale = (1 + spin * .115 + eclipse * .34) * (pulse?.scale ?? 1)
    alpha(1 - eclipse, () => {
      c.translate(x, y)
      c.scale(scale, scale)
      planet(frame, spin, eclipse)
    })
    alpha(1 - step(0, .56, spin), () => {
      star(115, 256, 16)
      line(150, 256, 203, 256, gold, 1.6)
      lettering(event, 230, 257, 37, gold, sans, 500, 2, 'left', 386)
      lettering(title, 101, 407, 151, foil(407, 151), serif, 800, 8, 'left', 550)
      if (gift) lettering(gift, 105, 551, 51, ivory, sans, 500, 1, 'left', 514)
      lettering('本轮 ' + count + ' 位', 105, gift ? 642 : 552, 43, gold, sans, 500, 1, 'left', 488)
    })
    if (!pulse || pulse.cue === null) alpha(step(.62, 1, spin) * (1 - eclipse), () => {
      glow(800, 848, 551, 80, night, .99)
      lettering(title + '   ·   ' + count + ' 位', 800, 847, 51, ivory, serif, 600, 4, 'center', 870)
    })
    alpha(step(.25, .4, reveal), () => horizon(frame))
    if (winners.length > 0 && winners.length <= 12) present(frame)
    if (pulse) alpha(1 - step(.02, .31, reveal), () => {
      c.translate(x, y)
      heartbeatLight(frame, pulse, radius * scale)
    })
  }
}

export default Object.assign(corona, { supportsHeartbeat: true })

import type { IdleLayout } from '../core/stage-appearance'
import { rand, tau } from '../stage/art'

// 两张静态画布都使用舞台的 CSS 像素坐标。光场只在构图改变时重画，
// 球体的明暗和边缘高光独立于背景，以便跟随镜头移动。
export interface EvolutionFrame {
  width: number
  height: number
  radius: number
  layout: IdleLayout
  spinning: boolean
  winners: number
  low: boolean
  stars: boolean
}

type Context = CanvasRenderingContext2D

function light(c: Context, x: number, y: number, rx: number, ry: number,
  stops: [number, string][], angle = 0) {
  c.save()
  c.translate(x, y)
  c.rotate(angle)
  c.scale(rx, ry)
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1)
  for (const [at, color] of stops) g.addColorStop(at, color)
  c.fillStyle = g
  c.fillRect(-1, -1, 2, 2)
  c.restore()
}

function glint(c: Context, x: number, y: number, r: number, tint: string) {
  light(c, x, y, r * 2, r * 2, [[0, tint + 'b8'], [.3, tint + '33'], [1, tint + '00']])
  for (const [w, h] of [[.06, 1.1], [1.45, .05], [.2, .2]]) {
    light(c, x, y, r * w, r * h, [[0, '#ffffff'], [1, tint + '00']])
  }
}

// 左上方的斜向光束。各类粒子使用独立的序号，切换星空和减少粒子时其他细节不跳动。
function haze(c: Context, { width: w, height: h, low, winners }: EvolutionFrame) {
  light(c, -.14 * w, -.28 * h, .54 * w, .78 * h,
    [[0, '#085168'], [.64, '#041c2eb0'], [1, '#01102100']], -.52)
  light(c, .24 * w, .07 * h, .46 * w, .65 * h,
    [[0, '#0b3449'], [.55, '#071d2fa1'], [1, '#00102200']], -.2)
  c.save()
  c.globalCompositeOperation = 'lighter'
  const beams = low ? 9 : 25
  for (let i = 0; i < beams; i++) {
    const u = rand(i)
    c.globalAlpha = (.4 + rand(i + 30)) * (winners ? .7 : 1.35) / beams
    light(c, (u * .3 - .27) * w, -.4 * h, (rand(i + 60) * .1 + .01) * h, .98 * h,
      [[0, '#4fc7e9'], [1, '#13557900']], .54 + u * .23)
  }
  c.restore()
}

// 从画面两侧向中央收拢的薄雾，由稀疏的曲线和沿曲面分布的光尘组成。
function waves(c: Context, { width, height, low, spinning, winners }: EvolutionFrame) {
  const lines = low ? 16 : 52
  const steps = low ? 58 : 126
  const scale = Math.min(width / 800, height / 569)
  const opacity = winners ? .38 : .95
  c.save()
  c.scale(width / 1280, scale)
  for (const side of [-1, 1]) {
    const altitude = (u: number, v: number) => {
      const wave = side < 0 ? -80 * Math.sin(3.85 * u - .46 + v * .71) - 87 * u
        : 82 * Math.sin(3.23 * u + .02 + v * .56) - 176 * u
      return 121 + wave + v * 58 * Math.cos(u * 2.6 - .9) + 19 * Math.sin(8 * u + side + v)
    }
    c.globalAlpha = opacity
    for (let i = 0; i < 16; i++) {
      const u = i / 15
      light(c, side * (116 + u * 585), altitude(u, .35), 142, 104,
        [[0, winners ? '#ffde8516' : '#59e8f616'], [1, '#218ac000']])
    }
    for (let i = 0; i < lines; i++) {
      const v = (i / lines - .47) * 1.7
      const density = (.18 + .82 * Math.cos(v * 2) ** 4) * (.25 + .75 * rand(i))
      c.fillStyle = winners && i % 4 === 0 ? '#ffbc5c' : side < 0 ? '#43e8f5' : '#69c8ff'
      c.beginPath()
      for (let j = 0; j <= steps; j++) {
        const u = j / steps
        const x = side * (116 + u * 585)
        const y = altitude(u, v)
        c.lineTo(x, y)
        const k = i * 131 + j
        const jitter = (rand(k + 17) + rand(k + 29) - 1) * (6 + 28 * v * v + u * 10)
        const size = (.4 + rand(k + 51) * 1.1) * (low ? 1.7 : 1)
        c.globalAlpha = opacity * density * (.32 + .65 * Math.sin(u * 2.75))
        c.fillRect(x + rand(k) * 4, y + jitter, spinning ? size * 3 : size, spinning ? size * .65 : size)
      }
      c.strokeStyle = winners ? '#ffde85' : '#59e8f6'
      c.globalAlpha = opacity * rand(i + 12) * (spinning ? .22 : .066)
      c.lineWidth = rand(i + 90) * .9 + .18
      c.stroke()
    }
  }
  c.restore()
}

function helix(c: Context, { width, height, low }: EvolutionFrame) {
  const radius = Math.min(width * .41, height * .51)
  for (const side of [-1, 1]) {
    c.save()
    c.scale(side, 1)
    light(c, radius * .69, 0, radius * .92, height * .78, [[0, '#0b9ebd72'], [1, '#147fff00']], .15)
    const lines = low ? 8 : 24
    for (let i = 0; i < lines; i++) {
      c.beginPath()
      for (let j = 0; j <= 180; j++) {
        const t = j / 180
        const a = t * tau * 1.69 + (i / lines - .5) * .75
        const x = Math.sin(a) * radius * (.91 + .15 * rand(i))
        const y = (.54 - 1.08 * t) * height
        c.lineTo(x, y)
        const size = .5 + 1.6 * rand(j + i * 181) ** 5
        c.fillStyle = '#9bf8ff69'
        c.fillRect(x + 12 * (rand(i + j) - .5), y + 7 * (rand(i - j) - .5), size, size)
      }
      c.strokeStyle = side > 0 ? '#3cfff838' : '#429fff52'
      c.lineWidth = .3 + rand(i + 8)
      c.stroke()
    }
    c.restore()
  }
}

function grid(c: Context, { width: w, height: h, low }: EvolutionFrame) {
  light(c, 0, 0, w * .48, h * .59, [[0, '#37eeff90'], [.41, '#096bc34a'], [1, '#0b93e600']])
  for (const side of [-1, 1]) {
    c.beginPath()
    for (let i = -5; i <= 5; i++) {
      c.moveTo(0, 0)
      c.lineTo(w * .5 * side, i * h / 10)
      c.moveTo(0, 0)
      c.lineTo(i * w / 10, h * .5 * side)
    }
    c.strokeStyle = '#4fcfff34'
    c.lineWidth = .7
    c.stroke()
  }
  const levels = low ? 7 : 13
  for (let i = 0; i < levels; i++) {
    const t = Math.pow(.78, i + .42)
    const x = w * .5 * t, y = h * .5 * t
    c.strokeStyle = i % 3 ? '#51bbf435' : '#59eee868'
    c.lineWidth = .5 + t
    c.strokeRect(-x, -y, x * 2, y * 2)
    if (i % 3 === 0) {
      for (const dx of [-x, x]) for (const dy of [-y, y]) glint(c, dx, dy, 2 + t * 6, '#6bedff')
    }
  }
}

function table(c: Context, { width: w, height: h }: EvolutionFrame) {
  const band = c.createLinearGradient(-w * .5, -w * .21, w * .5, w * .21)
  for (const offset of [.2, .48, .82]) {
    band.addColorStop(offset - .13, '#1ebacc00')
    band.addColorStop(offset, '#40dfec42')
    band.addColorStop(offset + .002, '#8bffff6a')
    band.addColorStop(offset + .035, '#47bcff00')
  }
  c.fillStyle = band
  c.fillRect(-w / 2, -h / 2, w, h)
  for (const edge of [-1, 1]) {
    light(c, -.23 * w * edge, h * .48 * edge, w * .46, h * .085, [[0, '#2ceaff89'], [1, '#0e9bb500']])
  }
}

function reflection(c: Context, { low, width, height, winners }: EvolutionFrame, y: number) {
  const tint = winners ? '#ffde85' : '#59e8f6'
  const size = Math.min(width / 850, height / 569)
  c.save()
  c.translate(0, y)
  c.scale(size, size)
  light(c, 0, 0, 504, 83, [[0, tint + '57'], [.53, '#08799926'], [1, '#06476000']])
  light(c, 0, 0, 219, 6, [[0, tint + 'b0'], [.42, tint + '55'], [1, tint + '00']])
  c.fillStyle = tint
  for (let i = 0; i < (low ? 420 : 1680); i++) {
    const z = rand(i), x = (rand(i + 91) - .5) * 1080
    const k = Math.exp(-Math.abs(x / (120 + z * 176)))
    c.globalAlpha = rand(i + 110) * (.1 + k * .66) * (1 - z)
    c.fillRect(x, -4 + z * z * 98 + (x / 640) ** 2 * 23, (.45 + z * rand(i + 11) * 7) * (.5 + k), 1)
  }
  c.restore()
}

function laurels(c: Context, w: number, h: number) {
  // 按单人卡片两侧余量缩放。竖屏时缩短月桂，避免枝叶被卡片挡住。
  const halfCard = Math.min((w - Math.min(64, w / 4)) / 2, (h - Math.min(170, h / 3)) * 7 / 18)
  const scale = Math.min(h / 569, (w / 2 - halfCard) / 158)
  if (scale < .32) return
  for (const side of [-1, 1]) {
    c.save()
    c.scale(side, 1)
    c.translate(halfCard, 0)
    c.scale(scale, scale)
    light(c, 0, 0, 160, 248, [[0, '#db843942'], [1, '#d9862500']])
    c.lineWidth = 1.6
    c.strokeStyle = '#ffe4a399'
    c.beginPath()
    c.moveTo(7, 151)
    c.bezierCurveTo(75, 110, 127, 15, 103, -97)
    c.stroke()
    for (let i = 0; i < 13; i++) {
      const t = (i + .35) / 13, u = 1 - t
      const x = u ** 3 * 7 + 3 * u * u * t * 75 + 3 * u * t * t * 127 + t ** 3 * 103
      const y = u ** 3 * 151 + 3 * u * u * t * 110 + 3 * u * t * t * 15 - t ** 3 * 97
      for (const orientation of [-1, 1]) {
        c.save()
        c.translate(x, y)
        c.rotate(-.62 - t * 1.12 + orientation * (.88 - .43 * t))
        const length = 37 - 10 * t, breadth = 10 - t * 3
        const g = c.createLinearGradient(0, -breadth, length, breadth)
        g.addColorStop(0, '#885a1a66')
        g.addColorStop(.55, '#ffcf7eab')
        g.addColorStop(1, '#fff4c3')
        c.fillStyle = g
        c.beginPath()
        c.moveTo(0, 0)
        c.quadraticCurveTo(length * .5, -breadth, length, 0)
        c.quadraticCurveTo(length * .38, breadth, 0, 0)
        c.fill()
        c.restore()
      }
    }
    glint(c, 102, -103, 9, '#ffc970')
    c.restore()
  }
}

function winnersLight(c: Context, frame: EvolutionFrame) {
  const { width: w, height: h, winners, low } = frame
  const solo = winners === 1
  light(c, 0, -.3 * h, w * .55, h * .63, [[0, '#a8713359'], [1, '#8d674300']])
  if (solo) laurels(c, w, h)
  c.save()
  const count = (solo ? 860 : 340) * (low ? .5 : 1)
  for (let i = 0; i < count; i++) {
    const t = rand(i), k = rand(i + 103)
    const x = (i % 2 ? 1 : -1) * ((solo ? Math.min(w * .32, h * .28) : w * .35) + (t + rand(i + 83) * .32 - .16) * w * .24)
    const y = h * (.4 - t * .42 + (rand(i + 210) + rand(i + 91) - 1) * (.04 + .37 * t))
    const d = .3 + rand(i + 131) ** 5 * 1.9
    c.globalAlpha = k
    c.fillStyle = i % 3 ? '#ffc66c' : '#fdf1b2'
    if (k > .97) glint(c, x, y, d * 2.7, '#ffb34b')
    c.fillRect(x, y, d, d)
  }
  c.restore()
}

export function paintBackdrop(c: Context, frame: EvolutionFrame): void {
  const { width: w, height: h, radius: r, low, winners, layout, stars } = frame
  if (w <= 0 || h <= 0) return
  c.save()
  c.fillStyle = '#020912'
  c.fillRect(0, 0, w, h)
  c.translate(w / 2, h / 2)
  haze(c, frame)
  c.globalCompositeOperation = 'lighter'
  if (stars) {
    c.save()
    const count = Math.min(low ? 400 : 1450, w * h / 470)
    c.fillStyle = '#9ce6ff'
    for (let i = 0; i < count; i++) {
      const x = (rand(i) - .5) * w, y = (rand(i + 91) - .5) * h
      const d = rand(i + 102)
      c.globalAlpha = rand(i + 710) * .74
      const size = .35 + d ** 5 * 1.8
      c.fillRect(x, y, size, size)
      if (d > .992) glint(c, x, y, rand(i + 1) * 4 + 2, '#9ce6ff')
    }
    c.restore()
  }
  if (winners) {
    waves(c, frame)
    winnersLight(c, frame)
    reflection(c, frame, .41 * h)
  } else if (layout === 'sphere' && r > 0) {
    waves(c, frame)
    light(c, -.6 * r, -.59 * r, 1.76 * r, 1.24 * r, [[0, '#17acc2c9'], [.5, '#1684a03d'], [1, '#00799700']], -.5)
    light(c, .8 * r, .47 * r, 1.2 * r, .69 * r, [[0, '#13cdd876'], [.39, '#177f9554'], [1, '#08709600']], -.65)
    reflection(c, frame, Math.min(r * 1.025, h * .47))
    // 中心柔和压暗，在卡片缝隙留出暗部，拖拽后不会留下第二道轮廓。
    c.globalCompositeOperation = 'source-over'
    light(c, 0, 0, r, r, [[0, '#010f1c'], [.76, '#010f1cf5'], [1, '#010f1c00']])
  } else if (layout === 'helix') {
    helix(c, frame)
    reflection(c, frame, .45 * h)
  } else if (layout === 'grid') {
    grid(c, frame)
  } else {
    table(c, frame)
  }
  c.restore()
}

export function paintRim(c: Context, { width, height, layout, radius, spinning, winners, low }: EvolutionFrame): void {
  if (layout !== 'sphere' || winners || radius <= 0) return
  c.save()
  c.translate(width / 2, height / 2)
  c.scale(radius / 234, radius / 234)
  // 球心通透，侧缘最暗，弧光集中在左上角和右下角。
  light(c, 0, 0, 239, 239, [[0, '#00132700'], [.52, '#061e2a03'], [.75, '#00102033'],
    [.90, '#0009228d'], [.973, '#031529ba'], [.985, '#07446464'], [1, '#13698000']])
  c.globalCompositeOperation = 'lighter'
  light(c, 0, 0, 368, 368, [[0, '#00000000'], [.62, '#072f4600'],
    [.637, spinning ? '#36f7ffc0' : '#2ab7e36c'], [.7, '#0e668435'], [1, '#06387800']])
  light(c, -160, -167, 150, 40, [[0, '#91feff97'], [1, '#0262ae00']], -.81)
  light(c, -108, -202, 163, 9, [[0, '#67eafda7'], [1, '#0262ae00']], -.52)
  light(c, 189, 137, 136, 21, [[0, '#35e6eb72'], [1, '#0262ae00']], -.94)
  for (const [start, end, hue] of [[3.24, 4.84, '#a7ffff'], [.02, 1.48, '#67fbff']] as const) {
    c.strokeStyle = hue
    for (let i = 0; i < 48; i++) {
      const intensity = Math.sin(Math.PI * i / 48)
      c.globalAlpha = (.25 + .75 * intensity) ** 3
      c.lineWidth = .9 + 1.2 * intensity
      c.beginPath()
      c.arc(0, 0, 233, start + (end - start) * i / 48, start + (end - start) * (i + 1) / 48)
      c.stroke()
    }
  }
  c.globalAlpha = 1
  const x = Math.cos(4) * 233, y = Math.sin(4) * 233
  light(c, x, y, spinning ? 257 : 132, 1.6, [[0, '#d8ffff'], [1, '#56ddff00']])
  glint(c, x, y, spinning ? 31 : 19, '#90faff')
  glint(c, 190, 135, 10, '#52dcff')
  if (spinning) {
    for (let i = 0; i < (low ? 22 : 68); i++) {
      const a = rand(i) * tau
      c.strokeStyle = rand(i + 23) > .74 ? '#b5fdff' : '#41ccff'
      c.globalAlpha = rand(i + 75) * .56
      c.lineWidth = rand(i + 32) * 1.2 + .1
      c.beginPath()
      c.arc(0, 0, 234 + rand(i + 9) ** 2 * 38, a, a + rand(i + 95) * .42)
      c.stroke()
    }
  }
  c.restore()
}

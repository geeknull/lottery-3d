import { clamp, H, pi, sans, tau, W, type Art } from './art'

export function drawing(c: CanvasRenderingContext2D, avatar: Art['avatar'], ambient?: HTMLCanvasElement): Art {
  let background: { key: string; image: HTMLCanvasElement } | undefined
  const glow: Art['glow'] = (x, y, rx, ry, color, opacity) => {
    if (opacity <= 0 || rx <= 0 || ry <= 0) return
    c.save()
    c.translate(x, y)
    c.scale(rx, ry)
    c.globalAlpha *= clamp(opacity)
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1)
    g.addColorStop(0, color)
    g.addColorStop(.22, color + '8c')
    g.addColorStop(.53, color + '33')
    g.addColorStop(1, color + '00')
    c.fillStyle = g
    c.fillRect(-1, -1, 2, 2)
    c.restore()
  }

  return {
    c, avatar, glow,
    alpha(opacity, draw) {
      if (opacity < .002) return
      c.save()
      c.globalAlpha *= clamp(opacity)
      draw()
      c.restore()
    },
    dot(x, y, r, fill) {
      c.fillStyle = fill
      c.beginPath()
      c.arc(x, y, r, 0, tau)
      c.fill()
    },
    line(x, y, xx, yy, col, width = 1) {
      c.strokeStyle = col
      c.lineWidth = width
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(xx, yy)
      c.stroke()
    },
    grad(x, y, u, v, stops) {
      const g = c.createLinearGradient(x, y, u, v)
      for (const [at, col] of stops) g.addColorStop(at, col)
      return g
    },
    star(x, y, r, opacity = 1) {
      if (opacity < .002) return
      c.save()
      c.translate(x, y)
      c.globalAlpha *= clamp(opacity)
      glow(0, 0, r * 2, r * 2, '#ffb74b', .55)
      c.fillStyle = '#fff5db'
      c.beginPath()
      c.moveTo(-r, 0)
      for (let j = 0; j < 4; j++) {
        c.quadraticCurveTo(-r * .06, -r * .06, 0, -r)
        c.rotate(pi / 2)
      }
      c.fill()
      c.restore()
    },
    lettering(str, x, y, size, color, face = sans, weight = 500, gap = 0, align = 'center', maxWidth = W) {
      c.font = weight + ' ' + size + 'px ' + face
      c.textAlign = align
      c.textBaseline = 'middle'
      c.fillStyle = color
      if (gap) c.letterSpacing = gap + 'px'
      c.fillText(str, x, y, maxWidth)
      if (gap) c.letterSpacing = '0px'
    },
    layer(key, draw) {
      if (background?.key === key) {
        c.drawImage(background.image, 0, 0, W, H)
        return
      }
      draw()
      // 只延展底图，避免在画面两侧出现重复或过期的姓名。
      if (ambient) ambient.getContext('2d')?.drawImage(c.canvas, 0, 0, ambient.width, ambient.height)
      const image = document.createElement('canvas')
      image.width = c.canvas.width
      image.height = c.canvas.height
      const target = image.getContext('2d')
      if (!target) return
      target.drawImage(c.canvas, 0, 0)
      background = { key, image }
    },
  }
}

// 轻量 Canvas 星空景深：跟随主题色温与底色渐变，旋转时带轻微星轨，定格时静止以突出中奖卡。
import { useEffect } from 'react'
import { prefersReducedMotion } from '../core/reduced-motion'
import { getThemePalette, subscribeTheme } from '../core/lottery-theme'
import STATUS from '../core/lottery-status'

interface Star { x: number; y: number; z: number; r: number }

function startStarfield(): () => void {
  const canvas = document.createElement('canvas')
  canvas.className = 'lottery-depth-field'
  Object.assign(canvas.style, { position: 'fixed', inset: '0', zIndex: '-1', pointerEvents: 'none' })
  document.body.appendChild(canvas)
  const context = canvas.getContext('2d')!
  let stars: Star[] = []
  let rafId = 0
  let stopped = false
  let last = 0
  const media = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  let bgGrad: CanvasGradient | null = null
  let cachedGradKey = ''

  function getBackdrop(width: number, height: number) {
    const palette = getThemePalette()
    const key = `${palette.bgTop}|${palette.bgBottom}|${width}x${height}`
    if (!bgGrad || cachedGradKey !== key) {
      bgGrad = context.createLinearGradient(0, 0, 0, height)
      bgGrad.addColorStop(0, palette.bgTop)
      bgGrad.addColorStop(1, palette.bgBottom)
      cachedGradKey = key
    }
    return { bgGrad, starRgb: palette.starRgb }
  }

  function resize() {
    canvas.width = window.innerWidth
    canvas.height = window.innerHeight
    cachedGradKey = ''
    stars = Array.from({ length: 140 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      z: 80 + Math.random() * canvas.width,
      r: 0.65 + Math.random() * 1.15,
    }))
    draw(0)
  }

  function draw(delta: number) {
    const centerX = canvas.width / 2
    const centerY = canvas.height / 2
    const phase = STATUS.getPhase()
    const spinning = phase === 'spinning'
    const presenting = phase === 'presenting'
    const speed = spinning ? 0.022 : 0.003
    const { bgGrad: backdrop, starRgb } = getBackdrop(canvas.width, canvas.height)

    context.fillStyle = backdrop
    context.fillRect(0, 0, canvas.width, canvas.height)

    for (const star of stars) {
      star.z -= delta * speed
      if (star.z < 60) star.z = canvas.width
      const perspective = canvas.width / star.z
      const x = (star.x - centerX) * perspective + centerX
      const y = (star.y - centerY) * perspective + centerY
      if (x < 0 || y < 0 || x > canvas.width || y > canvas.height) continue
      const alpha = presenting ? 0.2 : Math.min(0.62, 0.16 + perspective * 0.15)
      if (spinning && perspective > 1.35) {
        const px = (star.x - centerX) * (perspective * 0.94) + centerX
        const py = (star.y - centerY) * (perspective * 0.94) + centerY
        context.strokeStyle = `rgba(${starRgb}, ${(alpha * 0.72).toFixed(2)})`
        context.lineWidth = Math.min(1.6, star.r)
        context.beginPath()
        context.moveTo(px, py)
        context.lineTo(x, y)
        context.stroke()
      } else {
        context.fillStyle = `rgba(${starRgb}, ${alpha.toFixed(2)})`
        context.beginPath()
        context.arc(x, y, Math.min(1.7, star.r * (0.45 + perspective * 0.25)), 0, Math.PI * 2)
        context.fill()
      }
    }
  }

  function frame(now: number) {
    if (stopped) return
    const elapsed = now - last
    if (elapsed >= 32) {
      draw(Math.min(elapsed, 50))
      last = now
    }
    rafId = requestAnimationFrame(frame)
  }

  function syncMotion() {
    cancelAnimationFrame(rafId)
    draw(0)
    if (!prefersReducedMotion() && STATUS.getPhase() !== 'presenting') {
      last = performance.now()
      rafId = requestAnimationFrame(frame)
    }
  }

  // 直接改 documentElement.dataset.theme（如外部切换或测试）也能立即刷新画布色温
  const themeObserver = typeof MutationObserver !== 'undefined'
    ? new MutationObserver(() => draw(0))
    : null
  themeObserver?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })

  resize()
  syncMotion()
  const unsubscribeStatus = STATUS.subscribe(syncMotion)
  const unsubscribeTheme = subscribeTheme(() => draw(0))
  media?.addEventListener('change', syncMotion)
  window.addEventListener('resize', resize)
  return () => {
    stopped = true
    cancelAnimationFrame(rafId)
    themeObserver?.disconnect()
    unsubscribeStatus()
    unsubscribeTheme()
    media?.removeEventListener('change', syncMotion)
    window.removeEventListener('resize', resize)
    canvas.remove()
  }
}

export default function LotteryStarfield() {
  useEffect(() => startStarfield(), [])
  return null
}

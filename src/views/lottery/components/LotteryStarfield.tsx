// 舞台画布背景：默认按主题决定是否绘制星空粒子（简约实体纯净无星、剧场光影克制星点、霓虹赛博经典点状星空），
// 同时支持通过外观抽屉「背景星空」独立设为「跟随主题 / 开启 / 关闭」。
import { useEffect } from 'react'
import { prefersReducedMotion } from '../core/reduced-motion'
import { getThemePalette, subscribeTheme } from '../core/lottery-theme'
import { getStageAppearance, subscribeStageAppearance } from '../core/stage-appearance'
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
    return { bgGrad, palette }
  }

  function resize() {
    canvas.width = window.innerWidth
    canvas.height = window.innerHeight
    cachedGradKey = ''
    stars = Array.from({ length: 140 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      z: 80 + Math.random() * canvas.width,
      r: 0.6 + Math.random() * 1.0,
    }))
    draw(0)
  }

  function resolveBackdropMode(paletteBackdrop: 'solid' | 'stars' | 'classic-stars'): 'solid' | 'stars' | 'classic-stars' {
    const domAttr = document.documentElement.dataset.backdropStars
    const override = domAttr === 'auto' || domAttr === 'on' || domAttr === 'off'
      ? domAttr
      : getStageAppearance().backdropStars
    if (override === 'off') return 'solid'
    if (override === 'on') return paletteBackdrop === 'classic-stars' ? 'classic-stars' : 'stars'
    return paletteBackdrop
  }

  function draw(delta: number) {
    const { bgGrad: backdrop, palette } = getBackdrop(canvas.width, canvas.height)
    context.fillStyle = backdrop
    context.fillRect(0, 0, canvas.width, canvas.height)

    const mode = resolveBackdropMode(palette.backdrop)
    if (mode === 'solid') return

    const centerX = canvas.width / 2
    const centerY = canvas.height / 2
    const phase = STATUS.getPhase()
    const spinning = phase === 'spinning'
    const presenting = phase === 'presenting'
    const isClassic = mode === 'classic-stars'
    const speed = spinning ? (isClassic ? 0.018 : 0.02) : 0.003

    if (isClassic) {
      // 忠实还原原版纯黑底 + 简洁圆形点状星野
      context.fillStyle = presenting
        ? `rgba(${palette.starRgb}, 0.18)`
        : `rgba(${palette.starRgb}, 0.42)`
      for (const star of stars) {
        star.z -= delta * speed
        if (star.z < 60) star.z = canvas.width
        const perspective = canvas.width / star.z
        const x = (star.x - centerX) * perspective + centerX
        const y = (star.y - centerY) * perspective + centerY
        if (x < 0 || y < 0 || x > canvas.width || y > canvas.height) continue
        context.beginPath()
        context.arc(x, y, Math.min(1.5, perspective * 0.55), 0, Math.PI * 2)
        context.fill()
      }
      return
    }

    for (const star of stars) {
      star.z -= delta * speed
      if (star.z < 60) star.z = canvas.width
      const perspective = canvas.width / star.z
      const x = (star.x - centerX) * perspective + centerX
      const y = (star.y - centerY) * perspective + centerY
      if (x < 0 || y < 0 || x > canvas.width || y > canvas.height) continue
      const alpha = presenting ? 0.14 : Math.min(0.42, 0.12 + perspective * 0.11)
      if (spinning && perspective > 1.45) {
        const px = (star.x - centerX) * (perspective * 0.95) + centerX
        const py = (star.y - centerY) * (perspective * 0.95) + centerY
        context.strokeStyle = `rgba(${palette.starRgb}, ${(alpha * 0.65).toFixed(2)})`
        context.lineWidth = Math.min(1.3, star.r)
        context.beginPath()
        context.moveTo(px, py)
        context.lineTo(x, y)
        context.stroke()
      } else {
        context.fillStyle = `rgba(${palette.starRgb}, ${alpha.toFixed(2)})`
        context.beginPath()
        context.arc(x, y, Math.min(1.45, star.r * (0.4 + perspective * 0.22)), 0, Math.PI * 2)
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
    const palette = getThemePalette()
    if (resolveBackdropMode(palette.backdrop) === 'solid') return
    if (!prefersReducedMotion() && STATUS.getPhase() !== 'presenting') {
      last = performance.now()
      rafId = requestAnimationFrame(frame)
    }
  }

  // 直接改 documentElement.dataset.theme（如外部切换或测试）也能立即刷新画布与动画循环
  const themeObserver = typeof MutationObserver !== 'undefined'
    ? new MutationObserver(() => syncMotion())
    : null
  themeObserver?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-backdrop-stars'] })

  resize()
  syncMotion()
  const unsubscribeStatus = STATUS.subscribe(syncMotion)
  const unsubscribeTheme = subscribeTheme(() => syncMotion())
  const unsubscribeAppearance = subscribeStageAppearance(() => syncMotion())
  media?.addEventListener('change', syncMotion)
  window.addEventListener('resize', resize)
  return () => {
    stopped = true
    cancelAnimationFrame(rafId)
    themeObserver?.disconnect()
    unsubscribeStatus()
    unsubscribeTheme()
    unsubscribeAppearance()
    media?.removeEventListener('change', syncMotion)
    window.removeEventListener('resize', resize)
    canvas.remove()
  }
}

export default function LotteryStarfield() {
  useEffect(() => startStarfield(), [])
  return null
}

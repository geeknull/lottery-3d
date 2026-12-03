import { useEffect, useRef } from 'react'
import { bus } from '../core/event-bus'
import { createBurst, stepParticles } from '../core/lottery-confetti'
import type { ConfettiParticle } from '../core/lottery-confetti'
import { prefersReducedMotion } from '../core/reduced-motion'
import { getThemePalette } from '../core/lottery-theme'

// 中奖揭晓时的舞台边缘彩带庆祝（跟随当前主题配色，且只在 3D 舞台左右外缘出现，不遮挡姓名与奖项栏）
export default function LotteryConfetti() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d')!
    let particles: ConfettiParticle[] = []
    let rafId = 0
    let lastTime = 0
    let running = false

    const resize = () => {
      canvas.width = window.innerWidth
      canvas.height = window.innerHeight
    }
    resize()
    window.addEventListener('resize', resize)

    const stageBounds = () => {
      const rect = document.getElementById('container')?.getBoundingClientRect()
      if (!rect || rect.width < 120) return { left: 0, right: canvas.width, width: canvas.width }
      return { left: rect.left, right: rect.right, width: rect.width }
    }

    const frame = (time: number) => {
      const dt = Math.min((time - lastTime) / 1000, 0.05) // 页签切走再回来时跳帧保护
      lastTime = time
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      particles = stepParticles(particles, dt)
      // 只保留 3D 舞台左右外侧各 15% 通道，确保中央中奖卡片与姓名完全清晰
      const { left, right, width } = stageBounds()
      const band = Math.max(48, width * 0.15)
      ctx.save()
      ctx.beginPath()
      ctx.rect(left, 0, band, canvas.height)
      ctx.rect(right - band, 0, band, canvas.height)
      ctx.clip()
      particles.forEach(p => {
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rotation)
        ctx.globalAlpha = Math.min(1, p.life) // 最后 1 秒淡出
        ctx.fillStyle = p.color
        ctx.fillRect(-p.width / 2, -p.height / 2, p.width, p.height)
        ctx.restore()
      })
      ctx.restore()
      if (particles.length > 0) {
        rafId = requestAnimationFrame(frame)
      } else {
        running = false
        ctx.clearRect(0, 0, canvas.width, canvas.height)
      }
    }

    const onReveal = () => {
      if (prefersReducedMotion()) return // 尊重减少动效：不放彩带
      const { left, right, width } = stageBounds()
      const count = Math.min(76, Math.max(36, Math.round(width / 20)))
      const colors = getThemePalette().confetti
      particles = createBurst(canvas.width, canvas.height, count, colors, left, right)
        .map(p => ({ ...p, life: Math.min(p.life, 1.35) }))
      if (!running) {
        running = true
        lastTime = performance.now()
        rafId = requestAnimationFrame(frame)
      }
    }
    bus.on('lottery-win-reveal', onReveal)

    return () => {
      bus.off('lottery-win-reveal', onReveal)
      window.removeEventListener('resize', resize)
      cancelAnimationFrame(rafId)
    }
  }, [])

  return <canvas ref={canvasRef} className="lottery-confetti" />
}

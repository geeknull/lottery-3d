import { Vector3 } from 'three'
import { getCustomColors, getThemePalette, subscribeTheme } from '../core/lottery-theme'
import { getStageAppearance, subscribeStageAppearance } from '../core/stage-appearance'
import { attachFrameEffect, transformStatus } from './3d-animate'
import { sphereDistance } from './3d-calc-distance'
import { camera, objects, sphereRadius } from './3d-core'
import { paintBackdrop, paintRim, type EvolutionFrame } from './evolution-art'
import { mountSphereBatches } from './evolution-sphere'
import './evolution.scss'

// 由球面切线求屏幕半径，使用同一台相机和同一套卡片坐标。
function projectedRadius(distance: number, height: number) {
  const focalLength = height * camera.projectionMatrix.elements[5] / 2
  return focalLength * sphereRadius / Math.sqrt(distance ** 2 - sphereRadius ** 2)
}

function layer(name: string) {
  const canvas = document.createElement('canvas')
  canvas.className = 'evolution-' + name
  canvas.setAttribute('aria-hidden', 'true')
  return canvas
}

function paint(canvas: HTMLCanvasElement, draw: typeof paintBackdrop, frame: EvolutionFrame) {
  const { width, height, low } = frame
  // 画布只存放装饰光，文字和照片仍由 CSS3D 按设备原生分辨率显示。
  const scale = Math.min(devicePixelRatio, low ? 1 : 1.5, Math.sqrt(2400000 / (width * height)))
  canvas.width = Math.ceil(width * scale)
  canvas.height = Math.ceil(height * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  draw(ctx, frame)
}

export function mountEvolutionLighting(host: HTMLElement) {
  const back = layer('backdrop')
  const rim = layer('rim')
  const glow = document.createElement('div')
  glow.className = 'evolution-motion'
  glow.setAttribute('aria-hidden', 'true')
  const low = objects.length >= 500
  const origin = new Vector3()
  let lastTransform = ''
  let frame: EvolutionFrame | undefined
  let dirty = true
  let lastPhase: string | undefined
  let winners = 0

  function update(time: number) {
    const phase = host.dataset.stagePhase
    if (phase !== lastPhase) {
      lastPhase = phase
      winners = phase === 'revealing' || phase === 'presenting'
        ? host.querySelectorAll('.winner-current').length : 0
    }
    const layout = phase && phase !== 'idle' ? 'sphere' : (transformStatus ?? 'sphere')
    batches?.update(time, layout === 'sphere', phase)
    const spinning = phase === 'spinning' || phase === 'settling'
    if (dirty || !frame || frame.layout !== layout || frame.spinning !== spinning || frame.winners !== winners) {
      const { width, height } = host.getBoundingClientRect()
      if (width < 1 || height < 1) return
      const mode = getStageAppearance().backdropStars
      const stars = mode === 'on' || (mode === 'auto' && getThemePalette().backdrop !== 'solid')
      frame = { width, height, radius: projectedRadius(sphereDistance(), height), layout, spinning, winners, low, stars }
      dirty = false
      back.dataset.layout = layout
      const custom = getCustomColors()
      host.toggleAttribute('data-custom-winner', !!custom.winnerBg)
      host.toggleAttribute('data-custom-stage', !!custom.stageBg)
      paint(back, paintBackdrop, frame)
      paint(rim, paintRim, frame)
    }
    if (layout !== 'sphere' || winners) return

    // 环绕、滚轮缩放和拖动只调整整张高光层，不重新绘制或逐张修改姓名卡。
    const distance = camera.position.length()
    origin.set(0, 0, 0).project(camera)
    const inside = distance <= sphereRadius || origin.z > 1
    if (rim.hidden !== inside) rim.hidden = inside
    if (inside) return
    const scale = projectedRadius(distance, frame.height) / frame.radius
    const x = Math.round(origin.x * frame.width / 2)
    const y = Math.round(-origin.y * frame.height / 2)
    const transform = `translate(${x}px, ${y}px) scale(${scale.toFixed(4)})`
    if (lastTransform !== transform) {
      lastTransform = transform
      rim.style.transform = transform
    }
  }

  const invalidate = () => { dirty = true }
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(invalidate)
  observer?.observe(host)
  if (!observer) window.addEventListener('resize', invalidate)
  const offTheme = subscribeTheme(invalidate)
  const offPreferences = subscribeStageAppearance(invalidate)
  host.append(back, glow, rim)
  const batches = low ? mountSphereBatches(host) : null
  const detach = attachFrameEffect(time => {
    // 即使浏览器无法分配装饰层，也必须让后续抽奖和揭晓动画继续推进。
    try { update(time) } catch (error) {
      dispose()
      console.warn('舞台光效已关闭', error)
    }
  })
  function dispose() {
    detach()
    batches?.dispose()
    observer?.disconnect()
    window.removeEventListener('resize', invalidate)
    offTheme()
    offPreferences()
    back.remove()
    glow.remove()
    rim.remove()
    host.removeAttribute('data-custom-winner')
    host.removeAttribute('data-custom-stage')
  }
  return dispose
}

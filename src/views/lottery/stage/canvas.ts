import { H, W, step, type Frame, type Person, type ScenePainter } from './art'
import { drawing } from './drawing'
import type { StageDriver, RevealResult } from './driver'
import { winnerGroup } from './groups'
import type { stageData } from './data'

interface Source {
  event: string
  candidates(): ReturnType<ReturnType<typeof stageData>['candidates']>
  person: ReturnType<typeof stageData>['person']
}

export function createCanvasStage(host: HTMLElement, painter: ScenePainter, source: Source) {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw new Error('舞台画布不可用')
  const c = context
  canvas.className = 'scene-art'
  canvas.setAttribute('role', 'img')
  const ambient = document.createElement('canvas')
  ambient.className = 'scene-ambient'
  ambient.setAttribute('aria-hidden', 'true')
  ambient.width = 80
  ambient.height = 45
  const board = document.createElement('section')
  board.className = 'scene-results'
  board.setAttribute('aria-live', 'polite')
  host.append(ambient, canvas, board)

  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  const images = new Map<string, HTMLImageElement>()
  let disposed = false
  let failed = false
  let compact = false
  let width = 0
  let height = 0
  let raf = 0
  let last = 0
  let elapsed = 0
  let slow = 0
  let since = 0
  let duration = 0
  let finish: (() => void) | undefined
  let paint: ReturnType<ScenePainter>
  let candidates = source.candidates()
  let low = candidates.population >= 2000
  let phase: Frame['phase'] = 'idle'
  let winners: Person[] = []
  let title = candidates.title

  function avatar({ id, avatar }: Person) {
    if (!avatar) return null
    const cached = images.get(id)
    if (cached) return cached.complete && cached.naturalWidth ? cached : null
    if (images.size >= 128) {
      const key = images.keys().next().value!
      images.get(key)!.onload = null
      images.delete(key)
    }
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => { if (!disposed && !failed && (phase === 'presenting' || motion?.matches)) requestDraw() }
    images.set(id, img)
    img.src = avatar
    return null
  }

  function requestDraw() {
    if (!disposed && !raf && !failed) raf = requestAnimationFrame(draw)
  }

  // 长名单保留分组；小屏给出额外可读姓名。读屏始终使用同一份结果。
  function syncText() {
    const show = phase === 'presenting' || (phase === 'revealing' && winners.length > 12 && performance.now() - since >= duration * .55)
    const summary = title + ' · ' + (show ? '中奖 ' + winners.length : phase === 'spinning' ? '抽取中' : '本轮 ' + candidates.count) + (phase === 'spinning' ? '' : ' 位')
    canvas.setAttribute('aria-label', summary)
    const large = show && winners.length > 12
    board.dataset.layout = large || failed ? 'board' : compact ? 'caption' : 'accessible'
    const heading = document.createElement('strong')
    heading.textContent = summary
    board.replaceChildren(heading)
    if (!show) return
    const list = document.createElement('ul')
    for (const winner of winners) {
      const item = document.createElement('li')
      item.textContent = winner.label
      list.append(item)
    }
    board.append(list)
    board.scrollTop = 0
  }

  function resize() {
    if (disposed) return
    width = Math.max(1, host.clientWidth)
    height = Math.max(1, host.clientHeight)
    compact = width < 700 && height > width * .75
    const available = Math.max(height * .5, height - (compact ? 102 : 0))
    const size = Math.min(width, available * W / H)
    const pixels = Math.round(Math.min(size * (devicePixelRatio || 1), low ? 1120 : 1920))
    canvas.style.width = size + 'px'
    canvas.style.height = size * H / W + 'px'
    canvas.width = Math.max(1, pixels)
    canvas.height = Math.max(1, Math.round(pixels * H / W))
    c.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0)
    paint = painter(drawing(c, avatar, ambient))
    syncText()
    render(performance.now())
    requestDraw()
  }

  function render(now: number) {
    if (disposed || failed) return
    const reduced = !!motion?.matches
    const age = Math.max(0, now - since)
    const reveal = phase === 'revealing' ? (reduced ? 1 : Math.min(1, age / duration)) : phase === 'presenting' ? 1 : 0
    const spin = phase === 'idle' ? 0 : phase === 'spinning' && !reduced ? step(0, 820, age) : 1
    try {
      c.save()
      paint({
        ...candidates, title, event: source.event, gift: '', phase, elapsed, spin, reveal, winners,
        count: winners.length || candidates.count, compact, low, reduced,
      })
      c.restore()
    } catch {
      // 画面故障仍然让主持人看到已保存的名单，不重抽、不阻塞控制器。
      failed = true
      canvas.hidden = true
      syncText()
    }
    if (phase === 'revealing' && winners.length > 12 && reveal >= .55 && board.dataset.layout !== 'board') syncText()
    if (phase === 'revealing' && (failed || reveal >= 1)) {
      phase = 'presenting'
      syncText()
      finish?.()
    }
  }

  function draw(now: number) {
    raf = 0
    if (disposed || failed) return
    const delta = now - last
    if (last && delta < (phase === 'idle' ? 40 : 15) && !motion?.matches && phase !== 'presenting') { requestDraw(); return }
    if (!motion?.matches && last) elapsed += Math.max(0, Math.min(100, delta))
    last = now
    // 同一轮持续掉帧才降档，避免首帧解码或窗口切换引起误判。
    slow = delta > 36 ? slow + 1 : Math.max(0, slow - 1)
    if (!low && phase === 'spinning' && slow >= 8) {
      low = true
      resize()
      return
    }
    render(now)
    if (!motion?.matches && phase !== 'presenting') requestDraw()
  }

  function switchPhase(next: Frame['phase'], result?: RevealResult, page: number | null = null) {
    if (disposed) return
    finish?.()
    since = performance.now()
    last = 0
    slow = 0
    phase = next
    if (next === 'idle') candidates = source.candidates()
    title = result?.prizeName ?? candidates.title
    winners = result ? winnerGroup(result.winners, page).map(source.person) : []
    syncText()
    // 旋转期间已有帧在等待绘制，停止按钮的事件回调无需额外同步绘制一次揭晓画面。
    if (next !== 'revealing') render(since)
    requestDraw()
  }

  const driver: StageDriver = {
    async idle() { switchPhase('idle') },
    async prepare() { switchPhase('idle') },
    async spin() { switchPhase('spinning') },
    async stop() { switchPhase('idle') },
    async reset() {},
    async present(result) { switchPhase('presenting', result) },
    async group(result, page) { switchPhase('presenting', result, page) },
    async reveal(result, signal) {
      if (disposed || signal.aborted) return
      if (failed || motion?.matches) { switchPhase('presenting', result); return }
      duration = result.presentation === 'ceremonial' ? 3000 : 1600
      switchPhase('revealing', result)
      if (failed) return
      await new Promise<void>(resolve => {
        const end = () => {
          finish = undefined
          signal.removeEventListener('abort', end)
          resolve()
        }
        finish = end
        signal.addEventListener('abort', end, { once: true })
      })
    },
  }

  resize()
  const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => {
    if (width !== host.clientWidth || height !== host.clientHeight) resize()
  }) : null
  observer?.observe(host)
  if (!observer) window.addEventListener('resize', resize)
  motion?.addEventListener?.('change', resize)
  return {
    driver,
    dispose() {
      disposed = true
      finish?.()
      cancelAnimationFrame(raf)
      observer?.disconnect()
      window.removeEventListener('resize', resize)
      motion?.removeEventListener?.('change', resize)
      images.forEach(img => { img.onload = null })
      images.clear()
      canvas.remove()
      board.remove()
      ambient.remove()
    },
  }
}

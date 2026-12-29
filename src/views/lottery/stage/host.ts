import { createLotteryScene, syncSceneLayout } from '../3d/3d'
import { prefersReducedMotion } from '../3d/stage-motion'
import { syncSceneMusic } from '../core/lottery-music'
import { syncSceneTheme, type ThemeId } from '../core/lottery-theme'
import { bus } from '../core/event-bus'
import type { LotteryConfig } from '../core/lottery-config'
import { dispatchLotteryCommand, disposeControllerFlow } from '../core/lottery-controller'
import STATUS from '../core/lottery-status'
import { isShowcaseActive, startShowcase, stopShowcase } from '../core/lottery-showcase'
import { getStageAppearance, sceneForPrize, subscribeStageAppearance, updateStageAppearance } from '../core/stage-appearance'
import { toast } from '../components/feedback'
import { isCardScene, type SceneId } from './catalog'
import { createCanvasStage } from './canvas'
import { stageData } from './data'
import { bindStage, currentStage, original, registerStageLoader } from './driver'
import { loadPainter } from './registry'

const themes: Record<SceneId, ThemeId> = {
  corona: 'obsidian', mobius: 'festive', lantern: 'obsidian', landscape: 'paper', corridor: 'classic',
  newspaper: 'paper', fireworks: 'cyan', 'double-helix': 'obsidian',
  departures: 'obsidian', 'neon-street': 'synthwave', capsule: 'paper', original: 'classic', evolution: 'classic',
}

export function preferredScene(config: LotteryConfig) {
  return sceneForPrize(config.currentPrize ?? config.prizeList.at(-1)?.id)
}

// React 只挂载一个宿主。切换舞台不重置控制器，旧异步加载也不能写入新宿主。
export function mountStage(host: HTMLElement, config: LotteryConfig, onScene: (id: SceneId) => void) {
  const data = stageData(config.cardList)
  let disposed = false
  let release: (() => void) | undefined
  let releaseLighting: (() => void) | undefined
  let active: SceneId | undefined
  let requested = preferredScene(config)
  let generation = 0
  let refit = 0
  let initial = true
  let prefs = getStageAppearance()

  function stopLighting() {
    const cleanup = releaseLighting
    releaseLighting = undefined
    cleanup?.()
  }

  function mountCards() {
    const { cardList, cardListWinAll, colCount, rowCount } = config
    const lease = createLotteryScene({ cardList, cardListWinAll, colCount, rowCount })
    release = lease.dispose
    bindStage(original)
    // 光效初始化失败时保留可用的经典舞台和卡片清理回调。
    active = 'original'
  }

  async function load() {
    const id = requested = preferredScene(config)
    const version = ++generation
    if (disposed || id === active) return
    try {
      const painter = isCardScene(id) ? null : await loadPainter(id)
      const lighting = id === 'evolution' ? await import('../3d/evolution-lighting') : null
      if (disposed || generation !== version) return
      // 分块加载成功后才清理旧光效，清理与 CSS3D 租约相互独立。
      stopLighting()
      // 两套姓名卡舞台间切换只更新外观，保留现有 DOM、相机和动画循环。
      if (painter || !isCardScene(active)) {
        release?.()
        release = undefined
        delete host.dataset.stagePhase
        delete host.dataset.revealPresentation
      }
      if (painter) {
        const stage = createCanvasStage(host, painter, {
          event: config.headerTitle,
          person: data.person,
          candidates: () => data.candidates(config.getCurrentPrize() ?? config.prizeList.at(-1), config.cardListRemainAll),
        })
        release = stage.dispose
        bindStage(stage.driver)
      } else {
        if (!release) mountCards()
        if (lighting) releaseLighting = lighting.mountEvolutionLighting(host)
      }
      active = id
    } catch {
      if (disposed || generation !== version) return
      if (!release) {
        host.replaceChildren()
        mountCards()
      }
      // 选择器与实际舞台一致，避免显示尚未加载的场景，也允许再次主动选择。
      if (active && requested === preferredScene(config)) {
        requested = active
        const key = config.currentPrize ?? config.prizeList.at(-1)?.id
        if (key && Object.hasOwn(prefs.sceneByPrize, key)) {
          updateStageAppearance({ sceneByPrize: { ...prefs.sceneByPrize, [key]: active } })
        } else updateStageAppearance({ sceneId: active })
      }
      toast('场景加载失败，已保留可用舞台，请检查网络或刷新后重试')
    }
    if (active) {
      syncSceneTheme(themes[active])
      syncSceneMusic(active)
      host.dataset.scene = active
      onScene(active)
    }
  }

  function autoPlay() {
    if (!disposed && isCardScene(active) && STATUS.getPhase() === 'idle'
      && prefs.autoShowcase && !prefersReducedMotion()) {
      void startShowcase(undefined, { startAfter: prefs.idleLayout })
    }
  }

  function applyPreferences() {
    if (disposed || initial || (!STATUS.isWait() && !isShowcaseActive())) return
    if (requested !== preferredScene(config)) {
      void dispatchLotteryCommand({ action: 'applyScene' }).then(autoPlay)
    }
  }

  const unregister = registerStageLoader(load)
  const unsubscribe = subscribeStageAppearance(() => {
    const previous = prefs
    prefs = getStageAppearance()
    applyPreferences()
    if (prefs.prizeDock === previous.prizeDock && prefs.actionDock === previous.actionDock) return
    cancelAnimationFrame(refit)
    refit = requestAnimationFrame(() => {
      if (isCardScene(active)) syncSceneLayout(STATUS.isWait())
    })
  })
  const offStatus = STATUS.subscribe(() => {
    if (STATUS.isWait() && requested !== preferredScene(config)) queueMicrotask(applyPreferences)
  })
  const interrupt = () => { if (isShowcaseActive()) stopShowcase({ finish: true }) }
  host.addEventListener('pointerdown', interrupt, true)
  host.addEventListener('wheel', interrupt, { capture: true, passive: true })

  void load().then(async () => {
    if (disposed) return
    await currentStage().idle(prefs.idleLayout, 1000)
    if (disposed) return
    initial = false
    bus.emit('lottery-3d-init')
    applyPreferences()
    queueMicrotask(autoPlay)
  })
  return () => {
    if (disposed) return
    disposed = true
    unsubscribe()
    offStatus()
    cancelAnimationFrame(refit)
    host.removeEventListener('pointerdown', interrupt, true)
    host.removeEventListener('wheel', interrupt, true)
    disposeControllerFlow()
    unregister()
    try {
      stopLighting()
    } finally {
      release?.()
    }
  }
}

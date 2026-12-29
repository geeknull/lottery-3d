import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  DEFAULT_STAGE_APPEARANCE,
  IDLE_LAYOUTS,
  sceneForPrize,
  initStageAppearance,
  getStageAppearance,
  resetStageAppearance,
  updateStageAppearance,
  resolveEffectiveActionDock,
  resolveEffectiveTitleAlign,
  subscribeStageAppearance,
} from './stage-appearance'

beforeEach(() => {
  localStorage.clear()
  delete document.documentElement.dataset.theme
  delete document.documentElement.dataset.prizeDock
  delete document.documentElement.dataset.actionDock
  delete document.documentElement.dataset.titleAlign
  delete document.documentElement.dataset.focusMode
  delete document.documentElement.dataset.backdropStars
  initStageAppearance()
})

describe('stage-appearance', () => {
  it('新安装使用恒星日冕，老外观保留经典舞台，按奖项覆盖且校验场景 ID', () => {
    expect(sceneForPrize('大奖')).toBe('corona')
    localStorage.setItem('___lottery_appearance___', '{"idleLayout":"grid"}')
    expect(initStageAppearance().sceneId).toBe('original')
    updateStageAppearance({ sceneByPrize: { 大奖: 'fireworks' } })
    expect(sceneForPrize('大奖', initStageAppearance())).toBe('fireworks')
    expect(sceneForPrize('constructor')).toBe('original')
    localStorage.setItem('___lottery_appearance___', '{"sceneId":"mobius","sceneByPrize":{"大奖":"未知"}}')
    expect(sceneForPrize('大奖', initStageAppearance())).toBe('mobius')
  })

  it('已下架的舞台换成相近舞台，全场和按奖项的选择都不丢', () => {
    localStorage.setItem('___lottery_appearance___', '{"sceneId":"photo-wall","sceneByPrize":{"特等奖":"golden-fan","一等奖":"lantern"}}')
    const prefs = initStageAppearance()
    expect(prefs.sceneId).toBe('evolution')
    expect(prefs.sceneByPrize).toEqual({ 特等奖: 'mobius', 一等奖: 'lantern' })
  })

  it('经典舞台默认开场使用 3D 球体、自动轮播、居中标题、底部横排、底部操作栏、开启专注与微晃', () => {
    expect(getStageAppearance()).toEqual(DEFAULT_STAGE_APPEARANCE)
    expect(IDLE_LAYOUTS.map(item => item.id)).toEqual(['sphere', 'helix', 'grid', 'table'])
    expect(getStageAppearance().autoShowcase).toBe(true)
    expect(document.documentElement.dataset.prizeDock).toBe('bottom')
    expect(document.documentElement.dataset.actionDock).toBe('bottom')
    expect(document.documentElement.dataset.titleAlign).toBe('center')
    expect(document.documentElement.dataset.focusMode).toBe('on')
    expect(document.documentElement.dataset.backdropStars).toBe('auto')
  })

  it('随配置刷新时仅保存新外观，旧舞台不触发切场', () => {
    const listener = vi.fn()
    const unsub = subscribeStageAppearance(listener)
    try {
      updateStageAppearance({ sceneId: 'landscape', prizeDock: 'left', sceneByPrize: { 二等奖: 'original' } }, 'reload')
      expect(listener).not.toHaveBeenCalled()
      expect(sceneForPrize()).toBe('corona')
      expect(document.documentElement.dataset.prizeDock).toBe('bottom')
      initStageAppearance()
      expect(sceneForPrize()).toBe('landscape')
      expect(sceneForPrize('二等奖')).toBe('original')
      expect(document.documentElement.dataset.prizeDock).toBe('left')
    } finally {
      unsub()
    }
  })

  it('恢复默认外观时一次更新全部布局、动效和按奖项场景，重新加载仍为恒星日冕', () => {
    updateStageAppearance({
      sceneId: 'evolution', sceneByPrize: { 大奖: 'landscape' }, idleLayout: 'grid', autoShowcase: false,
      prizeDock: 'left', actionDock: 'with-prizes', titleAlign: 'hidden', idleSway: false, focusMode: false, backdropStars: 'on',
    })
    const listener = vi.fn(getStageAppearance)
    const unsubscribe = subscribeStageAppearance(listener)
    try {
      expect(resetStageAppearance()).toBe(true)
      expect(listener).toHaveBeenCalledTimes(1)
      expect(listener).toHaveReturnedWith(DEFAULT_STAGE_APPEARANCE)
      expect(sceneForPrize('大奖')).toBe('corona')
      expect(document.documentElement.dataset.actionDock).toBe('bottom')
      expect(document.documentElement.dataset.focusMode).toBe('on')
      expect(initStageAppearance()).toEqual(DEFAULT_STAGE_APPEARANCE)
    } finally {
      unsubscribe()
    }
  })

  it('存储只读时在本窗口恢复默认外观并报告未保存', () => {
    updateStageAppearance({ sceneId: 'landscape', titleAlign: 'hidden' })
    const remove = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw Error('denied') })
    try {
      expect(resetStageAppearance()).toBe(false)
      expect(getStageAppearance()).toEqual(DEFAULT_STAGE_APPEARANCE)
      expect(document.documentElement.dataset.titleAlign).toBe('center')
    } finally {
      remove.mockRestore()
    }
  })

  it('更新单个外观参数会即时写入 DOM、持久化并通知订阅者', () => {
    const listener = vi.fn()
    const unsub = subscribeStageAppearance(listener)
    updateStageAppearance({ idleLayout: 'helix', autoShowcase: false, prizeDock: 'left', actionDock: 'with-prizes', focusMode: false, backdropStars: 'off' })
    expect(listener).toHaveBeenCalledTimes(1)
    expect(document.documentElement.dataset.prizeDock).toBe('left')
    expect(document.documentElement.dataset.actionDock).toBe('with-prizes')
    expect(document.documentElement.dataset.focusMode).toBe('off')
    expect(document.documentElement.dataset.backdropStars).toBe('off')

    initStageAppearance()
    expect(getStageAppearance()).toEqual({
      sceneId: 'corona',
      sceneByPrize: {},
      idleLayout: 'helix',
      autoShowcase: false,
      prizeDock: 'left',
      actionDock: 'with-prizes',
      titleAlign: 'center',
      focusMode: false,
      idleSway: true,
      backdropStars: 'off',
    })
    unsub()
  })

  it('背景星空支持跟随主题 / 开启 / 关闭，非法值回退 auto', () => {
    updateStageAppearance({ backdropStars: 'on' })
    expect(document.documentElement.dataset.backdropStars).toBe('on')
    localStorage.setItem('___lottery_appearance___', JSON.stringify({ backdropStars: 'invalid' }))
    expect(initStageAppearance().backdropStars).toBe('auto')
    expect(document.documentElement.dataset.backdropStars).toBe('auto')
  })

  it('仅在奖项居左时允许操作栏随左侧栏，否则固定在底部', () => {
    updateStageAppearance({ prizeDock: 'left', actionDock: 'bottom' })
    expect(resolveEffectiveActionDock(getStageAppearance())).toBe('bottom')
    expect(document.documentElement.dataset.actionDock).toBe('bottom')

    updateStageAppearance({ prizeDock: 'left', actionDock: 'with-prizes' })
    expect(resolveEffectiveActionDock(getStageAppearance())).toBe('with-prizes')
    expect(document.documentElement.dataset.actionDock).toBe('with-prizes')

    updateStageAppearance({ prizeDock: 'top' })
    expect(resolveEffectiveActionDock(getStageAppearance())).toBe('bottom')
    expect(document.documentElement.dataset.actionDock).toBe('bottom')
  })

  it('顶部胶囊模式下居中标题自动避让到左上，避免重叠', () => {
    updateStageAppearance({ prizeDock: 'top', titleAlign: 'center' })
    expect(resolveEffectiveTitleAlign(getStageAppearance())).toBe('left')
    expect(document.documentElement.dataset.titleAlign).toBe('left')

    updateStageAppearance({ titleAlign: 'hidden' })
    expect(document.documentElement.dataset.titleAlign).toBe('hidden')
  })

  it('损坏的本地存储回退默认值，不抛错', () => {
    localStorage.setItem('___lottery_appearance___', '{broken')
    expect(initStageAppearance()).toEqual(DEFAULT_STAGE_APPEARANCE)
  })
})

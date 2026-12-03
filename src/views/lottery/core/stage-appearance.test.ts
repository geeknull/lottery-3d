import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  DEFAULT_STAGE_APPEARANCE,
  STAGE_PRESETS,
  initStageAppearance,
  getStageAppearance,
  updateStageAppearance,
  applyStagePreset,
  resolveEffectiveTitleAlign,
  subscribeStageAppearance,
} from './stage-appearance'
import { loadTheme } from './lottery-theme'

beforeEach(() => {
  localStorage.clear()
  delete document.documentElement.dataset.theme
  delete document.documentElement.dataset.prizeDock
  delete document.documentElement.dataset.titleAlign
  delete document.documentElement.dataset.focusMode
  initStageAppearance()
})

describe('stage-appearance', () => {
  it('默认采用全宽底部横排、居中标题、开启专注与待机微晃', () => {
    expect(getStageAppearance()).toEqual(DEFAULT_STAGE_APPEARANCE)
    expect(document.documentElement.dataset.prizeDock).toBe('bottom')
    expect(document.documentElement.dataset.titleAlign).toBe('center')
    expect(document.documentElement.dataset.focusMode).toBe('on')
  })

  it('更新单个外观参数会即时写入 DOM、持久化并通知订阅者', () => {
    const listener = vi.fn()
    const unsub = subscribeStageAppearance(listener)
    updateStageAppearance({ prizeDock: 'left', focusMode: false })
    expect(listener).toHaveBeenCalledTimes(1)
    expect(document.documentElement.dataset.prizeDock).toBe('left')
    expect(document.documentElement.dataset.focusMode).toBe('off')

    initStageAppearance()
    expect(getStageAppearance()).toEqual({
      prizeDock: 'left',
      titleAlign: 'center',
      focusMode: false,
      idleSway: true,
    })
    unsub()
  })

  it('顶部胶囊模式下居中标题自动避让到左上，避免重叠', () => {
    updateStageAppearance({ prizeDock: 'top', titleAlign: 'center' })
    expect(resolveEffectiveTitleAlign(getStageAppearance())).toBe('left')
    expect(document.documentElement.dataset.titleAlign).toBe('left')

    updateStageAppearance({ titleAlign: 'hidden' })
    expect(document.documentElement.dataset.titleAlign).toBe('hidden')
  })

  it('一键场景预设会同时切换主题与舞台参数（含经典复刻）', () => {
    expect(STAGE_PRESETS.map(p => p.id)).toEqual(['gala', 'studio', 'cinema', 'classic'])
    applyStagePreset('classic')
    expect(loadTheme()).toBe('classic')
    expect(getStageAppearance()).toEqual({
      prizeDock: 'left',
      titleAlign: 'center',
      focusMode: false,
      idleSway: false,
    })

    applyStagePreset('gala')
    expect(loadTheme()).toBe('festive')
    expect(getStageAppearance().prizeDock).toBe('bottom')
  })

  it('损坏的本地存储回退默认值，不抛错', () => {
    localStorage.setItem('___lottery_appearance___', '{broken')
    expect(initStageAppearance()).toEqual(DEFAULT_STAGE_APPEARANCE)
  })
})

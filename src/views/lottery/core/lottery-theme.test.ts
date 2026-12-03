import { describe, it, expect, beforeEach, vi } from 'vitest'
import { THEMES, loadTheme, getActiveTheme, getThemePalette, applyTheme, initTheme, subscribeTheme } from './lottery-theme'

beforeEach(() => {
  localStorage.clear()
  delete document.documentElement.dataset.theme
})

describe('lottery-theme', () => {
  it('内置 4 套主题（含经典赛博），默认深空极光 cyan', () => {
    expect(THEMES.map(t => t.id)).toEqual(['cyan', 'festive', 'violet', 'classic'])
    expect(loadTheme()).toBe('cyan')
  })

  it('applyTheme 设置 data-theme、持久化并通知订阅者', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeTheme(listener)
    applyTheme('festive')
    expect(document.documentElement.dataset.theme).toBe('festive')
    expect(loadTheme()).toBe('festive')
    expect(getActiveTheme()).toBe('festive')
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
  })

  it('存储里是非法值时回退默认主题', () => {
    localStorage.setItem('___lottery_theme___', '不存在的主题')
    expect(loadTheme()).toBe('cyan')
  })

  it('initTheme 启动时应用持久化的主题', () => {
    applyTheme('violet')
    delete document.documentElement.dataset.theme
    initTheme()
    expect(document.documentElement.dataset.theme).toBe('violet')
  })

  it('每套主题都有独立的画布色板，盛典红金不再使用冷青黑底', () => {
    const cyan = getThemePalette('cyan')
    const festive = getThemePalette('festive')
    const classic = getThemePalette('classic')
    expect(festive.bgBottom).not.toBe(cyan.bgBottom)
    expect(festive.bgBottom).not.toBe('#000a14')
    expect(classic.bgBottom).toBe('#000a14')
    expect(festive.confetti.length).toBeGreaterThanOrEqual(4)
  })
})

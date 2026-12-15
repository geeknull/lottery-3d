import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  THEMES,
  THEME_GROUPS,
  loadTheme,
  loadCustomColors,
  getCustomColors,
  getActiveTheme,
  getThemeMeta,
  getThemePalette,
  pickThemeForStyle,
  applyTheme,
  followSceneTheme,
  isFollowingSceneTheme,
  applyCustomColors,
  resetCustomColors,
  initTheme,
  subscribeTheme,
  syncSceneTheme,
} from './lottery-theme'
import { CUSTOM_COLOR_CSS_VAR_KEYS } from './custom-colors'

beforeEach(() => {
  localStorage.clear()
  delete document.documentElement.dataset.theme
  delete document.documentElement.dataset.themeStyle
  delete document.documentElement.dataset.colorScheme
  delete document.documentElement.dataset.customColors
  document.documentElement.style.colorScheme = ''
  for (const key of CUSTOM_COLOR_CSS_VAR_KEYS) {
    document.documentElement.style.removeProperty(key)
  }
  initTheme()
})

describe('lottery-theme', () => {
  it('内置 12 套主题（每组 4 套：简约实体 / 剧场光影 / 霓虹赛博），默认经典赛博 classic', () => {
    expect(THEMES.map(t => t.id)).toEqual([
      'paper', 'slate', 'crimson', 'obsidian',
      'cyan', 'festive', 'violet', 'emerald',
      'classic', 'amber', 'synthwave', 'matrix',
    ])
    expect(THEME_GROUPS.map(g => g.id)).toEqual(['matte', 'stage', 'cyber'])
    for (const g of THEME_GROUPS) {
      expect(THEMES.filter(t => t.group === g.id)).toHaveLength(4)
    }
    expect(loadTheme()).toBe('classic')
  })

  it('applyTheme 设置 data-theme、data-theme-style、colorScheme、持久化并通知订阅者', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeTheme(listener)
    applyTheme('paper')
    expect(document.documentElement.dataset.theme).toBe('paper')
    expect(document.documentElement.dataset.themeStyle).toBe('matte')
    expect(document.documentElement.dataset.colorScheme).toBe('light')
    expect(loadTheme()).toBe('paper')
    expect(getActiveTheme()).toBe('paper')
    expect(getThemeMeta('paper').colorScheme).toBe('light')
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
  })

  it('存储里是非法值时回退默认主题', () => {
    localStorage.setItem('___lottery_theme___', '不存在的主题')
    expect(loadTheme()).toBe('classic')
    expect(isFollowingSceneTheme()).toBe(true)
  })

  it('手选同款配色也会固定，恢复跟随时通知订阅者，刷新后继续跟随', () => {
    syncSceneTheme('obsidian')
    expect(isFollowingSceneTheme()).toBe(true)
    const listener = vi.fn(isFollowingSceneTheme)
    const unsubscribe = subscribeTheme(listener)
    try {
      applyTheme('obsidian')
      expect(listener).toHaveLastReturnedWith(false)
      followSceneTheme()
      expect(listener).toHaveLastReturnedWith(true)
      expect(listener).toHaveBeenCalledTimes(2)
      expect(localStorage.getItem('___lottery_theme___')).toBeNull()
      syncSceneTheme('slate')
      expect(getActiveTheme()).toBe('slate')
      initTheme()
      syncSceneTheme('festive')
      expect(getActiveTheme()).toBe('festive')
    } finally {
      unsubscribe()
    }
  })

  it('沿用旧的手动配色和自定义，恢复跟随时直接切到当前场景并清理色槽', () => {
    localStorage.setItem('___lottery_theme___', 'festive')
    localStorage.setItem('___lottery_custom_colors___', '{"accent":"#facc15"}')
    initTheme()
    syncSceneTheme('paper')
    expect(getActiveTheme()).toBe('festive')
    expect(isFollowingSceneTheme()).toBe(false)
    expect(getCustomColors().accent).toBe('#facc15')
    expect(followSceneTheme()).toBe(true)
    expect(getActiveTheme()).toBe('paper')
    expect(isFollowingSceneTheme()).toBe(true)
    expect(getCustomColors()).toEqual({})
    expect(localStorage.getItem('___lottery_custom_colors___')).toBeNull()
    expect(document.documentElement.dataset.customColors).toBeUndefined()
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('')
  })

  it('本地存储只读时，恢复跟随仍会覆盖旧的手选和本次未写入的配色', () => {
    applyTheme('festive')
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw Error('quota') })
    const remove = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw Error('denied') })
    try {
      applyTheme('emerald')
      applyCustomColors({ accent: '#cda049' })
      syncSceneTheme('paper')
      expect(isFollowingSceneTheme()).toBe(false)
      expect(followSceneTheme()).toBe(false)
      expect(getActiveTheme()).toBe('paper')
      expect(isFollowingSceneTheme()).toBe(true)
      syncSceneTheme('slate')
      expect(loadTheme()).toBe('slate')
      expect(getCustomColors()).toEqual({})
      expect(localStorage.getItem('___lottery_theme___')).toBe('festive')
    } finally {
      write.mockRestore()
      remove.mockRestore()
    }
  })

  it('initTheme 启动时应用持久化的主题、分组样式、明暗色彩模式与三色槽自定义颜色', () => {
    applyTheme('amber')
    applyCustomColors({ stageBg: '#F8FAFC', accent: '#2563EB', winnerBg: '#991B1B' })
    delete document.documentElement.dataset.theme
    delete document.documentElement.dataset.themeStyle
    delete document.documentElement.dataset.colorScheme
    delete document.documentElement.dataset.customColors
    for (const key of CUSTOM_COLOR_CSS_VAR_KEYS) {
      document.documentElement.style.removeProperty(key)
    }
    initTheme()
    expect(document.documentElement.dataset.theme).toBe('amber')
    expect(document.documentElement.dataset.themeStyle).toBe('cyber')
    // 纯白自定义底色自动切为 light 模式
    expect(document.documentElement.dataset.colorScheme).toBe('light')
    expect(document.documentElement.dataset.customColors).toBe('on')
    expect(loadCustomColors()).toEqual({ stageBg: '#f8fafc', accent: '#2563eb', winnerBg: '#991b1b' })
    expect(getCustomColors()).toEqual({ stageBg: '#f8fafc', accent: '#2563eb', winnerBg: '#991b1b' })
    expect(document.documentElement.style.getPropertyValue('--winner-bg-1')).toBe('#991b1b')
  })

  it('pickThemeForStyle 在跨风格切换时按相近色系自然衔接', () => {
    expect(pickThemeForStyle('festive', 'matte')).toBe('crimson')
    expect(pickThemeForStyle('festive', 'cyber')).toBe('amber')
    expect(pickThemeForStyle('emerald', 'cyber')).toBe('matrix')
    expect(pickThemeForStyle('cyan', 'cyber')).toBe('classic')
    expect(pickThemeForStyle('obsidian', 'stage')).toBe('violet')
  })

  it('applyCustomColors 独立更新三色槽、持久化、同步画布/喜报色板，resetCustomColors 完整清理', () => {
    applyTheme('paper')
    const basePalette = getThemePalette('paper')
    const listener = vi.fn()
    const unsubscribe = subscribeTheme(listener)

    applyCustomColors({ accent: '#EA580C', winnerBg: '#991B1B' })
    expect(getCustomColors()).toEqual({ accent: '#ea580c', winnerBg: '#991b1b' })
    expect(document.documentElement.dataset.customColors).toBe('on')
    expect(document.documentElement.style.getPropertyValue('--accent')).toBeTruthy()
    expect(document.documentElement.style.getPropertyValue('--winner-bg-1')).toBe('#991b1b')
    expect(listener).toHaveBeenCalledTimes(1)

    // 增量修改舞台底色为深蓝，自动切为 dark 并保留另外两个色槽
    applyCustomColors({ stageBg: '#0b192c' })
    expect(getCustomColors()).toEqual({ stageBg: '#0b192c', accent: '#ea580c', winnerBg: '#991b1b' })
    expect(document.documentElement.dataset.colorScheme).toBe('dark')
    const customPalette = getThemePalette('paper')
    expect(customPalette.bgTop).toBe('#0b192c')
    expect(customPalette.posterHeaderText).toBe('#f8fafc')
    expect(customPalette.confetti[0]).toBe('#ea580c')

    // 单独恢复舞台底色后回到 light 模式
    applyCustomColors({ stageBg: null })
    expect(document.documentElement.dataset.colorScheme).toBe('light')
    expect(getCustomColors()).toEqual({ accent: '#ea580c', winnerBg: '#991b1b' })

    // 切到其他预设主题时自动覆盖清空自定义颜色，避免调乱后回不去
    applyTheme('festive')
    expect(getCustomColors()).toEqual({})
    expect(loadCustomColors()).toEqual({})
    expect(document.documentElement.dataset.customColors).toBeUndefined()
    for (const key of CUSTOM_COLOR_CSS_VAR_KEYS) {
      expect(document.documentElement.style.getPropertyValue(key)).toBe('')
    }

    // 再次叠加自定义颜色后，resetCustomColors 或重选当前主题均可完整清理
    applyTheme('paper')
    applyCustomColors({ accent: '#ea580c' })
    expect(document.documentElement.dataset.customColors).toBe('on')
    resetCustomColors()
    expect(getCustomColors()).toEqual({})
    expect(document.documentElement.dataset.customColors).toBeUndefined()
    for (const key of CUSTOM_COLOR_CSS_VAR_KEYS) {
      expect(document.documentElement.style.getPropertyValue(key)).toBe('')
    }
    expect(getThemePalette('paper')).toEqual(basePalette)
    unsubscribe()
  })

  it('每套主题画布色板与背景模式配置正确', () => {
    for (const id of ['paper', 'slate', 'crimson', 'obsidian'] as const) {
      const palette = getThemePalette(id)
      expect(palette.backdrop).toBe('solid')
      expect(palette.confetti.length).toBeGreaterThanOrEqual(4)
      expect(palette.posterHeaderText).toBeTruthy()
    }
    expect(getThemePalette('paper').posterHeaderText).not.toBe('#ffffff')
    expect(getThemePalette('slate').posterHeaderText).not.toBe('#ffffff')

    for (const id of ['classic', 'amber', 'synthwave', 'matrix'] as const) {
      const palette = getThemePalette(id)
      expect(palette.backdrop).toBe('classic-stars')
      expect(palette.confetti.length).toBeGreaterThanOrEqual(4)
    }

    const emerald = getThemePalette('emerald')
    expect(emerald.backdrop).toBe('stars')
    expect(emerald.confetti.length).toBeGreaterThanOrEqual(4)

    const cyan = getThemePalette('cyan')
    const festive = getThemePalette('festive')
    const classic = getThemePalette('classic')
    expect(cyan.backdrop).toBe('stars')
    expect(festive.bgBottom).not.toBe(cyan.bgBottom)
    expect(festive.bgBottom).not.toBe('#000a14')
    expect(classic.bgBottom).toBe('#000a14')
    expect(festive.confetti.length).toBeGreaterThanOrEqual(4)
  })
})

it('主题无法写入时仍保留主持人的本次选择，切换场景不覆盖', () => {
  syncSceneTheme('obsidian')
  expect(loadTheme()).toBe('obsidian')
  const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw Error('quota') })
  try {
    applyTheme('emerald')
    syncSceneTheme('paper')
    expect(getActiveTheme()).toBe('emerald')
    expect(loadTheme()).toBe('emerald')
  } finally {
    write.mockRestore()
    initTheme()
  }
})

it('自定义色槽不固定场景配色，清空色槽后仍跟随场景', () => {
  syncSceneTheme('obsidian')
  applyCustomColors({ accent: '#cda049' })
  expect(isFollowingSceneTheme()).toBe(false)
  syncSceneTheme('slate')
  expect(getCustomColors().accent).toBe('#cda049')
  resetCustomColors()
  expect(isFollowingSceneTheme()).toBe(true)
  syncSceneTheme('paper')
  expect(getActiveTheme()).toBe('paper')
  expect(localStorage.getItem('___lottery_theme___')).toBeNull()
  initTheme()
})

// 主题配色：样式变量收敛在 lottery-theme.scss，Canvas/导出画布所需的色板收敛在这里。
// 保留旧版 theme id（cyan / festive / violet）平滑升级，并新增 classic（经典赛博）用于对比与怀旧。

export const THEMES = [
  { id: 'cyan', name: '深空极光', swatch: '#38d9dc' },
  { id: 'festive', name: '盛典红金', swatch: '#d92b3a' },
  { id: 'violet', name: '星云紫金', swatch: '#a78bfa' },
  { id: 'classic', name: '经典赛博', swatch: '#00a8a8' },
] as const

export type ThemeId = typeof THEMES[number]['id']

export interface ThemeCanvasPalette {
  bgTop: string
  bgBottom: string
  starRgb: string
  confetti: readonly string[]
  posterBgTop: string
  posterBgBottom: string
  posterTitle: string
  posterAccent: string
  posterText: string
}

const PALETTES: Record<ThemeId, ThemeCanvasPalette> = {
  cyan: {
    bgTop: '#081523',
    bgBottom: '#040911',
    starRgb: '148, 226, 242',
    confetti: ['#7aeef2', '#f4c96b', '#e0f7fa', '#38bdf8', '#ffe7a8'],
    posterBgTop: '#0a1c2e',
    posterBgBottom: '#040911',
    posterTitle: '#f4c96b',
    posterAccent: '#7aeef2',
    posterText: '#eef8fc',
  },
  festive: {
    bgTop: '#2c080e',
    bgBottom: '#140407',
    starRgb: '255, 214, 140',
    confetti: ['#fad276', '#e63946', '#fff1cc', '#f4a261', '#ffd166'],
    posterBgTop: '#360a12',
    posterBgBottom: '#160408',
    posterTitle: '#fad276',
    posterAccent: '#ffe2a4',
    posterText: '#fff8ee',
  },
  violet: {
    bgTop: '#170e2e',
    bgBottom: '#090613',
    starRgb: '218, 198, 255',
    confetti: ['#d4b8ff', '#f2cfa0', '#ffffff', '#a78bfa', '#f472b6'],
    posterBgTop: '#1f123d',
    posterBgBottom: '#090613',
    posterTitle: '#f2cfa0',
    posterAccent: '#dfd0ff',
    posterText: '#f7f4ff',
  },
  classic: {
    bgTop: '#000a14',
    bgBottom: '#000a14',
    starRgb: '160, 218, 225',
    confetti: ['#ffd166', '#f4a261', '#ffe8a1', '#7fffff', '#4fd8d8', '#ffffff'],
    posterBgTop: '#04141c',
    posterBgBottom: '#02080c',
    posterTitle: '#00ffff',
    posterAccent: '#7fffff',
    posterText: '#e8f4f8',
  },
}

const THEME_KEY = '___lottery_theme___'
const DEFAULT_THEME: ThemeId = 'cyan'
const listeners = new Set<() => void>()

function isThemeId(value: string | null | undefined): value is ThemeId {
  return THEMES.some(t => t.id === value)
}

export function loadTheme(): ThemeId {
  const saved = localStorage.getItem(THEME_KEY)
  return isThemeId(saved) ? saved : DEFAULT_THEME
}

export function getActiveTheme(): ThemeId {
  const attr = typeof document !== 'undefined' ? document.documentElement.dataset.theme : undefined
  return isThemeId(attr) ? attr : loadTheme()
}

export function getThemePalette(id?: ThemeId): ThemeCanvasPalette {
  const resolved = id && isThemeId(id) ? id : getActiveTheme()
  return PALETTES[resolved]
}

export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function applyTheme(id: ThemeId): void {
  document.documentElement.dataset.theme = id
  localStorage.setItem(THEME_KEY, id)
  listeners.forEach(fn => fn())
}

// 应用启动时恢复持久化的主题
export function initTheme(): void {
  document.documentElement.dataset.theme = loadTheme()
}

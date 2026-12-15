// 主题配色：样式变量收敛在 lottery-theme.scss，Canvas 背景/彩带/导出喜报色板收敛在这里。
// 按气质分为三组（每组 4 套，整齐 2×2 排布）：
// - 简约实体（matte）：宣纸素白 / 晴空雾灰 / 朱红纸金 / 曜石素黑（纯净无光晕、无星空）
// - 剧场光影（stage）：深空极光 / 盛典红金 / 星云紫金 / 翡翠鎏金（克制双色舞台氛围光）
// - 霓虹赛博（cyber）：经典赛博[默认] / 琥珀终端 / 霓虹品红 / 矩阵翠绿（纯黑虚空 + 锐利霓虹线 + 四边流光）
// 保留旧版 theme id（cyan / festive / violet / classic）兼容存档与活动文件夹导入。

import { removeStoredItem } from './storage-remove'
import {
  CUSTOM_COLOR_CSS_VAR_KEYS,
  countCustomColors,
  deriveCustomColorVars,
  normalizeCustomColors,
  normalizeHexColor,
  type CustomColors,
  type CustomColorsPatch,
} from './custom-colors'

export type ThemeGroup = 'matte' | 'stage' | 'cyber'
export type ThemeColorScheme = 'light' | 'dark'
export type ThemeBackdrop = 'solid' | 'stars' | 'classic-stars'

export const THEME_GROUPS = [
  { id: 'matte', label: '简约实体' },
  { id: 'stage', label: '剧场光影' },
  { id: 'cyber', label: '霓虹赛博' },
] as const satisfies readonly { id: ThemeGroup; label: string }[]

export const THEMES = [
  { id: 'paper', name: '宣纸素白', group: 'matte', colorScheme: 'light', swatch: '#1c1917', swatchBg: '#f6f3ec' },
  { id: 'slate', name: '晴空雾灰', group: 'matte', colorScheme: 'light', swatch: '#2563eb', swatchBg: '#eef3f8' },
  { id: 'crimson', name: '朱红纸金', group: 'matte', colorScheme: 'dark', swatch: '#eab957', swatchBg: '#8c121e' },
  { id: 'obsidian', name: '曜石素黑', group: 'matte', colorScheme: 'dark', swatch: '#e2bc6b', swatchBg: '#16171b' },
  { id: 'cyan', name: '深空极光', group: 'stage', colorScheme: 'dark', swatch: '#38bdf8', swatchBg: '#08192e' },
  { id: 'festive', name: '盛典红金', group: 'stage', colorScheme: 'dark', swatch: '#e11d48', swatchBg: '#4a0b16' },
  { id: 'violet', name: '星云紫金', group: 'stage', colorScheme: 'dark', swatch: '#8b5cf6', swatchBg: '#151136' },
  { id: 'emerald', name: '翡翠鎏金', group: 'stage', colorScheme: 'dark', swatch: '#10b981', swatchBg: '#062920' },
  { id: 'classic', name: '经典赛博', group: 'cyber', colorScheme: 'dark', swatch: '#00d8d8', swatchBg: '#000a14' },
  { id: 'amber', name: '琥珀终端', group: 'cyber', colorScheme: 'dark', swatch: '#ffbb1c', swatchBg: '#080502' },
  { id: 'synthwave', name: '霓虹品红', group: 'cyber', colorScheme: 'dark', swatch: '#ff2a8a', swatchBg: '#080312' },
  { id: 'matrix', name: '矩阵翠绿', group: 'cyber', colorScheme: 'dark', swatch: '#00f068', swatchBg: '#010904' },
] as const

export type ThemeId = typeof THEMES[number]['id']
export type ThemeMeta = typeof THEMES[number]

export interface ThemeCanvasPalette {
  backdrop: ThemeBackdrop
  bgTop: string
  bgBottom: string
  starRgb: string
  confetti: readonly string[]
  posterBgTop: string
  posterBgBottom: string
  posterTitle: string
  posterHeaderText: string
  posterAccent: string
  posterText: string
}

const PALETTES: Record<ThemeId, ThemeCanvasPalette> = {
  paper: {
    backdrop: 'solid',
    bgTop: '#f6f3ec',
    bgBottom: '#ebe6dc',
    starRgb: '120, 113, 108',
    confetti: ['#c83e37', '#b8893c', '#2c5d8f', '#2e7d67', '#292524'],
    posterBgTop: '#faf8f3',
    posterBgBottom: '#ede7dc',
    posterTitle: '#9a6d28',
    posterHeaderText: '#1c1917',
    posterAccent: '#9a6d28',
    posterText: '#292524',
  },
  slate: {
    backdrop: 'solid',
    bgTop: '#eef3f8',
    bgBottom: '#e1e9f2',
    starRgb: '100, 116, 139',
    confetti: ['#2563eb', '#0284c7', '#e11d48', '#d97706', '#0f172a'],
    posterBgTop: '#f5f8fc',
    posterBgBottom: '#e3ebf4',
    posterTitle: '#1d4ed8',
    posterHeaderText: '#0f172a',
    posterAccent: '#2563eb',
    posterText: '#1e293b',
  },
  crimson: {
    backdrop: 'solid',
    bgTop: '#8c121e',
    bgBottom: '#560810',
    starRgb: '245, 206, 132',
    confetti: ['#f6cf78', '#fff6e0', '#e11d48', '#eab957', '#fde68a'],
    posterBgTop: '#8c121e',
    posterBgBottom: '#52070f',
    posterTitle: '#f6cf78',
    posterHeaderText: '#fffaf0',
    posterAccent: '#f6cf78',
    posterText: '#fff8ec',
  },
  obsidian: {
    backdrop: 'solid',
    bgTop: '#16171b',
    bgBottom: '#0d0e11',
    starRgb: '188, 188, 198',
    confetti: ['#e2bc6b', '#f4f4f5', '#a1a1aa', '#f0d490', '#d97706'],
    posterBgTop: '#191a1f',
    posterBgBottom: '#0e0f12',
    posterTitle: '#e2bc6b',
    posterHeaderText: '#f4f4f5',
    posterAccent: '#e8cb86',
    posterText: '#ececef',
  },
  cyan: {
    backdrop: 'stars',
    bgTop: '#08192e',
    bgBottom: '#030a15',
    starRgb: '165, 224, 248',
    confetti: ['#38bdf8', '#f4c96b', '#2dd4bf', '#bae6fd', '#fde68a'],
    posterBgTop: '#0b213b',
    posterBgBottom: '#030a15',
    posterTitle: '#f4c96b',
    posterHeaderText: '#f0f9ff',
    posterAccent: '#38bdf8',
    posterText: '#e6f4fe',
  },
  festive: {
    backdrop: 'stars',
    bgTop: '#4a0b16',
    bgBottom: '#1b0408',
    starRgb: '252, 214, 148',
    confetti: ['#fcd37d', '#f43f5e', '#fff4d6', '#f59e0b', '#fde68a'],
    posterBgTop: '#520d19',
    posterBgBottom: '#1e0409',
    posterTitle: '#fcd37d',
    posterHeaderText: '#fffaf0',
    posterAccent: '#ffe2a4',
    posterText: '#fff6ea',
  },
  violet: {
    backdrop: 'stars',
    bgTop: '#151136',
    bgBottom: '#070618',
    starRgb: '216, 200, 255',
    confetti: ['#a78bfa', '#f5cba0', '#f472b6', '#c4b5fd', '#ffffff'],
    posterBgTop: '#1d1648',
    posterBgBottom: '#070618',
    posterTitle: '#f5cba0',
    posterHeaderText: '#f8f5ff',
    posterAccent: '#c4b5fd',
    posterText: '#f3eeff',
  },
  emerald: {
    backdrop: 'stars',
    bgTop: '#062920',
    bgBottom: '#02110d',
    starRgb: '176, 232, 206',
    confetti: ['#34d399', '#f0ca72', '#d1fae5', '#10b981', '#fde68a'],
    posterBgTop: '#083328',
    posterBgBottom: '#02120e',
    posterTitle: '#f0ca72',
    posterHeaderText: '#f0fdf7',
    posterAccent: '#6ee7b7',
    posterText: '#ecfdf5',
  },
  classic: {
    backdrop: 'classic-stars',
    bgTop: '#000a14',
    bgBottom: '#000a14',
    starRgb: '160, 218, 225',
    confetti: ['#ffd166', '#f4a261', '#ffe8a1', '#7fffff', '#4fd8d8', '#ffffff'],
    posterBgTop: '#04141c',
    posterBgBottom: '#02080c',
    posterTitle: '#00ffff',
    posterHeaderText: '#ffffff',
    posterAccent: '#7fffff',
    posterText: '#e8f4f8',
  },
  amber: {
    backdrop: 'classic-stars',
    bgTop: '#080502',
    bgBottom: '#080502',
    starRgb: '255, 212, 134',
    confetti: ['#ffbb1c', '#ffe494', '#ff5722', '#fff3cd', '#e84214', '#ffffff'],
    posterBgTop: '#140c04',
    posterBgBottom: '#070401',
    posterTitle: '#ffbb1c',
    posterHeaderText: '#fff6e0',
    posterAccent: '#ffd97d',
    posterText: '#fff2d6',
  },
  synthwave: {
    backdrop: 'classic-stars',
    bgTop: '#080312',
    bgBottom: '#080312',
    starRgb: '248, 174, 234',
    confetti: ['#ff2a8a', '#00e5ff', '#ffd166', '#c084fc', '#ff79c6', '#ffffff'],
    posterBgTop: '#140624',
    posterBgBottom: '#06020d',
    posterTitle: '#ff3d9a',
    posterHeaderText: '#fff0fb',
    posterAccent: '#67f2ff',
    posterText: '#fce8f8',
  },
  matrix: {
    backdrop: 'classic-stars',
    bgTop: '#010904',
    bgBottom: '#010904',
    starRgb: '132, 242, 170',
    confetti: ['#00f068', '#86efac', '#fde047', '#34d399', '#bbf7d0', '#ffffff'],
    posterBgTop: '#03160a',
    posterBgBottom: '#010803',
    posterTitle: '#00f068',
    posterHeaderText: '#e8ffef',
    posterAccent: '#86ffae',
    posterText: '#dcfce7',
  },
}

export const THEME_KEY = '___lottery_theme___'
export const CUSTOM_COLORS_KEY = '___lottery_custom_colors___'
const DEFAULT_THEME: ThemeId = 'classic'
const listeners = new Set<() => void>()
const themeById = new Map<string, ThemeMeta>(THEMES.map(t => [t.id, t]))
let currentCustomColors: CustomColors = {}

// 风格间切换时的色系相近映射表，保证跨风格切过去时颜色气质自然衔接
const STYLE_HUE_BRIDGE: Record<ThemeId, Record<ThemeGroup, ThemeId>> = {
  paper: { matte: 'paper', stage: 'cyan', cyber: 'classic' },
  slate: { matte: 'slate', stage: 'cyan', cyber: 'classic' },
  crimson: { matte: 'crimson', stage: 'festive', cyber: 'amber' },
  obsidian: { matte: 'obsidian', stage: 'violet', cyber: 'synthwave' },
  cyan: { matte: 'slate', stage: 'cyan', cyber: 'classic' },
  festive: { matte: 'crimson', stage: 'festive', cyber: 'amber' },
  violet: { matte: 'obsidian', stage: 'violet', cyber: 'synthwave' },
  emerald: { matte: 'paper', stage: 'emerald', cyber: 'matrix' },
  classic: { matte: 'slate', stage: 'cyan', cyber: 'classic' },
  amber: { matte: 'crimson', stage: 'festive', cyber: 'amber' },
  synthwave: { matte: 'obsidian', stage: 'violet', cyber: 'synthwave' },
  matrix: { matte: 'paper', stage: 'emerald', cyber: 'matrix' },
}

export function pickThemeForStyle(currentId: ThemeId, targetGroup: ThemeGroup): ThemeId {
  return STYLE_HUE_BRIDGE[currentId]?.[targetGroup] ?? THEMES.find(t => t.group === targetGroup)?.id ?? DEFAULT_THEME
}

function isThemeId(value: string | null | undefined): value is ThemeId {
  return typeof value === 'string' && themeById.has(value)
}

export function getThemeMeta(id?: ThemeId): ThemeMeta {
  const resolved = id && isThemeId(id) ? id : getActiveTheme()
  return themeById.get(resolved) ?? themeById.get(DEFAULT_THEME)!
}

let sceneTheme: ThemeId = DEFAULT_THEME
// undefined 表示读取存储，null 表示删除手选配色失败后仅在当前窗口跟随场景。
let unsavedTheme: ThemeId | null | undefined

// 有手动选择时始终尊重用户的主题，场景推荐色只作为未配置时的默认值。
export function syncSceneTheme(id: ThemeId) {
  sceneTheme = id
  const next = loadTheme()
  if (getActiveTheme() === next) return
  syncDocumentTheme(next)
  listeners.forEach(fn => fn())
}

function manualTheme(): ThemeId | null {
  if (unsavedTheme !== undefined) return unsavedTheme
  try {
    const saved = localStorage.getItem(THEME_KEY)
    return isThemeId(saved) ? saved : null
  } catch {
    return null
  }
}

export function loadTheme(): ThemeId {
  return manualTheme() ?? sceneTheme
}

// 手选了与场景相同的预设也属于固定配色，不能只比较当前主题 ID。
export function isFollowingSceneTheme(): boolean {
  return manualTheme() === null && countCustomColors(currentCustomColors) === 0
}

export function loadCustomColors(): CustomColors {
  try {
    const raw = localStorage.getItem(CUSTOM_COLORS_KEY)
    if (!raw) return {}
    return normalizeCustomColors(JSON.parse(raw))
  } catch {
    return {}
  }
}

// 供 useSyncExternalStore 使用的稳定引用快照
export function getCustomColors(): CustomColors {
  return currentCustomColors
}

export function getActiveTheme(): ThemeId {
  const attr = typeof document !== 'undefined' ? document.documentElement.dataset.theme : undefined
  return isThemeId(attr) ? attr : loadTheme()
}

export function getThemePalette(id?: ThemeId): ThemeCanvasPalette {
  const resolved = id && isThemeId(id) ? id : getActiveTheme()
  const base = PALETTES[resolved]
  if (countCustomColors(currentCustomColors) === 0) return base
  const meta = getThemeMeta(resolved)
  const derived = deriveCustomColorVars(currentCustomColors, meta.colorScheme, meta.swatch, meta.group)
  const { canvas } = derived
  return {
    ...base,
    bgTop: canvas.bgTop ?? base.bgTop,
    bgBottom: canvas.bgBottom ?? base.bgBottom,
    starRgb: canvas.starRgb ?? base.starRgb,
    confetti: canvas.confetti ? [...canvas.confetti, ...base.confetti.slice(0, 3)] : base.confetti,
    posterBgTop: canvas.posterBgTop ?? base.posterBgTop,
    posterBgBottom: canvas.posterBgBottom ?? base.posterBgBottom,
    posterTitle: canvas.posterTitle ?? base.posterTitle,
    posterHeaderText: canvas.posterHeaderText ?? base.posterHeaderText,
    posterAccent: canvas.posterAccent ?? base.posterAccent,
    posterText: canvas.posterText ?? base.posterText,
  }
}

export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function syncCustomColorCssVars(meta: ThemeMeta, colors: CustomColors): ThemeColorScheme {
  if (typeof document === 'undefined') return meta.colorScheme
  const style = document.documentElement.style
  for (const key of CUSTOM_COLOR_CSS_VAR_KEYS) {
    style.removeProperty(key)
  }
  if (countCustomColors(colors) === 0) {
    delete document.documentElement.dataset.customColors
    return meta.colorScheme
  }
  const derived = deriveCustomColorVars(colors, meta.colorScheme, meta.swatch, meta.group)
  document.documentElement.dataset.customColors = 'on'
  for (const [key, val] of Object.entries(derived.cssVars)) {
    if (val) style.setProperty(key, val)
  }
  return derived.colorScheme
}

function syncDocumentTheme(id: ThemeId, colors: CustomColors = currentCustomColors): void {
  const meta = getThemeMeta(id)
  document.documentElement.dataset.theme = id
  document.documentElement.dataset.themeStyle = meta.group
  const effectiveScheme = syncCustomColorCssVars(meta, colors)
  document.documentElement.dataset.colorScheme = effectiveScheme
  document.documentElement.style.colorScheme = effectiveScheme
}

// 选择预设或恢复跟随时一次性清掉自定义色槽，只通知一次订阅者。
function setThemePreference(id: ThemeId | null): boolean {
  let saved = true
  if (id === null || countCustomColors(currentCustomColors) > 0) {
    currentCustomColors = {}
    saved = removeStoredItem(CUSTOM_COLORS_KEY)
  }
  syncDocumentTheme(id ?? sceneTheme)
  if (id === null) {
    const removed = removeStoredItem(THEME_KEY)
    unsavedTheme = removed ? undefined : null
    saved = saved && removed
  } else {
    try {
      localStorage.setItem(THEME_KEY, id)
      unsavedTheme = undefined
    } catch {
      saved = false
      unsavedTheme = id
    }
  }
  listeners.forEach(fn => fn())
  return saved
}

export function applyTheme(id: ThemeId): void {
  setThemePreference(id)
}

export function followSceneTheme(): boolean {
  return setThemePreference(null)
}

// 增量更新自定义三色槽（舞台底色 / 强调色 / 中奖卡色），传入 null 表示该槽位恢复主题默认；不清空抽奖进度，不参与 configHash
export function applyCustomColors(patch: CustomColorsPatch): CustomColors {
  const next: CustomColors = { ...currentCustomColors }
  for (const slot of ['stageBg', 'accent', 'winnerBg'] as const) {
    if (!(slot in patch)) continue
    const val = patch[slot]
    const normalized = val === null ? null : normalizeHexColor(val)
    if (normalized) next[slot] = normalized
    else delete next[slot]
  }
  currentCustomColors = next
  try {
    if (countCustomColors(next) > 0) {
      localStorage.setItem(CUSTOM_COLORS_KEY, JSON.stringify(next))
    } else {
      localStorage.removeItem(CUSTOM_COLORS_KEY)
    }
  } catch { /* 静默 */ }
  syncDocumentTheme(getActiveTheme(), next)
  listeners.forEach(fn => fn())
  return next
}

export function resetCustomColors(): void {
  applyCustomColors({ stageBg: null, accent: null, winnerBg: null })
}

// 应用启动时恢复持久化的主题与自定义颜色
export function initTheme(): void {
  sceneTheme = DEFAULT_THEME
  unsavedTheme = undefined
  currentCustomColors = loadCustomColors()
  syncDocumentTheme(loadTheme(), currentCustomColors)
}

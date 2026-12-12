// 舞台自定义颜色派生引擎（纯逻辑，零外部依赖）：
// 开放三个独立色槽（舞台底色 stageBg / 强调色 accent / 中奖卡色 winnerBg），
// 自动按底色明暗切换整套浅色/深色语义变量，并按 WCAG 对比度算法派生文字、按钮、卡片、
// 边框、彩带与喜报色板，避免任何自由搭配导致大屏文字看不清。

import type { ThemeColorScheme, ThemeGroup } from './lottery-theme'

export interface ColorPreset {
  name: string
  hex: string
}

export type CustomColorSlot = 'stageBg' | 'accent' | 'winnerBg'

export interface CustomColors {
  stageBg?: string
  accent?: string
  winnerBg?: string
}

export type CustomColorsPatch = {
  [K in CustomColorSlot]?: string | null
}

// 槽位 1：舞台底色快捷预设（浅色 + 暗场 + 喜庆覆盖全场景）
export const STAGE_BG_PRESETS: readonly ColorPreset[] = [
  { name: '纯白净底', hex: '#f8fafc' },
  { name: '宣纸暖白', hex: '#f5f0e6' },
  { name: '雾蓝浅灰', hex: '#e8eef5' },
  { name: '曜石纯黑', hex: '#111216' },
  { name: '深海午夜', hex: '#0b192c' },
  { name: '盛典深红', hex: '#7f141e' },
]

// 槽位 2：主强调色（按钮 / 当前奖项高亮 / 进度条 / 喜报主色）快捷预设
export const ACCENT_COLOR_PRESETS: readonly ColorPreset[] = [
  { name: '品牌蓝', hex: '#2563eb' },
  { name: '科技青', hex: '#0891b2' },
  { name: '翡翠绿', hex: '#059669' },
  { name: '活力橙', hex: '#ea580c' },
  { name: '中国红', hex: '#dc2626' },
  { name: '典雅紫', hex: '#7c3aed' },
]

// 槽位 3：中奖卡主色快捷预设
export const WINNER_BG_PRESETS: readonly ColorPreset[] = [
  { name: '黑金尊享', hex: '#1c1917' },
  { name: '喜庆中国红', hex: '#991b1b' },
  { name: '皇家深蓝', hex: '#1e3a8a' },
  { name: '鎏金暖橙', hex: '#d97706' },
  { name: '翡翠深绿', hex: '#0f766e' },
  { name: '星云深紫', hex: '#5b21b6' },
]

export const CUSTOM_COLOR_CSS_VAR_KEYS = [
  '--stage-bg-mid',
  '--stage-bg-deep',
  '--stage-glow-top',
  '--stage-glow-core',
  '--stage-glow-bottom',
  '--header-color',
  '--text-bright',
  '--text-secondary',
  '--text-muted',
  '--hud-bg-rgb',
  '--card-rgb',
  '--backdrop-scrim',
  '--surface-glass',
  '--surface-strong',
  '--surface-elevated',
  '--surface-subtle',
  '--surface-hover',
  '--surface-input',
  '--surface-footer',
  '--surface-highlight',
  '--progress-track',
  '--toggle-track',
  '--border-subtle',
  '--border-mid',
  '--border-bright',
  '--shadow-panel',
  '--shadow-dock',
  '--shadow-card',
  '--shadow-winner',
  '--countdown-shadow',
  '--card-bg-1',
  '--card-bg-2',
  '--card-border',
  '--card-text',
  '--card-sub',
  '--card-avatar-bg',
  '--card-avatar-border',
  '--status-ok-text',
  '--status-ok-bg',
  '--status-ok-border',
  '--status-warn-text',
  '--status-warn-bg',
  '--status-warn-border',
  '--status-danger-text',
  '--status-danger-bg',
  '--status-danger-border',
  '--attestation-drawn-color',
  '--select-chevron',
  '--accent',
  '--accent-soft',
  '--accent-glow-rgb',
  '--accent-light-rgb',
  '--shine-color',
  '--cta-bg',
  '--cta-bg-hover',
  '--cta-text',
  '--cta-dot-color',
  '--cta-border',
  '--cta-shadow',
  '--cta-spin-bg',
  '--cta-spin-text',
  '--cta-spin-shadow',
  '--winner-bg-1',
  '--winner-bg-2',
  '--winner-border',
  '--winner-inner-border',
  '--winner-aura',
  '--winner-accent',
  '--winner-text',
  '--winner-sub',
] as const

export type CustomColorCssVarKey = typeof CUSTOM_COLOR_CSS_VAR_KEYS[number]

export interface CustomColorCanvasOverrides {
  bgTop?: string
  bgBottom?: string
  starRgb?: string
  confetti?: readonly string[]
  posterBgTop?: string
  posterBgBottom?: string
  posterTitle?: string
  posterHeaderText?: string
  posterAccent?: string
  posterText?: string
}

export interface DerivedCustomColorResult {
  colorScheme: ThemeColorScheme
  cssVars: Partial<Record<CustomColorCssVarKey, string>>
  canvas: CustomColorCanvasOverrides
}

const HEX_RX = /^#([0-9a-f]{6})$/i

const LIGHT_SELECT_CHEVRON = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'12\' height=\'12\' viewBox=\'0 0 12 12\' fill=\'none\'%3E%3Cpath d=\'M3 4.5L6 7.5L9 4.5\' stroke=\'%2352525b\' stroke-width=\'1.5\' stroke-linecap=\'round\' stroke-linejoin=\'round\'/%3E%3C/svg%3E")'
const DARK_SELECT_CHEVRON = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'12\' height=\'12\' viewBox=\'0 0 12 12\' fill=\'none\'%3E%3Cpath d=\'M3 4.5L6 7.5L9 4.5\' stroke=\'%23b6ced8\' stroke-width=\'1.5\' stroke-linecap=\'round\' stroke-linejoin=\'round\'/%3E%3C/svg%3E")'

export function normalizeHexColor(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const match = HEX_RX.exec(value.trim())
  if (!match) return null
  return `#${match[1].toLowerCase()}`
}

export function normalizeCustomColors(raw: unknown): CustomColors {
  if (!raw || typeof raw !== 'object') return {}
  const obj = raw as Partial<Record<CustomColorSlot, unknown>>
  const out: CustomColors = {}
  const stageBg = normalizeHexColor(obj.stageBg)
  const accent = normalizeHexColor(obj.accent)
  const winnerBg = normalizeHexColor(obj.winnerBg)
  if (stageBg) out.stageBg = stageBg
  if (accent) out.accent = accent
  if (winnerBg) out.winnerBg = winnerBg
  return out
}

export function countCustomColors(colors: CustomColors): number {
  let count = 0
  if (colors.stageBg) count++
  if (colors.accent) count++
  if (colors.winnerBg) count++
  return count
}

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

function toHexByte(v: number): string {
  return Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')
}

export function rgbToHex(r: number, g: number, b: number): string {
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`
}

export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h: number
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0)
  else if (max === gn) h = (bn - rn) / d + 2
  else h = (rn - gn) / d + 4
  return [h * 60, s, l]
}

export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hh = ((h % 360) + 360) % 360
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1))
  const m = l - c / 2
  let r: number
  let g: number
  let b: number
  if (hh < 60) [r, g, b] = [c, x, 0]
  else if (hh < 120) [r, g, b] = [x, c, 0]
  else if (hh < 180) [r, g, b] = [0, c, x]
  else if (hh < 240) [r, g, b] = [0, x, c]
  else if (hh < 300) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)]
}

function srgbToLinear(c: number): number {
  const s = c / 255
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
}

export function relativeLuminance(rgb: readonly [number, number, number]): number {
  return 0.2126 * srgbToLinear(rgb[0]) + 0.7152 * srgbToLinear(rgb[1]) + 0.0722 * srgbToLinear(rgb[2])
}

export function contrastRatio(a: readonly [number, number, number], b: readonly [number, number, number]): number {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  const hi = Math.max(la, lb)
  const lo = Math.min(la, lb)
  return (hi + 0.05) / (lo + 0.05)
}

// 为任意底色自动择优选择纯白或深墨文字（保高对比度）
export function pickContrastText(bgHex: string): '#ffffff' | '#111214' {
  const bg = hexToRgb(bgHex)
  const whiteRatio = contrastRatio(bg, [255, 255, 255])
  const darkRatio = contrastRatio(bg, [17, 18, 20])
  return whiteRatio >= darkRatio ? '#ffffff' : '#111214'
}

export function inferColorSchemeFromBg(bgHex: string): ThemeColorScheme {
  return pickContrastText(bgHex) === '#111214' ? 'light' : 'dark'
}

// 在给定参考底色上微调明度，确保文字/边框强调色达到目标 WCAG 对比度（默认 ≥ 4.6:1）
function ensureReadableAccent(
  hex: string,
  backdropRgb: readonly [number, number, number],
  preferLighter: boolean,
  minRatio = 4.6,
): string {
  const rgb = hexToRgb(hex)
  if (contrastRatio(rgb, backdropRgb) >= minRatio) return hex
  const [h, s, initialL] = rgbToHsl(rgb[0], rgb[1], rgb[2])
  let l = initialL
  for (let i = 0; i < 40; i++) {
    l = clamp(l + (preferLighter ? 0.025 : -0.025), 0.14, 0.90)
    const candidate = hslToRgb(h, Math.min(s, 0.88), l)
    if (contrastRatio(candidate, backdropRgb) >= minRatio) {
      return rgbToHex(candidate[0], candidate[1], candidate[2])
    }
  }
  const fallback = hslToRgb(h, Math.min(s, 0.85), preferLighter ? 0.82 : 0.28)
  return rgbToHex(fallback[0], fallback[1], fallback[2])
}

export function deriveCustomColorVars(
  colors: CustomColors,
  baseScheme: ThemeColorScheme,
  baseSwatchHex: string,
  group: ThemeGroup,
): DerivedCustomColorResult {
  const stageBg = normalizeHexColor(colors.stageBg)
  const accent = normalizeHexColor(colors.accent)
  const winnerBg = normalizeHexColor(colors.winnerBg)

  const effectiveScheme: ThemeColorScheme = stageBg ? inferColorSchemeFromBg(stageBg) : baseScheme
  const isLight = effectiveScheme === 'light'
  const refPanelBg: [number, number, number] = isLight ? [252, 251, 249] : [18, 22, 30]
  const cssVars: Partial<Record<CustomColorCssVarKey, string>> = {}
  const canvas: CustomColorCanvasOverrides = {}

  // 1. 舞台底色槽位：自动推导底色渐变、光晕、表面色、文字阶梯、普通卡片与状态色
  if (stageBg) {
    const bgRgb = hexToRgb(stageBg)
    const [bh, bs, bl] = rgbToHsl(bgRgb[0], bgRgb[1], bgRgb[2])
    const deepRgb = hslToRgb(bh, bs, clamp(bl - (isLight ? 0.05 : 0.045), 0.02, 0.92))
    const deepHex = group === 'cyber' ? stageBg : rgbToHex(deepRgb[0], deepRgb[1], deepRgb[2])

    cssVars['--stage-bg-mid'] = stageBg
    cssVars['--stage-bg-deep'] = deepHex
    canvas.bgTop = stageBg
    canvas.bgBottom = deepHex
    canvas.posterBgTop = stageBg
    canvas.posterBgBottom = deepHex

    if (group === 'stage') {
      const glowSource = accent ?? baseSwatchHex
      const glowRgb = hexToRgb(glowSource)
      cssVars['--stage-glow-top'] = `rgba(${glowRgb[0]}, ${glowRgb[1]}, ${glowRgb[2]}, ${isLight ? '0.07' : '0.10'})`
      cssVars['--stage-glow-core'] = `rgba(${glowRgb[0]}, ${glowRgb[1]}, ${glowRgb[2]}, ${isLight ? '0.09' : '0.12'})`
      cssVars['--stage-glow-bottom'] = `rgba(${glowRgb[0]}, ${glowRgb[1]}, ${glowRgb[2]}, ${isLight ? '0.04' : '0.06'})`
    }

    if (isLight) {
      canvas.starRgb = '100, 110, 124'
      canvas.posterHeaderText = '#18181b'
      canvas.posterText = '#27272a'
      Object.assign(cssVars, {
        '--header-color': '#18181b',
        '--text-bright': '#18181b',
        '--text-secondary': '#52525b',
        '--text-muted': '#71717a',
        '--hud-bg-rgb': '255, 255, 255',
        '--card-rgb': '255, 255, 255',
        '--backdrop-scrim': 'rgba(24, 24, 27, 0.36)',
        '--surface-glass': 'rgba(255, 255, 255, 0.86)',
        '--surface-strong': 'rgba(255, 255, 255, 0.96)',
        '--surface-elevated': '#ffffff',
        '--surface-subtle': 'rgba(24, 24, 27, 0.04)',
        '--surface-hover': 'rgba(24, 24, 27, 0.075)',
        '--surface-input': 'rgba(24, 24, 27, 0.05)',
        '--surface-footer': 'rgba(24, 24, 27, 0.035)',
        '--surface-highlight': 'rgba(255, 255, 255, 0.92)',
        '--progress-track': 'rgba(24, 24, 27, 0.10)',
        '--toggle-track': 'rgba(24, 24, 27, 0.16)',
        '--border-subtle': 'rgba(24, 24, 27, 0.11)',
        '--border-mid': 'rgba(24, 24, 27, 0.18)',
        '--border-bright': 'rgba(24, 24, 27, 0.44)',
        '--shadow-panel': '0 20px 52px rgba(24, 24, 27, 0.15)',
        '--shadow-dock': '0 12px 32px rgba(24, 24, 27, 0.10)',
        '--shadow-card': '0 6px 14px rgba(24, 24, 27, 0.09)',
        '--countdown-shadow': '0 10px 28px rgba(24, 24, 27, 0.18)',
        '--card-bg-1': '#ffffff',
        '--card-bg-2': '#fafafa',
        '--card-border': 'rgba(24, 24, 27, 0.12)',
        '--card-text': '#18181b',
        '--card-sub': '#52525b',
        '--card-avatar-bg': '#f4f4f5',
        '--card-avatar-border': 'rgba(24, 24, 27, 0.11)',
        '--status-ok-text': '#166534',
        '--status-ok-bg': 'rgba(22, 163, 74, 0.11)',
        '--status-ok-border': 'rgba(22, 163, 74, 0.36)',
        '--status-warn-text': '#92400e',
        '--status-warn-bg': 'rgba(217, 119, 6, 0.11)',
        '--status-warn-border': 'rgba(217, 119, 6, 0.38)',
        '--status-danger-text': '#b91c1c',
        '--status-danger-bg': 'rgba(220, 38, 38, 0.10)',
        '--status-danger-border': 'rgba(220, 38, 38, 0.38)',
        '--attestation-drawn-color': '#b91c1c',
        '--select-chevron': LIGHT_SELECT_CHEVRON,
      })
    } else {
      const panelRgb = hslToRgb(bh, clamp(bs * 0.72, 0, 0.65), clamp(bl * 0.58, 0.05, 0.13))
      const elevRgb = hslToRgb(bh, clamp(bs * 0.68, 0, 0.62), clamp(bl * 0.76, 0.09, 0.18))
      const card1Rgb = hslToRgb(bh, clamp(bs * 0.72, 0, 0.65), clamp(bl + 0.055, 0.10, 0.23))
      const card2Rgb = hslToRgb(bh, clamp(bs * 0.72, 0, 0.65), clamp(bl + 0.01, 0.06, 0.16))
      const starTint = hslToRgb(bh, clamp(bs * 0.45, 0, 0.5), 0.78)
      canvas.starRgb = `${starTint[0]}, ${starTint[1]}, ${starTint[2]}`
      canvas.posterHeaderText = '#f8fafc'
      canvas.posterText = '#e2e8f0'
      Object.assign(cssVars, {
        '--header-color': '#f8fafc',
        '--text-bright': '#f8fafc',
        '--text-secondary': 'rgba(236, 240, 248, 0.78)',
        '--text-muted': 'rgba(203, 213, 225, 0.58)',
        '--hud-bg-rgb': `${panelRgb[0]}, ${panelRgb[1]}, ${panelRgb[2]}`,
        '--card-rgb': `${card1Rgb[0]}, ${card1Rgb[1]}, ${card1Rgb[2]}`,
        '--backdrop-scrim': 'rgba(3, 6, 11, 0.72)',
        '--surface-glass': `rgba(${panelRgb[0]}, ${panelRgb[1]}, ${panelRgb[2]}, 0.80)`,
        '--surface-strong': `rgba(${panelRgb[0]}, ${panelRgb[1]}, ${panelRgb[2]}, 0.95)`,
        '--surface-elevated': `rgba(${elevRgb[0]}, ${elevRgb[1]}, ${elevRgb[2]}, 0.92)`,
        '--surface-subtle': 'rgba(255, 255, 255, 0.04)',
        '--surface-hover': 'rgba(255, 255, 255, 0.08)',
        '--surface-input': 'rgba(0, 0, 0, 0.28)',
        '--surface-footer': 'rgba(0, 0, 0, 0.24)',
        '--surface-highlight': 'rgba(255, 255, 255, 0.10)',
        '--progress-track': 'rgba(255, 255, 255, 0.12)',
        '--toggle-track': 'rgba(255, 255, 255, 0.16)',
        '--border-subtle': 'rgba(255, 255, 255, 0.14)',
        '--border-mid': 'rgba(255, 255, 255, 0.24)',
        '--border-bright': 'rgba(255, 255, 255, 0.52)',
        '--shadow-panel': '0 24px 64px rgba(0, 0, 0, 0.62)',
        '--shadow-dock': '0 16px 40px rgba(0, 0, 0, 0.44)',
        '--shadow-card': '0 6px 14px rgba(0, 0, 0, 0.30)',
        '--countdown-shadow': '0 12px 36px rgba(0, 0, 0, 0.52)',
        '--card-bg-1': `rgba(${card1Rgb[0]}, ${card1Rgb[1]}, ${card1Rgb[2]}, 0.88)`,
        '--card-bg-2': `rgba(${card2Rgb[0]}, ${card2Rgb[1]}, ${card2Rgb[2]}, 0.94)`,
        '--card-border': 'rgba(255, 255, 255, 0.16)',
        '--card-text': '#f8fafc',
        '--card-sub': 'rgba(226, 232, 240, 0.78)',
        '--card-avatar-bg': 'rgba(255, 255, 255, 0.09)',
        '--card-avatar-border': 'rgba(255, 255, 255, 0.18)',
        '--status-ok-text': '#8ee8b5',
        '--status-ok-bg': 'rgba(46, 184, 108, 0.16)',
        '--status-ok-border': 'rgba(80, 200, 120, 0.50)',
        '--status-warn-text': '#ffd08a',
        '--status-warn-bg': 'rgba(217, 155, 40, 0.16)',
        '--status-warn-border': 'rgba(244, 201, 107, 0.40)',
        '--status-danger-text': '#ffb8b8',
        '--status-danger-bg': 'rgba(185, 42, 42, 0.20)',
        '--status-danger-border': 'rgba(255, 110, 110, 0.55)',
        '--attestation-drawn-color': '#ff5a5a',
        '--select-chevron': DARK_SELECT_CHEVRON,
      })
    }
  }

  // 2. 强调色槽位：显式指定，或舞台底色反转了明暗模式时基于主题原强调色重算以保对比度
  const accentSource = accent ?? (stageBg && effectiveScheme !== baseScheme ? baseSwatchHex : null)
  if (accentSource) {
    const baseRgb = hexToRgb(accentSource)
    const [h, s, l] = rgbToHsl(baseRgb[0], baseRgb[1], baseRgb[2])
    const readableAccent = ensureReadableAccent(accentSource, refPanelBg, !isLight, 4.6)
    const accentRgb = hexToRgb(readableAccent)
    const softRgb = hslToRgb(
      h,
      clamp(s * 0.88, 0.18, 0.85),
      isLight ? clamp(l - 0.12, 0.22, 0.44) : clamp(l + 0.18, 0.72, 0.88),
    )
    const softHex = rgbToHex(softRgb[0], softRgb[1], softRgb[2])

    cssVars['--accent'] = readableAccent
    cssVars['--accent-soft'] = softHex
    cssVars['--accent-glow-rgb'] = `${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}`
    cssVars['--accent-light-rgb'] = `${softRgb[0]}, ${softRgb[1]}, ${softRgb[2]}`
    cssVars['--shine-color'] = readableAccent
    cssVars['--winner-accent'] = group === 'cyber' ? softHex : readableAccent

    if (group === 'cyber') {
      // 浅底上的半透明色会混入白色，给文字预留额外对比度。
      const text = isLight ? '#ffffff' : softHex
      const fill = (lightness: number, opacity: number) => {
        const hex = rgbToHex(...hslToRgb(h, clamp(s, 0.35, 0.9), lightness))
        const safe = ensureReadableAccent(hex, hexToRgb(text), false, isLight ? 6.5 : 4.6)
        return `rgba(${hexToRgb(safe).join(', ')}, ${opacity})`
      }
      cssVars['--cta-bg'] = isLight ? fill(0.30, 0.90) : fill(0.26, 0.56)
      cssVars['--cta-bg-hover'] = isLight ? fill(0.24, 0.96) : fill(0.34, 0.76)
      cssVars['--cta-text'] = text
      cssVars['--cta-dot-color'] = isLight ? '#ffffff' : readableAccent
      cssVars['--cta-spin-bg'] = cssVars['--cta-bg-hover']
      cssVars['--cta-spin-text'] = text
      cssVars['--cta-spin-shadow'] = `0 0 26px rgba(${accentRgb.join(', ')}, 0.6)`
      cssVars['--cta-border'] = `rgba(${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}, 0.86)`
      cssVars['--cta-shadow'] = `0 0 18px rgba(${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}, 0.38), inset 0 0 14px rgba(${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}, 0.15)`
    } else {
      const btnL = clamp(l, 0.28, 0.62)
      const colorAt = (level: number) => rgbToHex(...hslToRgb(h, clamp(s, 0.15, 0.92), level))
      const ctaText = pickContrastText(colorAt(btnL))
      // 逐个校验渐变色标。白字时悬停加深，深色字时提亮，避免中间色吃掉文字。
      const darkText = ctaText === '#111214'
      const fill = (level: number) => ensureReadableAccent(colorAt(level), hexToRgb(ctaText), darkText)
      const btnHex = fill(btnL)
      const btnEndHex = fill(btnL - 0.08)
      const btnHoverHex = fill(btnL + (darkText ? 0.06 : -0.06))

      cssVars['--cta-bg'] = group === 'matte'
        ? btnHex
        : `linear-gradient(135deg, ${btnHex} 0%, ${btnEndHex} 100%)`
      cssVars['--cta-bg-hover'] = group === 'matte'
        ? btnHoverHex
        : `linear-gradient(135deg, ${btnHoverHex} 0%, ${btnHex} 100%)`
      cssVars['--cta-text'] = ctaText
      cssVars['--cta-dot-color'] = ctaText
      cssVars['--cta-border'] = isLight ? btnHex : `rgba(${softRgb[0]}, ${softRgb[1]}, ${softRgb[2]}, 0.50)`
    }

    // 未单独定制中奖卡底色时，让中奖卡边框与强调色和谐呼应
    if (!winnerBg && accent) {
      const lightWinnerBorderRgb = hslToRgb(h, clamp(s, 0.25, 0.88), clamp(l, 0.44, 0.62))
      const lightWinnerBorderHex = rgbToHex(lightWinnerBorderRgb[0], lightWinnerBorderRgb[1], lightWinnerBorderRgb[2])
      cssVars['--winner-border'] = group === 'cyber'
        ? `rgba(${softRgb[0]}, ${softRgb[1]}, ${softRgb[2]}, 0.86)`
        : (isLight ? lightWinnerBorderHex : `rgba(${softRgb[0]}, ${softRgb[1]}, ${softRgb[2]}, 0.85)`)
      cssVars['--winner-inner-border'] = group === 'cyber'
        ? `rgba(${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}, 0.34)`
        : (isLight
            ? `rgba(${lightWinnerBorderRgb[0]}, ${lightWinnerBorderRgb[1]}, ${lightWinnerBorderRgb[2]}, 0.36)`
            : `rgba(${softRgb[0]}, ${softRgb[1]}, ${softRgb[2]}, 0.32)`)
    }

    canvas.posterTitle = readableAccent
    canvas.posterAccent = readableAccent
    if (accent) {
      canvas.confetti = [accent, readableAccent, softHex]
    }
  }

  // 3. 中奖卡色槽位：独立控制中奖聚焦卡片底色、文字、内外边框与光晕
  if (winnerBg) {
    const wRgb = hexToRgb(winnerBg)
    const [wh, ws, wl] = rgbToHsl(wRgb[0], wRgb[1], wRgb[2])
    const wDeepRgb = hslToRgb(wh, ws, clamp(wl - 0.08, 0.04, 0.88))
    const wDeepHex = group === 'cyber' ? winnerBg : rgbToHex(wDeepRgb[0], wDeepRgb[1], wDeepRgb[2])
    const winnerText = pickContrastText(winnerBg)
    const isLightWinnerCard = winnerText === '#111214'

    let borderHex: string
    let innerBorder: string
    if (isLightWinnerCard) {
      const bRgb = hslToRgb(wh, clamp(ws * 0.8, 0.15, 0.85), 0.30)
      borderHex = rgbToHex(bRgb[0], bRgb[1], bRgb[2])
      innerBorder = `rgba(${bRgb[0]}, ${bRgb[1]}, ${bRgb[2]}, 0.30)`
    } else if (ws < 0.14) {
      // 无彩深色中奖卡（如曜石黑）：若用户同时设了强调色则呼应强调色，否则配经典香槟金边
      if (accent) {
        const aRgb = hexToRgb(accent)
        const [ah, as, al] = rgbToHsl(aRgb[0], aRgb[1], aRgb[2])
        const bRgb = hslToRgb(ah, clamp(as, 0.3, 0.88), clamp(al, 0.56, 0.74))
        borderHex = rgbToHex(bRgb[0], bRgb[1], bRgb[2])
        innerBorder = `rgba(${bRgb[0]}, ${bRgb[1]}, ${bRgb[2]}, 0.36)`
      } else {
        borderHex = '#d4af63'
        innerBorder = 'rgba(212, 175, 99, 0.38)'
      }
    } else {
      const bRgb = hslToRgb(wh, clamp(ws * 0.75, 0.25, 0.88), 0.78)
      borderHex = `rgba(${bRgb[0]}, ${bRgb[1]}, ${bRgb[2]}, 0.88)`
      innerBorder = `rgba(${bRgb[0]}, ${bRgb[1]}, ${bRgb[2]}, 0.34)`
    }

    cssVars['--winner-bg-1'] = winnerBg
    cssVars['--winner-bg-2'] = wDeepHex
    cssVars['--winner-text'] = winnerText
    cssVars['--winner-sub'] = isLightWinnerCard ? 'rgba(17, 18, 20, 0.74)' : 'rgba(255, 255, 255, 0.84)'
    cssVars['--winner-border'] = borderHex
    cssVars['--winner-inner-border'] = innerBorder
    cssVars['--winner-aura'] = group === 'matte'
      ? 'transparent'
      : `rgba(${wRgb[0]}, ${wRgb[1]}, ${wRgb[2]}, 0.26)`
    cssVars['--shadow-winner'] = group === 'cyber'
      ? `0 0 18px rgba(${wRgb[0]}, ${wRgb[1]}, ${wRgb[2]}, 0.82)`
      : (isLight
          ? '0 8px 16px rgba(24, 24, 27, 0.22)'
          : `0 10px 22px rgba(0, 0, 0, 0.46), 0 0 12px rgba(${wRgb[0]}, ${wRgb[1]}, ${wRgb[2]}, 0.22)`)

    // 未自定义强调色时，揭晓横幅的奖项主色同步呼应所选中奖卡
    if (!accent) {
      const bannerAccent = ws < 0.14
        ? (isLight ? '#8c6220' : '#d4af63')
        : ensureReadableAccent(winnerBg, refPanelBg, !isLight, 4.6)
      cssVars['--winner-accent'] = bannerAccent
      canvas.posterTitle = bannerAccent
    }
  }

  return { colorScheme: effectiveScheme, cssVars, canvas }
}

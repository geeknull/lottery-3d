import { describe, it, expect } from 'vitest'
import {
  ACCENT_COLOR_PRESETS,
  STAGE_BG_PRESETS,
  WINNER_BG_PRESETS,
  contrastRatio,
  countCustomColors,
  deriveCustomColorVars,
  hexToRgb,
  inferColorSchemeFromBg,
  normalizeCustomColors,
  normalizeHexColor,
  pickContrastText,
} from './custom-colors'

describe('custom-colors', () => {
  it('规范化六位十六进制颜色与三色槽对象，非法输入安全忽略', () => {
    expect(normalizeHexColor(' #2563EB ')).toBe('#2563eb')
    expect(normalizeHexColor('#fff')).toBeNull()
    expect(normalizeHexColor('red')).toBeNull()
    expect(normalizeCustomColors({ stageBg: '#F8FAFC', accent: 'bad', winnerBg: '#991B1B' })).toEqual({
      stageBg: '#f8fafc',
      winnerBg: '#991b1b',
    })
    expect(countCustomColors({ stageBg: '#f8fafc', winnerBg: '#991b1b' })).toBe(2)
  })

  it('舞台底色自动判定明暗模式，并在反转明暗时重算安全对比度强调色', () => {
    expect(inferColorSchemeFromBg('#f8fafc')).toBe('light')
    expect(inferColorSchemeFromBg('#f5f0e6')).toBe('light')
    expect(inferColorSchemeFromBg('#111216')).toBe('dark')
    expect(inferColorSchemeFromBg('#7f141e')).toBe('dark')

    // 暗场主题（cyan）配纯白底色时，自动切为 light 模式并保证强调色在白底上 ≥ 4.5:1
    const lightOnDark = deriveCustomColorVars({ stageBg: '#f8fafc' }, 'dark', '#2dbbc4', 'stage')
    expect(lightOnDark.colorScheme).toBe('light')
    expect(lightOnDark.cssVars['--card-bg-1']).toBe('#ffffff')
    expect(lightOnDark.cssVars['--text-bright']).toBe('#18181b')
    expect(contrastRatio(hexToRgb(lightOnDark.cssVars['--accent']!), [252, 251, 249])).toBeGreaterThanOrEqual(4.5)

    // 浅色主题（paper）配深海午夜底色时，自动切为 dark 模式并保证强调色在暗底上 ≥ 4.5:1
    const darkOnLight = deriveCustomColorVars({ stageBg: '#0b192c' }, 'light', '#1c1917', 'matte')
    expect(darkOnLight.colorScheme).toBe('dark')
    expect(darkOnLight.cssVars['--text-bright']).toBe('#f8fafc')
    expect(contrastRatio(hexToRgb(darkOnLight.cssVars['--accent']!), [18, 22, 30])).toBeGreaterThanOrEqual(4.5)
  })

  it('所有预设强调色与极端亮/暗色在浅色与深色基底下均满足 WCAG AA 对比度', () => {
    const samples = [...ACCENT_COLOR_PRESETS.map(p => p.hex), '#ffe600', '#0f172a', '#00ffff', '#f472b6']
    for (const hex of samples) {
      const lightRes = deriveCustomColorVars({ accent: hex }, 'light', '#1c1917', 'matte')
      const darkRes = deriveCustomColorVars({ accent: hex }, 'dark', '#2dbbc4', 'stage')
      expect(contrastRatio(hexToRgb(lightRes.cssVars['--accent']!), [252, 251, 249])).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(hexToRgb(darkRes.cssVars['--accent']!), [18, 22, 30])).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('所有中奖卡预设色与浅黄/黑金均自动保证中奖卡姓名文字高对比度', () => {
    const samples = [...WINNER_BG_PRESETS.map(p => p.hex), '#facc15', '#ffffff', '#09090b']
    for (const hex of samples) {
      const res = deriveCustomColorVars({ winnerBg: hex }, 'dark', '#2dbbc4', 'matte')
      const textHex = res.cssVars['--winner-text']!
      expect(textHex).toBe(pickContrastText(hex))
      expect(contrastRatio(hexToRgb(hex), hexToRgb(textHex))).toBeGreaterThanOrEqual(4.5)
      expect(res.cssVars['--winner-aura']).toBe('transparent')
    }
    expect(STAGE_BG_PRESETS).toHaveLength(6)
    expect(ACCENT_COLOR_PRESETS).toHaveLength(6)
    expect(WINNER_BG_PRESETS).toHaveLength(6)
  })

  it('霓虹赛博下自定义强调色保留空心按钮基因，中奖卡自定义色保留霓虹发光阴影', () => {
    const res = deriveCustomColorVars({ accent: '#ea580c', winnerBg: '#7c3aed' }, 'dark', '#00d8d8', 'cyber')
    expect(res.cssVars['--cta-bg']).toContain('rgba(')
    expect(res.cssVars['--cta-shadow']).toContain('0 0 18px')
    expect(res.cssVars['--shadow-winner']).toContain('0 0 18px')
    expect(res.cssVars['--winner-bg-1']).toBe('#7c3aed')
  })
})

it('自定义强调色下开始、悬停和停止的每个底色均与文字保持对比', () => {
  const colors = [...ACCENT_COLOR_PRESETS.map(p => p.hex), '#ffffff', '#000000', '#ffff00', '#00ff00', '#7d7d7d', '#00ffff']
  for (const accent of colors) {
    for (const base of ['light', 'dark'] as const) {
      for (const group of ['stage', 'matte', 'cyber'] as const) {
        const { cssVars: vars } = deriveCustomColorVars({ accent }, base, '#2563eb', group)
        for (const key of ['--cta-bg', '--cta-bg-hover', '--cta-spin-bg'] as const) {
          const fill = vars[key]
          if (!fill) continue
          const text = hexToRgb(vars[key === '--cta-spin-bg' ? '--cta-spin-text' : '--cta-text']!)
          const stops = (fill.match(/#[0-9a-f]{6}/gi) ?? []).map(hexToRgb)
          if (fill.startsWith('rgba(')) {
            const [r, g, b, opacity] = fill.slice(5, -1).split(',').map(Number)
            const mix = (channel: number) => Math.round(channel * opacity + (base === 'light' ? 255 : 22) * (1 - opacity))
            stops.push([mix(r), mix(g), mix(b)])
          }
          expect(stops.length).toBeGreaterThan(0)
          for (const stop of stops) {
            expect(contrastRatio(text, stop), [accent, base, group, key, fill].join(' ')).toBeGreaterThanOrEqual(4.5)
          }
        }
      }
    }
  }
})

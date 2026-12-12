import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  THEMES,
  THEME_GROUPS,
  applyCustomColors,
  applyTheme,
  getCustomColors,
  getThemeMeta,
  loadTheme,
  pickThemeForStyle,
  resetCustomColors,
  subscribeTheme,
  type ThemeGroup,
  type ThemeId,
} from '../core/lottery-theme'
import {
  ACCENT_COLOR_PRESETS,
  STAGE_BG_PRESETS,
  WINNER_BG_PRESETS,
  countCustomColors,
  type ColorPreset,
  type CustomColorSlot,
} from '../core/custom-colors'
import {
  IDLE_LAYOUTS,
  getStageAppearance,
  subscribeStageAppearance,
  updateStageAppearance,
  resolveEffectiveActionDock,
  type ActionDock,
  type BackdropStarsMode,
  type IdleLayout,
  type PrizeDock,
  type TitleAlign,
} from '../core/stage-appearance'
import { showStageLayout } from '../core/lottery-controller'
import { startShowcase, stopShowcase, isShowcaseActive } from '../core/lottery-showcase'
import STATUS from '../core/lottery-status'
import { bus } from '../core/event-bus'
import { toast } from './feedback'
import ScenePicker from './ScenePicker'
import './lottery-appearance-drawer.scss'

interface Props {
  cardScene?: boolean
  onClose: () => void
}

interface ColorSlotConfig {
  slot: CustomColorSlot
  label: string
  presets: readonly ColorPreset[]
  fallbackHex: string
}

export default function LotteryAppearanceDrawer({ cardScene = true, onClose }: Props) {
  const theme = useSyncExternalStore(subscribeTheme, loadTheme)
  const customColors = useSyncExternalStore(subscribeTheme, getCustomColors)
  const appearance = useSyncExternalStore(subscribeStageAppearance, getStageAppearance)
  const phase = useSyncExternalStore(STATUS.subscribe, STATUS.getPhase)
  const [showcaseOn, setShowcaseOn] = useState(isShowcaseActive())
  const [customColorsOpen, setCustomColorsOpen] = useState(false)
  const activeMeta = getThemeMeta(theme)
  const activeGroup = activeMeta.group
  const activeThemes = THEMES.filter(item => item.group === activeGroup)
  const customCount = countCustomColors(customColors)
  const effectiveActionDock = resolveEffectiveActionDock(appearance)
  const canSwitchLayout = phase === 'idle' || phase === 'presenting'
  const lastThemeByStyleRef = useRef<Partial<Record<ThemeGroup, ThemeId>>>({})

  const colorSlots: readonly ColorSlotConfig[] = [
    { slot: 'stageBg', label: '舞台底色', presets: STAGE_BG_PRESETS, fallbackHex: activeMeta.swatchBg },
    { slot: 'accent', label: '强调色', presets: ACCENT_COLOR_PRESETS, fallbackHex: activeMeta.swatch },
    { slot: 'winnerBg', label: '中奖卡色', presets: WINNER_BG_PRESETS, fallbackHex: '#1c1917' },
  ]

  useEffect(() => {
    lastThemeByStyleRef.current[activeGroup] = theme
  }, [activeGroup, theme])

  useEffect(() => {
    const syncShowcase = () => setShowcaseOn(isShowcaseActive())
    bus.on('showcase-change', syncShowcase)
    return () => bus.off('showcase-change', syncShowcase)
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (document.querySelector('.confirm-mask')) return
      onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  function handleSelectStyle(targetGroup: ThemeGroup) {
    if (targetGroup === activeGroup) return
    const remembered = lastThemeByStyleRef.current[targetGroup]
    const next = remembered ?? pickThemeForStyle(theme, targetGroup)
    applyTheme(next)
  }

  function handleSelectTheme(next: ThemeId) {
    applyTheme(next)
  }

  function handleSelectLayout(next: IdleLayout) {
    updateStageAppearance({ idleLayout: next, autoShowcase: false })
    if (STATUS.isWait() || isShowcaseActive()) {
      void showStageLayout(next)
    }
  }

  async function handleToggleShowcase() {
    if (isShowcaseActive() || appearance.autoShowcase) {
      updateStageAppearance({ autoShowcase: false })
      if (isShowcaseActive()) {
        stopShowcase()
        await showStageLayout(getStageAppearance().idleLayout)
      }
      return
    }
    updateStageAppearance({ autoShowcase: true })
    if (!STATUS.isWait()) {
      toast('已开启自动轮播，当前动画结束后生效')
      return
    }
    void startShowcase()
  }

  return (
    <aside className="appearance-drawer" role="region" aria-label="舞台外观">
      <header className="drawer-header">
        <div>
          <h2>舞台外观</h2>
          <p>实时预览 · 点击即生效 · 不清空进度</p>
        </div>
        <button type="button" className="drawer-close" aria-label="关闭外观面板" onClick={onClose}>✖</button>
      </header>

      <div className="drawer-body">
        <ScenePicker locked={!canSwitchLayout && !showcaseOn} />
        <section className="drawer-group">
          <h3>舞台风格与配色</h3>
          <div className="drawer-style-tabs" role="group" aria-label="舞台风格">
            {THEME_GROUPS.map(group => (
              <button
                key={group.id}
                type="button"
                className={'drawer-style-btn style-' + group.id + (activeGroup === group.id ? ' selected' : '')}
                aria-pressed={activeGroup === group.id}
                onClick={() => handleSelectStyle(group.id)}
              >
                {group.label}
              </button>
            ))}
          </div>
          <div className="drawer-theme-grid" role="group" aria-label="配色方案">
            {activeThemes.map(item => (
              <button
                key={item.id}
                type="button"
                className={'drawer-theme-btn theme-' + item.id + (theme === item.id ? ' selected' : '')}
                aria-pressed={theme === item.id}
                onClick={() => handleSelectTheme(item.id)}
              >
                <span
                  className="drawer-swatch"
                  style={{
                    background: `linear-gradient(135deg, ${item.swatchBg} 52%, ${item.swatch} 52%)`,
                  }}
                  aria-hidden="true"
                />
                <span>{item.name}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            className={'drawer-custom-toggle' + (customColorsOpen ? ' open' : '') + (customCount > 0 ? ' has-custom' : '')}
            aria-expanded={customColorsOpen}
            onClick={() => setCustomColorsOpen(open => !open)}
          >
            <span className="drawer-custom-toggle-left">
              <span className="drawer-chevron" aria-hidden="true">{customColorsOpen ? '▾' : '▸'}</span>
              <span>自定义颜色</span>
            </span>
            <span className="drawer-custom-toggle-right">
              {customCount > 0 ? (
                <>
                  <span className="drawer-custom-dots" aria-hidden="true">
                    {customColors.stageBg && <span style={{ background: customColors.stageBg }} />}
                    {customColors.accent && <span style={{ background: customColors.accent }} />}
                    {customColors.winnerBg && <span style={{ background: customColors.winnerBg }} />}
                  </span>
                  <span>已自定 {customCount} 项</span>
                </>
              ) : (
                <span>跟随主题</span>
              )}
            </span>
          </button>

          {customColorsOpen && (
            <div className="drawer-custom-panel">
              {colorSlots.map(row => {
                const value = customColors[row.slot] ?? null
                const isCustomPicked = Boolean(value && !row.presets.some(p => p.hex === value))
                return (
                  <div key={row.slot} className="drawer-color-slot">
                    <div className="drawer-brand-head">
                      <span className="drawer-subgroup-label">{row.label}</span>
                      <span className="drawer-brand-meta">
                        {value ? value.toUpperCase() : '跟随主题'}
                      </span>
                    </div>
                    <div className="drawer-brand-row" role="group" aria-label={row.label}>
                      <button
                        type="button"
                        className={'drawer-brand-default' + (!value ? ' selected' : '')}
                        aria-pressed={!value}
                        title={`恢复${row.label}为当前主题默认`}
                        onClick={() => applyCustomColors({ [row.slot]: null })}
                      >
                        默认
                      </button>
                      {row.presets.map(preset => (
                        <button
                          key={preset.hex}
                          type="button"
                          className={'drawer-brand-dot' + (value === preset.hex ? ' selected' : '')}
                          aria-label={preset.name}
                          aria-pressed={value === preset.hex}
                          title={`${preset.name} (${preset.hex})`}
                          style={{ background: preset.hex }}
                          onClick={() => applyCustomColors({ [row.slot]: preset.hex })}
                        />
                      ))}
                      <label
                        className={'drawer-brand-custom' + (isCustomPicked ? ' selected' : '')}
                        title={`自定义${row.label}`}
                      >
                        <span
                          className="drawer-brand-wheel"
                          style={isCustomPicked && value ? { background: value } : undefined}
                          aria-hidden="true"
                        />
                        <span>自选</span>
                        <input
                          type="color"
                          aria-label={`自定义${row.label}`}
                          value={value ?? row.fallbackHex}
                          onChange={e => applyCustomColors({ [row.slot]: e.target.value })}
                        />
                      </label>
                    </div>
                  </div>
                )
              })}
              {customCount > 0 && (
                <button
                  type="button"
                  className="drawer-custom-reset"
                  onClick={() => resetCustomColors()}
                >
                  恢复全部为当前主题默认
                </button>
              )}
            </div>
          )}
        </section>

        {cardScene && <section className="drawer-group">
          <h3>3D 舞台形态</h3>
          <p className="drawer-hint">切换立即变形，并作为下次开场的默认形态。</p>
          <div className="drawer-layout-grid" role="group" aria-label="3D 舞台形态">
            {IDLE_LAYOUTS.map(item => (
              <button
                key={item.id}
                type="button"
                className={'drawer-layout-btn layout-' + item.id + (appearance.idleLayout === item.id ? ' selected' : '')}
                aria-pressed={appearance.idleLayout === item.id}
                disabled={!canSwitchLayout && !showcaseOn}
                onClick={() => handleSelectLayout(item.id)}
              >
                <strong>{item.name}</strong>
                <span>{item.hint}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            className={'drawer-showcase-btn' + (showcaseOn || appearance.autoShowcase ? ' active' : '')}
            aria-pressed={showcaseOn || appearance.autoShowcase}
            onClick={handleToggleShowcase}
          >
            {showcaseOn ? '自动轮播中（球体 → 螺旋 → 网格 → 平铺）· 点击停止' : appearance.autoShowcase ? '已开启开场自动轮播 · 点击关闭' : '开场自动轮播（球体 → 螺旋 → 网格 → 平铺）'}
          </button>
        </section>}

        <section className="drawer-group">
          <h3>页面元素位置</h3>
          <div className="drawer-row">
            <span className="drawer-label">活动标题</span>
            <div className="drawer-seg" role="group" aria-label="活动标题位置">
              {([
                ['center', '居中'],
                ['left', '左上'],
                ['hidden', '隐藏'],
              ] as [TitleAlign, string][]).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={appearance.titleAlign === value ? 'selected' : ''}
                  aria-pressed={appearance.titleAlign === value}
                  disabled={value === 'center' && appearance.prizeDock === 'top'}
                  title={value === 'center' && appearance.prizeDock === 'top' ? '顶部奖项胶囊模式下标题自动避让到左上' : undefined}
                  onClick={() => updateStageAppearance({ titleAlign: value })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="drawer-row">
            <span className="drawer-label">奖项列表</span>
            <div className="drawer-seg" role="group" aria-label="奖项列表位置">
              {([
                ['bottom', '底部'],
                ['left', '左侧'],
                ['top', '顶部'],
              ] as [PrizeDock, string][]).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={appearance.prizeDock === value ? 'selected' : ''}
                  aria-pressed={appearance.prizeDock === value}
                  onClick={() => updateStageAppearance({ prizeDock: value })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="drawer-row">
            <span className="drawer-label">抽奖操作栏</span>
            <div className="drawer-seg" role="group" aria-label="抽奖操作栏位置">
              {([
                ['bottom', '底部居中'],
                ['with-prizes', '随左侧栏'],
              ] as [ActionDock, string][]).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={effectiveActionDock === value ? 'selected' : ''}
                  aria-pressed={effectiveActionDock === value}
                  disabled={value === 'with-prizes' && appearance.prizeDock !== 'left'}
                  title={value === 'with-prizes' && appearance.prizeDock !== 'left' ? '奖项列表切到「左侧」后可随左栏排布' : undefined}
                  onClick={() => updateStageAppearance({ actionDock: value })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="drawer-group">
          <h3>演出与动效</h3>
          {cardScene && <div className="drawer-row">
            <span className="drawer-label">背景星空</span>
            <div className="drawer-seg" role="group" aria-label="背景星空">
              {([
                ['auto', '跟随主题'],
                ['on', '开启'],
                ['off', '关闭'],
              ] as [BackdropStarsMode, string][]).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={appearance.backdropStars === value ? 'selected' : ''}
                  aria-pressed={appearance.backdropStars === value}
                  onClick={() => updateStageAppearance({ backdropStars: value })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>}
          <label className="drawer-toggle">
            <input
              type="checkbox"
              checked={appearance.focusMode}
              onChange={e => updateStageAppearance({ focusMode: e.target.checked })}
            />
            <span>演出专注模式（抽奖/揭晓时淡隐外围控件）</span>
          </label>
          {cardScene && <label className="drawer-toggle">
            <input
              type="checkbox"
              checked={appearance.idleSway}
              onChange={e => updateStageAppearance({ idleSway: e.target.checked })}
            />
            <span>平铺墙轻晃动（拖拽或大名单自动停稳）</span>
          </label>}
        </section>
      </div>
    </aside>
  )
}

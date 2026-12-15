import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import {
  THEMES,
  THEME_GROUPS,
  applyCustomColors,
  applyTheme,
  followSceneTheme,
  isFollowingSceneTheme,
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
  resetStageAppearance,
  subscribeStageAppearance,
  updateStageAppearance,
  resolveEffectiveActionDock,
  resolveEffectiveTitleAlign,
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
import { isRehearsal } from '../core/rehearsal'
import { appConfirm, toast } from './feedback'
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

function Chevron() {
  return <svg className="drawer-chevron" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="m6 3.5 4.5 4.5L6 12.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
}

// 仅在展开时滚动，避免切换配色或布局时打断主持人操作。
function revealOptions(panel: HTMLDivElement | null) {
  panel?.scrollIntoView({ block: 'nearest' })
}

function DrawerSection({ label, summary, children }: { label: string; summary: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <section className="drawer-section">
      <h3>
        <button
          type="button"
          className="drawer-section-toggle"
          aria-label={label}
          aria-describedby={id}
          aria-expanded={open}
          onClick={() => setOpen(value => !value)}
        >
          <span>{label}</span>
          <span className="drawer-summary" id={id}>{summary}</span>
          <Chevron />
        </button>
      </h3>
      {open && <div className="drawer-section-content" ref={revealOptions}>{children}</div>}
    </section>
  )
}

export default function LotteryAppearanceDrawer({ cardScene = true, onClose }: Props) {
  const theme = useSyncExternalStore(subscribeTheme, loadTheme)
  const following = useSyncExternalStore(subscribeTheme, isFollowingSceneTheme)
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
  const effectiveTitle = resolveEffectiveTitleAlign(appearance)
  const layoutName = IDLE_LAYOUTS.find(item => item.id === appearance.idleLayout)?.name ?? ''
  const titleLabel = { center: '居中', left: '左上', hidden: '隐藏' }[effectiveTitle]
  const prizeLabel = { bottom: '底部', left: '左侧', top: '顶部' }[appearance.prizeDock]
  const paletteLabel = following ? '配色跟随场景' : customCount ? '自定义配色' : activeMeta.name
  const canSwitchLayout = phase === 'idle' || phase === 'presenting'
  const lastThemeByStyleRef = useRef<Partial<Record<ThemeGroup, ThemeId>>>({})

  const colorSlots: readonly ColorSlotConfig[] = [
    { slot: 'stageBg', label: cardScene ? '舞台底色' : '界面底色', presets: STAGE_BG_PRESETS, fallbackHex: activeMeta.swatchBg },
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

  async function handleResetAppearance() {
    const confirmed = await appConfirm(
      '恢复恒星日冕、推荐配色、默认布局和动效？\n清除分奖项场景和自定义颜色。\n保留活动配置、抽奖进度和音频。',
      {
        confirmText: '恢复外观',
        warning: isRehearsal() ? '彩排和正式场共用外观，正式场也会恢复默认外观。' : undefined,
      },
    )
    if (!confirmed) return
    // 其他控制窗可能在确认期间开抽。
    if (!STATUS.isWait() && !isShowcaseActive()) {
      toast('演出结束后可恢复默认外观')
      return
    }
    lastThemeByStyleRef.current = {}
    setCustomColorsOpen(false)
    const themeSaved = followSceneTheme()
    const appearanceSaved = resetStageAppearance()
    if (!themeSaved || !appearanceSaved) toast('浏览器未能保存全部外观设置，刷新后请重新检查')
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
        <h2>舞台外观</h2>
        <button
          type="button"
          className="drawer-reset"
          disabled={!canSwitchLayout && !showcaseOn}
          onClick={handleResetAppearance}
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M2 2v4h4M2 6a6 6 0 1 1 .6 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          恢复默认外观
        </button>
        <button type="button" className="drawer-close" aria-label="关闭外观面板" onClick={onClose}>
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <path d="m4 4 10 10M4 14 14 4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          </svg>
        </button>
        <p>实时预览，切换场景保留抽奖进度</p>
      </header>

      <div className="drawer-body">
        <ScenePicker locked={!canSwitchLayout && !showcaseOn} />
        {cardScene && <DrawerSection
          label="3D 形态与动效"
          summary={showcaseOn ? '正在轮播' : appearance.autoShowcase ? '开场轮播' : layoutName}
        >
          <p className="drawer-hint">选定形态会停止轮播，并设为下次开场形态。</p>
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
            {showcaseOn ? '停止自动轮播' : appearance.autoShowcase ? '关闭开场轮播' : '开启开场轮播'}
          </button>
          <div className="drawer-row">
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
          </div>
          <label className="drawer-toggle">
            <span>平铺卡片墙轻晃</span>
            <input
              type="checkbox"
              checked={appearance.idleSway}
              onChange={e => updateStageAppearance({ idleSway: e.target.checked })}
            />
          </label>
        </DrawerSection>}

        <DrawerSection label="布局设置" summary={`标题${titleLabel} · 奖项${prizeLabel}`}>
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
                  className={effectiveTitle === value ? 'selected' : ''}
                  aria-pressed={effectiveTitle === value}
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
        </DrawerSection>

        <DrawerSection label="高级设置" summary={paletteLabel}>
          <label className="drawer-toggle">
            <span>演出专注模式</span>
            <input
              type="checkbox"
              checked={appearance.focusMode}
              onChange={e => updateStageAppearance({ focusMode: e.target.checked })}
            />
          </label>
          <p className="drawer-hint">抽奖和揭晓时淡化外围控件。</p>
          <div className="drawer-row drawer-palette">
            <span>界面配色</span>
            <button type="button" className="drawer-follow" aria-pressed={following} onClick={followSceneTheme}>
              {following && <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                <path d="m2 7 3.5 3.5L12 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>}
              跟随场景
            </button>
          </div>
          <p className="drawer-hint">
            {cardScene ? '手选配色应用到所有奖项。' : '手选配色用于全场控件，主画面保留场景原色。'}
            {customCount > 0 && '选择预设或恢复跟随会清除自定义颜色。'}
          </p>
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
                onClick={() => applyTheme(item.id)}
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
              <Chevron />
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
            <div className="drawer-custom-panel" ref={revealOptions}>
              {!cardScene && <p className="drawer-hint">中奖卡色用于「星光名片」和「原版」。</p>}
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
                  清除自定义颜色
                </button>
              )}
            </div>
          )}
        </DrawerSection>
      </div>
    </aside>
  )
}

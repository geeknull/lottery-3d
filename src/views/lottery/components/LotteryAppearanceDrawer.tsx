import { useEffect, useState, useSyncExternalStore } from 'react'
import { THEMES, applyTheme, loadTheme, subscribeTheme, type ThemeId } from '../core/lottery-theme'
import {
  IDLE_LAYOUTS,
  getStageAppearance,
  subscribeStageAppearance,
  updateStageAppearance,
  resolveEffectiveActionDock,
  type ActionDock,
  type IdleLayout,
  type PrizeDock,
  type TitleAlign,
} from '../core/stage-appearance'
import { showStageLayout } from '../core/lottery-controller'
import { startShowcase, stopShowcase, isShowcaseActive } from '../core/lottery-showcase'
import STATUS from '../core/lottery-status'
import { bus } from '../core/event-bus'
import { toast } from './feedback'
import './lottery-appearance-drawer.scss'

interface Props {
  onClose: () => void
}

export default function LotteryAppearanceDrawer({ onClose }: Props) {
  const theme = useSyncExternalStore(subscribeTheme, loadTheme)
  const appearance = useSyncExternalStore(subscribeStageAppearance, getStageAppearance)
  const phase = useSyncExternalStore(STATUS.subscribe, STATUS.getPhase)
  const [showcaseOn, setShowcaseOn] = useState(isShowcaseActive())
  const effectiveActionDock = resolveEffectiveActionDock(appearance)
  const canSwitchLayout = phase === 'idle' || phase === 'presenting'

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
        <section className="drawer-group">
          <h3>主题配色</h3>
          <div className="drawer-theme-grid">
            {THEMES.map(item => (
              <button
                key={item.id}
                type="button"
                className={'drawer-theme-btn theme-' + item.id + (theme === item.id ? ' selected' : '')}
                aria-pressed={theme === item.id}
                onClick={() => handleSelectTheme(item.id)}
              >
                <span className="drawer-swatch" style={{ background: item.swatch }} aria-hidden="true" />
                <span>{item.name}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="drawer-group">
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
        </section>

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
          <label className="drawer-toggle">
            <input
              type="checkbox"
              checked={appearance.focusMode}
              onChange={e => updateStageAppearance({ focusMode: e.target.checked })}
            />
            <span>演出专注模式（抽奖/揭晓时淡隐外围控件）</span>
          </label>
          <label className="drawer-toggle">
            <input
              type="checkbox"
              checked={appearance.idleSway}
              onChange={e => updateStageAppearance({ idleSway: e.target.checked })}
            />
            <span>平铺墙轻晃动（拖拽或大名单自动停稳）</span>
          </label>
        </section>
      </div>
    </aside>
  )
}

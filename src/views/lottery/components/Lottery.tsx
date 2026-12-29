import { useState, useEffect, useRef, useSyncExternalStore } from 'react'
import LotteryStarfield from './LotteryStarfield'
import LotteryConfetti from './LotteryConfetti'
import LotteryCountdown from './LotteryCountdown'
import LotteryMusic from './LotteryMusic'
import LotterySound from './LotterySound'
import LotteryPrize from './LotteryPrize'
import LotteryAction from './LotteryAction'
import Lottery3d from './Lottery3d'
import LotteryAppearanceDrawer from './LotteryAppearanceDrawer'
import LotteryConfigPanel from './LotteryConfigPanel'
import LotteryFairness from './LotteryFairness'
import LotteryHistory from './LotteryHistory'
import LotteryShout from './LotteryShout'
import LotterySkillDialog from './LotterySkillDialog'
import LotteryUpdateBanner from './LotteryUpdateBanner'
import LotteryCompatNotice from './LotteryCompatNotice'
import LotteryStaleNotice from './LotteryStaleNotice'
import { FeedbackHost } from './feedback'
import { useLotteryShortcuts, toggleFullscreen } from '../core/lottery-shortcuts'
import { useDisplaySync } from './useDisplaySync'
import lotteryConfig from '../core/lottery-config'
import { bus } from '../core/event-bus'
import { toast } from './feedback'
import { isDualScreenSupported, openControlWindow } from '../core/lottery-sync'
import LotteryPreflight from './LotteryPreflight'
import STATUS from '../core/lottery-status'
import { isRehearsal, createRehearsalUrl, createFormalUrl } from '../core/rehearsal'
import { isCardScene } from '../stage/catalog'
import EvolutionPrize from './EvolutionPrize'
import { preferredScene } from '../stage/host'
import './lottery.scss'

function handleOpenControl() {
  if (!openControlWindow()) {
    toast(isDualScreenSupported()
      ? '控制窗未能打开，请允许浏览器弹窗后重试'
      : '当前浏览器不支持双屏遥控（需 Chrome / Edge / Firefox，或 Safari 15.4+）')
  }
}

export default function Lottery() {
  const phase = useSyncExternalStore(STATUS.subscribe, STATUS.getPhase)
  const [scene, setScene] = useState(() => preferredScene(lotteryConfig))
  const cardScene = isCardScene(scene)
  const rehearsal = isRehearsal()
  const [showPreflight, setShowPreflight] = useState(false)
  const [showAppearance, setShowAppearance] = useState(false)
  const [showConfig, setShowConfig] = useState(false)
  const [showFairness, setShowFairness] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [showSkill, setShowSkill] = useState(false)
  const [shout, setShout] = useState(false)
  const [showMore, setShowMore] = useState(false)
  const moreMenuRef = useRef<HTMLDivElement>(null)
  const { connected: controlConnected, exit: exitDualScreen } = useDisplaySync() // 控制窗连上后自动隐藏操作 UI
  const dualSupported = isDualScreenSupported() // 老浏览器无 BroadcastChannel 时置灰双屏按钮
  useLotteryShortcuts() // 空格=开始/停止，F=全屏

  // 点击菜单外部或按 Escape 收起「更多工具」菜单
  useEffect(() => {
    if (!showMore) return
    const onPointerDown = (event: PointerEvent) => {
      if (!moreMenuRef.current?.contains(event.target as Node)) setShowMore(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowMore(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [showMore])

  // 抽奖进度写入失败（配额超限/隐私模式）时提醒主持人及时导出中奖名单
  useEffect(() => {
    const onStorageError = () => toast('⚠ 抽奖进度保存失败，本地存储可能已满，请尽快到配置面板导出中奖名单', 8000)
    bus.on('storage-error', onStorageError)
    return () => bus.off('storage-error', onStorageError)
  }, [])

  // 启动时发现无法恢复的旧进度：提醒主持人，备份可在配置面板导出
  useEffect(() => {
    if (!lotteryConfig.takeRejectedNotice()) return
    toast(lotteryConfig.getRejectedProgress()
      ? '⚠ 发现无法恢复的旧抽奖进度，本场从头开始。旧进度已备份，可在配置面板导出'
      : '⚠ 发现无法恢复的旧抽奖进度，本场从头开始，备份失败（本地存储可能已满）', 10000)
  }, [])

  return (
    <div className={'lottery-wrap' + (controlConnected ? ' control-active' : '') + (rehearsal ? ' is-rehearsal' : '')} data-stage-phase={phase} data-evolution={scene === 'evolution' || undefined}>
      {scene === 'original' && <LotteryStarfield />}
      {cardScene && <LotteryConfetti />}
      <LotteryCountdown />
      <FeedbackHost />
      <LotteryUpdateBanner />
      <LotteryCompatNotice />
      {!rehearsal && <LotteryStaleNotice />}
      {controlConnected && (
        <button className="exit-dual-btn" onClick={exitDualScreen} title="关闭控制窗并恢复主屏操作">
          ✕ 退出双屏控制
        </button>
      )}

      <div className="stage-topbar">
        {rehearsal && (
          <div className="stage-session-tools">
            <span className="rehearsal-label">彩排 · 不记录正式结果</span>
            <button type="button" onClick={() => window.location.reload()}>重新彩排</button>
            <a href={createFormalUrl()}>返回正式抽奖</a>
          </div>
        )}

        <header className="lottery-header">
          <span>{lotteryConfig.headerTitle}</span>
        </header>

        {scene === 'evolution' && <EvolutionPrize phase={phase} />}
        <div className="stage-topbar-right">
          <LotteryMusic />
          <LotterySound />
          {!rehearsal && (
            <button
              type="button"
              className={'hud-btn dual-screen-btn' + (dualSupported ? '' : ' hud-disabled')}
              data-label={dualSupported ? '双屏控制' : '双屏不可用'}
              title={dualSupported ? '打开控制窗（双屏遥控）' : '当前浏览器不支持双屏（需 Safari 15.4+）'}
              aria-label={dualSupported ? '打开控制窗（双屏遥控）' : '双屏不可用'}
              onClick={handleOpenControl}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="5" width="12" height="9" rx="1.5" />
                <path d="M7 18h5M9.5 14v3" />
                <rect x="13.5" y="10" width="7.5" height="9" rx="1.5" />
              </svg>
            </button>
          )}
          <button
            type="button"
            className="hud-btn fullscreen-btn"
            data-label="全屏"
            title="全屏（快捷键 F）"
            aria-label="全屏"
            onClick={toggleFullscreen}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M8 3H5a2 2 0 0 0-2 2v3" />
              <path d="M16 3h3a2 2 0 0 1 2 2v3" />
              <path d="M8 21H5a2 2 0 0 1-2-2v-3" />
              <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
            </svg>
          </button>
          <button
            type="button"
            className={'hud-btn appearance-btn' + (showAppearance ? ' open' : '')}
            data-label="舞台外观"
            title="舞台外观与布局（无遮罩实时预览）"
            aria-label="舞台外观"
            aria-expanded={showAppearance}
            onClick={() => {
              setShowMore(false)
              setShowAppearance(v => !v)
            }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="13.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
              <circle cx="17.5" cy="10.5" r="1" fill="currentColor" stroke="none" />
              <circle cx="8.5" cy="7.5" r="1" fill="currentColor" stroke="none" />
              <circle cx="6.5" cy="12.5" r="1" fill="currentColor" stroke="none" />
              <path d="M12 2a10 10 0 0 0 0 20c1.4 0 2.5-1.1 2.5-2.5 0-.6-.2-1.2-.6-1.6-.4-.4-.6-1-.6-1.6 0-1.4 1.1-2.5 2.5-2.5H18a4 4 0 0 0 4-4c0-4.4-4.5-7.8-10-7.8Z" />
            </svg>
          </button>
          {!rehearsal && (
            <button
              type="button"
              className="hud-btn config-btn"
              data-label="配置"
              title="活动配置（标题、奖项、名单、音乐）"
              aria-label="抽奖配置"
              onClick={() => { setShowAppearance(false); setShowConfig(true) }}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </button>
          )}
          <div className="more-menu-wrap" ref={moreMenuRef}>
            <button
              type="button"
              className={'hud-btn more-btn' + (showMore ? ' open' : '')}
              data-label="更多工具"
              title="更多工具（数据导入 Skill、现场检查、彩排、公平性、历史）"
              aria-label="更多工具"
              aria-expanded={showMore}
              aria-haspopup="menu"
              onClick={() => setShowMore(v => !v)}
            >
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <circle cx="5.5" cy="12" r="1.6" />
                <circle cx="12" cy="12" r="1.6" />
                <circle cx="18.5" cy="12" r="1.6" />
              </svg>
            </button>
            {showMore && (
              <div className="stage-more-menu" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  className="more-menu-item shout-btn"
                  aria-label="全场呐喊"
                  onClick={() => { setShowMore(false); setShout(on => !on) }}
                >
                  <span className="more-menu-main">
                    <svg className="more-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
                    </svg>
                    <span>{shout ? '关闭全场呐喊' : '全场呐喊'}</span>
                  </span>
                  <small>喊满能量自动停</small>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="more-menu-item skill-btn"
                  aria-label="数据导入 Skill"
                  onClick={() => { setShowMore(false); setShowAppearance(false); setShowSkill(true) }}
                >
                  <span className="more-menu-main">
                    <svg className="more-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z" />
                      <path d="M18.5 3.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7.7-1.8Z" />
                    </svg>
                    <span>数据导入 Skill</span>
                  </span>
                  <small>WorkBuddy / Claude Code</small>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="more-menu-item preflight-btn"
                  aria-label="现场准备检查"
                  onClick={() => { setShowMore(false); setShowAppearance(false); setShowPreflight(true) }}
                >
                  <span className="more-menu-main">
                    <svg className="more-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect x="4" y="4" width="16" height="17" rx="2" />
                      <path d="M9 4V2.5h6V4" />
                      <path d="M8.5 12.5 11 15l4.5-5" />
                    </svg>
                    <span>现场检查</span>
                  </span>
                  <small>设备与离线</small>
                </button>
                {!rehearsal && (
                  <a
                    role="menuitem"
                    className="more-menu-item rehearsal-btn"
                    href={createRehearsalUrl()}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setShowMore(false)}
                  >
                    <span className="more-menu-main">
                      <svg className="more-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <circle cx="12" cy="12" r="9" />
                        <polygon points="10 8.5 16 12 10 15.5 10 8.5" fill="currentColor" stroke="none" />
                      </svg>
                      <span>独立彩排</span>
                    </span>
                    <small>不记正式结果</small>
                  </a>
                )}
                <button
                  type="button"
                  role="menuitem"
                  className="more-menu-item fairness-btn"
                  aria-label="抽奖公平性（可验证）"
                  onClick={() => { setShowMore(false); setShowAppearance(false); setShowFairness(true) }}
                >
                  <span className="more-menu-main">
                    <svg className="more-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 3 4.5 6.2v5.3c0 4.6 3.2 8.7 7.5 9.8 4.3-1.1 7.5-5.2 7.5-9.8V6.2L12 3Z" />
                      <path d="M9 12.2 11 14.2 15.2 10" />
                    </svg>
                    <span>可验证公平性</span>
                  </span>
                  <small>公证与复算</small>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="more-menu-item history-btn"
                  aria-label="抽奖历史"
                  onClick={() => { setShowMore(false); setShowAppearance(false); setShowHistory(true) }}
                >
                  <span className="more-menu-main">
                    <svg className="more-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="12" cy="12" r="9" />
                      <path d="M12 7.5V12l3 2" />
                    </svg>
                    <span>抽奖历史</span>
                  </span>
                  <small>流水导出</small>
                </button>
                <a
                  role="menuitem"
                  className="more-menu-item github-btn"
                  href="https://github.com/geeknull/lottery-3d"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setShowMore(false)}
                >
                  <span className="more-menu-main">
                    <svg className="more-menu-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M12 2C6.48 2 2 6.58 2 12.26c0 4.54 2.87 8.39 6.84 9.75.5.09.68-.22.68-.49 0-.24-.01-.88-.01-1.73-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.49-1.11-1.49-.91-.64.07-.63.07-.63 1 .07 1.53 1.06 1.53 1.06.9 1.57 2.36 1.12 2.94.86.09-.67.35-1.12.64-1.38-2.22-.26-4.56-1.14-4.56-5.08 0-1.12.39-2.04 1.03-2.76-.1-.26-.45-1.3.1-2.71 0 0 .84-.28 2.75 1.05A9.3 9.3 0 0 1 12 6.84c.85 0 1.71.12 2.51.35 1.91-1.33 2.75-1.05 2.75-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.64 1.03 2.76 0 3.95-2.34 4.82-4.57 5.07.36.32.68.94.68 1.9 0 1.37-.01 2.48-.01 2.82 0 .27.18.59.69.49A10.27 10.27 0 0 0 22 12.26C22 6.58 17.52 2 12 2Z" />
                    </svg>
                    <span>GitHub 源码</span>
                  </span>
                  <small>开源仓库</small>
                </a>
              </div>
            )}
          </div>
        </div>
      </div>

      {showAppearance && <LotteryAppearanceDrawer cardScene={cardScene} onClose={() => setShowAppearance(false)} />}
      {showPreflight && <LotteryPreflight onClose={() => setShowPreflight(false)} controlConnected={controlConnected} />}
      {showConfig && <LotteryConfigPanel onClose={() => setShowConfig(false)} controlConnected={controlConnected} />}
      {showFairness && <LotteryFairness onClose={() => setShowFairness(false)} controlConnected={controlConnected} />}
      {showHistory && <LotteryHistory onClose={() => setShowHistory(false)} />}
      {showSkill && <LotterySkillDialog onClose={() => setShowSkill(false)} />}

      <div className="lottery-content">
        <LotteryPrize />
        <Lottery3d cardScene={cardScene} onScene={setScene}>
          {shout && <LotteryShout onClose={() => setShout(false)} />}
        </Lottery3d>
        <LotteryAction cardScene={cardScene} openScenes={() => setShowAppearance(v => !v)} />
      </div>
    </div>
  )
}

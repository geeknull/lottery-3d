import { useState, useEffect, useRef, useSyncExternalStore } from 'react'
import LotteryStarfield from './LotteryStarfield'
import LotteryConfetti from './LotteryConfetti'
import LotteryCountdown from './LotteryCountdown'
import LotteryMusic from './LotteryMusic'
import LotteryPrize from './LotteryPrize'
import LotteryAction from './LotteryAction'
import Lottery3d from './Lottery3d'
import LotteryAppearanceDrawer from './LotteryAppearanceDrawer'
import LotteryConfigPanel from './LotteryConfigPanel'
import LotteryFairness from './LotteryFairness'
import LotteryHistory from './LotteryHistory'
import LotteryUpdateBanner from './LotteryUpdateBanner'
import LotteryCompatNotice from './LotteryCompatNotice'
import LotteryStaleNotice from './LotteryStaleNotice'
import LotteryBackupReminder from './LotteryBackupReminder'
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
  const rehearsal = isRehearsal()
  const [showPreflight, setShowPreflight] = useState(false)
  const [showAppearance, setShowAppearance] = useState(false)
  const [showConfig, setShowConfig] = useState(false)
  const [showFairness, setShowFairness] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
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
    <div className={'lottery-wrap' + (controlConnected ? ' control-active' : '') + (rehearsal ? ' is-rehearsal' : '')} data-stage-phase={phase}>
      <LotteryStarfield />
      <LotteryConfetti />
      <LotteryCountdown />
      <FeedbackHost />
      <LotteryUpdateBanner />
      <LotteryCompatNotice />
      {!rehearsal && <LotteryStaleNotice />}
      {!rehearsal && <LotteryBackupReminder controlConnected={controlConnected} />}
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

        <div className="stage-topbar-right">
          <LotteryMusic />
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
              title="更多工具（现场检查、彩排、公平性、历史）"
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
                  className="more-menu-item preflight-btn"
                  aria-label="现场准备检查"
                  onClick={() => { setShowMore(false); setShowAppearance(false); setShowPreflight(true) }}
                >
                  <span>现场检查</span>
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
                    <span>独立彩排</span>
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
                  <span>可验证公平性</span>
                  <small>公证与复算</small>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="more-menu-item history-btn"
                  aria-label="抽奖历史"
                  onClick={() => { setShowMore(false); setShowAppearance(false); setShowHistory(true) }}
                >
                  <span>抽奖历史</span>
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
                  <span>GitHub 源码</span>
                  <small>开源仓库</small>
                </a>
              </div>
            )}
          </div>
        </div>
      </div>

      {showAppearance && <LotteryAppearanceDrawer onClose={() => setShowAppearance(false)} />}
      {showPreflight && <LotteryPreflight onClose={() => setShowPreflight(false)} controlConnected={controlConnected} />}
      {showConfig && <LotteryConfigPanel onClose={() => setShowConfig(false)} />}
      {showFairness && <LotteryFairness onClose={() => setShowFairness(false)} controlConnected={controlConnected} />}
      {showHistory && <LotteryHistory onClose={() => setShowHistory(false)} />}

      <div className="lottery-content">
        <LotteryPrize />
        <Lottery3d />
        <LotteryAction />
      </div>
    </div>
  )
}

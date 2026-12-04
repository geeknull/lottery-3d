import { useSyncExternalStore } from 'react'
import { isSoundEnabled, subscribeSound, toggleSound } from '../core/lottery-sound'
import './lottery-music.scss'

// 抽奖音效独立快捷开关：与背景音乐完全分离，可一键关闭或恢复倒计时、滚动滴答与开奖提示音。
export default function LotterySound() {
  const enabled = useSyncExternalStore(subscribeSound, isSoundEnabled)

  return (
    <button
      type="button"
      className={'hud-btn sound-box' + (enabled ? '' : ' muted')}
      data-label={enabled ? '关闭音效' : '开启音效'}
      title={enabled ? '抽奖音效已开启（点击静音，独立于背景音乐）' : '抽奖音效已静音（点击开启，独立于背景音乐）'}
      aria-label={enabled ? '关闭抽奖音效' : '开启抽奖音效'}
      aria-pressed={enabled}
      onClick={() => toggleSound()}
    >
      {enabled ? (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
          <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
          <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
          <line x1="22" y1="9" x2="16" y2="15" />
          <line x1="16" y1="9" x2="22" y2="15" />
        </svg>
      )}
    </button>
  )
}

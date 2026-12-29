import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { dispatchLotteryCommand } from '../core/lottery-controller'
import STATUS from '../core/lottery-status'
import { advanceShout, quietShout } from '../core/shout-meter'
import { openShoutMic, SHOUT_MIC_MESSAGES, type ShoutMic } from '../core/shout-mic'
import { toast } from './feedback'
import './lottery-shout.scss'

const TICK_MS = 50

// 全场呐喊：转动时大家一起喊，蓄力满格自动停止。主持人随时可以照常按停止。
export default function LotteryShout({ onClose }: { onClose: () => void }) {
  const phase = useSyncExternalStore(STATUS.subscribe, STATUS.getPhase)
  const [ready, setReady] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const percent = useRef<HTMLSpanElement>(null)
  const close = useRef(onClose)
  useEffect(() => { close.current = onClose })

  useEffect(() => {
    let disposed = false
    let mic: ShoutMic | null = null
    let timer: number | undefined

    const lost = () => {
      if (disposed) return
      toast('话筒已断开，全场呐喊已关闭。请手动停止抽奖')
      close.current()
    }

    void openShoutMic(lost).then(result => {
      if (typeof result === 'string') {
        if (disposed) return
        toast(SHOUT_MIC_MESSAGES[result], 6000)
        close.current()
        return
      }
      if (disposed) { result.close(); return }
      mic = result
      setReady(true)
      let state = quietShout()
      let last = performance.now()
      let sent = false
      timer = window.setInterval(() => {
        const now = performance.now()
        const charging = STATUS.getPhase() === 'spinning'
        if (!charging) sent = false
        state = advanceShout(state, result.read(), Math.min(0.25, (now - last) / 1000), charging)
        last = now
        root.current?.style.setProperty('--level', state.level.toFixed(3))
        if (charging) {
          root.current?.style.setProperty('--energy', state.energy.toFixed(3))
          if (percent.current) percent.current.textContent = Math.floor(state.energy * 100) + '%'
        }
        if (state.energy >= 1 && !sent) {
          sent = true
          void dispatchLotteryCommand({ action: 'stop' })
        }
      }, TICK_MS)
    })

    return () => {
      disposed = true
      window.clearInterval(timer)
      mic?.close()
    }
  }, [])

  // 新一轮从空格开始，满格的画面留到揭晓结束。
  useEffect(() => {
    if (phase === 'idle' || phase === 'preparing') root.current?.style.setProperty('--energy', '0')
  }, [phase])

  const live = phase === 'spinning' || phase === 'revealing'
  return (
    <div className="lottery-shout" ref={root} data-phase={phase}>
      {live ? (
        <>
          <div className="shout-tower" aria-hidden="true"><i /></div>
          <div className="shout-tower is-right" aria-hidden="true"><i /></div>
          {phase === 'spinning' && (
            <div className="shout-call" role="status" aria-label="全场呐喊进行中，喊满自动停止">
              <strong aria-hidden="true">大声喊！</strong>
              <span ref={percent} aria-hidden="true">0%</span>
            </div>
          )}
        </>
      ) : (
        <div className="shout-chip">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
          </svg>
          <span>{ready ? '全场呐喊已就绪' : '正在接入话筒…'}</span>
          <i className="shout-level" aria-hidden="true" />
          <button type="button" aria-label="关闭全场呐喊" title="关闭全场呐喊" onClick={onClose}>✕</button>
        </div>
      )}
    </div>
  )
}

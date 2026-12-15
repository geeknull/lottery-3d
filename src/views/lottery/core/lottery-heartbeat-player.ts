import { openContext, releaseContext } from './lottery-audio-core'
import { createHeartbeat, type HeartbeatCue } from './lottery-heartbeat'

// 配乐与独立音效择一接管心跳。两者使用相同的音量和声场，交接时让旧的声音短暂淡出。
export function createHeartbeatPlayer() {
  const ctx = openContext()
  if (!ctx) return null
  try {
    const pulse = createHeartbeat(ctx, ctx.destination)
    let stopped = false
    const hit = (cue: HeartbeatCue, revealSeconds?: number) => {
      if (stopped || ctx.state === 'closed') return
      try {
        if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
        pulse.hit(cue, ctx.currentTime + 0.012, revealSeconds)
      } catch { /* 音频设备中断不影响抽奖 */ }
    }
    return {
      hit,
      brake: (seconds: number) => hit('brake', seconds),
      countdown(n: 'prepare' | number) {
        if (n === 'prepare') hit(n)
        else if (n === 0) hit('go')
        else if (n === 3 || n === 2 || n === 1) hit(`${n}`)
      },
      rest() {
        try { pulse.rest() } catch { /* 设备断开时仍可切换阶段 */ }
      },
      stop() {
        if (stopped) return
        stopped = true
        try {
          pulse.dispose()
          window.setTimeout(() => releaseContext(ctx), 80)
        } catch { releaseContext(ctx) }
      },
    }
  } catch {
    releaseContext(ctx)
    return null
  }
}

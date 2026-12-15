// 开始抽奖前的 3-2-1 倒计时蓄力。纯逻辑（runCountdown）可注入依赖测试，
// 真实播放（playCountdown）走 bus 事件驱动 LotteryCountdown 组件。
import { bus } from './event-bus'
import { playTick } from './lottery-sound'

export const COUNTDOWN_KEY = '___lottery_countdown___'
const STEP_MS = 800 // 每个数字停留
const GO_MS = 500 // GO 停留

export function isCountdownEnabled(): boolean {
  try {
    return localStorage.getItem(COUNTDOWN_KEY) !== 'off'
  } catch {
    return true
  }
}

export function setCountdownEnabled(on: boolean): void {
  try {
    localStorage.setItem(COUNTDOWN_KEY, on ? 'on' : 'off')
  } catch { /* 无法保存偏好时沿用默认值 */ }
}

export interface CountdownDeps {
  onTick: (n: number) => void // n>0 数字，0=GO，-1=隐藏
  wait: (ms: number) => Promise<void>
  beep?: (count: number, seconds: number) => void
}

// 倒计时驱动逻辑：从 from 数到 1，再 GO，再隐藏
export async function runCountdown(from: number, deps: CountdownDeps, signal?: AbortSignal): Promise<void> {
  try {
    for (let n = from; n >= 1; n--) {
      if (signal?.aborted) return
      deps.onTick(n)
      deps.beep?.(n, STEP_MS / 1000)
      await deps.wait(STEP_MS)
    }
    if (signal?.aborted) return
    deps.onTick(0) // GO
    deps.beep?.(0, GO_MS / 1000)
    await deps.wait(GO_MS)
  } finally {
    deps.onTick(-1) // 隐藏；场景卸载/失败也不会留下数字
  }
}

// 真实播放：把当前数字广播给倒计时组件，用真实定时器
export function playCountdown(from = 3, signal?: AbortSignal): Promise<void> {
  return runCountdown(from, {
    onTick: n => bus.emit('countdown', n),
    wait: ms => new Promise(resolve => {
      if (signal?.aborted) { resolve(); return }
      const finish = () => {
        clearTimeout(timer)
        signal?.removeEventListener('abort', finish)
        resolve()
      }
      const timer = setTimeout(finish, ms)
      signal?.addEventListener('abort', finish, { once: true })
    }),
    beep: playTick,
  }, signal)
}

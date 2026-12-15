// 开始抽奖前的 3-2-1 倒计时蓄力。纯逻辑（runCountdown）可注入依赖测试，
// 支持心跳光圈的舞台自行绘制数字，其余情况使用通用字幕。
import { bus } from './event-bus'
import { playTick } from './lottery-sound'
import { getActiveMusicPreset, isBuiltinMusicPlaying, isMusicPlaying } from './lottery-music'
import { prepareMs } from './music-presets'
import { GO_MS, STEP_MS, type HeartbeatStep } from './heartbeat-timing'

export const COUNTDOWN_KEY = '___lottery_countdown___'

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

export async function playCountdown(from = 3, signal?: AbortSignal, draw?: (step: HeartbeatStep | null) => boolean) {
  // 用同一条时间线驱动画面和声音，扣除每次同步绘制的耗时。后台恢复时不追赶积压的拍子。
  let deadline = performance.now()
  const wait = (ms: number) => new Promise<void>(resolve => {
    if (signal?.aborted) { resolve(); return }
    const finish = () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', finish)
      resolve()
    }
    const now = performance.now()
    deadline = Math.max(deadline, now - 40) + ms
    const timer = setTimeout(finish, deadline - now)
    signal?.addEventListener('abort', finish, { once: true })
  })

  const preset = getActiveMusicPreset()
  const prepare = from === 3 && !signal?.aborted && (!isMusicPlaying() || isBuiltinMusicPlaying())
  let stage = prepare && preset === 'game-show' && draw?.('prepare') ? draw : undefined
  if (prepare) {
    const duration = prepareMs(preset)
    if (!stage) bus.emit('countdown', { prepareMs: duration })
    playTick('prepare', duration / 1000)
    await wait(duration)
  }
  await runCountdown(from, {
    onTick(n) {
      if (stage) {
        if ((n === 3 || n === 2 || n === 1 || n === 0) && stage(n)) return
        // 画布失效后本轮剩余数字全部走通用字幕，防止两层字幕重叠。
        stage(null)
        stage = undefined
      }
      bus.emit('countdown', n)
    },
    wait,
    beep: playTick,
  }, signal)
}

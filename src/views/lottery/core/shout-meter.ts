// 全场呐喊的蓄力规则：把话筒音量换算成进度。只决定何时停止，与抽取结果无关。

export interface ShoutState {
  floor: number // 现场底噪（dBFS），音乐和人声嘈杂会自动抬高
  level: number // 当前喊声强度 0..1
  energy: number // 本轮蓄力 0..1，满格即停
}

const MARGIN = 8 // 高出底噪多少分贝才算喊
const RANGE = 20 // 再高多少分贝算全力
const FILL_SECONDS = 2.6 // 全力喊到满格的时间
const DRAIN_PER_SECOND = 0.07

export const quietShout = (floor = -55): ShoutState => ({ floor, level: 0, energy: 0 })

export function samplesToDb(samples: Float32Array): number {
  let sum = 0
  for (const value of samples) sum += value * value
  return 10 * Math.log10(Math.max(1e-10, sum / Math.max(1, samples.length)))
}

// charging 为真才蓄力。蓄力时底噪几乎不上调，持续的喊声不会被当成环境音。
export function advanceShout(state: ShoutState, db: number, seconds: number, charging: boolean): ShoutState {
  const follow = db < state.floor ? (charging ? 1.5 : 0.3) : (charging ? 30 : 4)
  const floor = Math.min(-30, Math.max(-75, state.floor + (db - state.floor) * (1 - Math.exp(-seconds / follow))))
  const target = Math.min(1, Math.max(0, (db - floor - MARGIN) / RANGE))
  const level = target > state.level ? target : state.level + (target - state.level) * (1 - Math.exp(-seconds / 0.22))
  const energy = charging
    ? Math.min(1, Math.max(0, state.energy + (target > 0.04 ? target / FILL_SECONDS : -DRAIN_PER_SECOND) * seconds))
    : 0
  return { floor, level, energy }
}

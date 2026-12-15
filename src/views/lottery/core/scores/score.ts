import type { Layer } from '../lottery-audio-core'

// 谱面只安排声音。t 为声卡绝对时间，span 和单个十六分音符的时长均以秒为单位。
type Bar = (v: Layer, t: number, step: number, unit: number) => void
type Cue = (v: Layer, t: number, span: number) => void

export interface Score {
  level: number
  room: number
  warmBpm: number
  spinBpm: readonly [start: number, limit: number]
  idle: Bar
  prepare: Cue
  count(v: Layer, t: number, n: 3 | 2 | 1 | 0, span: number): void
  spin: Bar
  brake: Cue
  win(v: Layer, t: number): void
}

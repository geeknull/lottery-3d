import type { PrizePresentation } from './lottery-types'

// 声音和日冕共用同一组起拍时间。倒数按毫秒推进，每格内的重拍与滚动间隔用音频时钟的秒。
export const PREPARE_MS = 1200
export const STEP_MS = 800
export const GO_MS = 500

export function revealDurationMs(presentation: PrizePresentation) {
  return presentation === 'ceremonial' ? 3000 : 1600
}

export const HEARTBEAT_BEATS = {
  3: [0, 0.442],
  2: [0, 0.311, 0.572],
  1: [0, 0.204, 0.371, 0.512],
} as const

export type HeartbeatStep = 'prepare' | keyof typeof HEARTBEAT_BEATS | 0

export function heartbeatInterval(age: number) {
  return 0.338 + 0.263 * Math.exp(-age / 2.53)
}

export function heartbeatEcho(age: number) {
  return 0.105 + 0.044 * Math.exp(-age / 2.35)
}

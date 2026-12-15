import { cancelLayout, finishLayout, transform, transformStatus } from '../3d/3d-animate'
import { finishReveal, prepareSpin, revealWinners, rotateBall, rotateBallStop, showWinnerGroup } from '../3d/3d-action'
import { resetCameraView } from '../3d/3d-camera-view'
import type { HeartbeatStep } from '../core/heartbeat-timing'
import type { IdleLayout } from '../core/stage-appearance'
import type { Card, PrizePresentation } from '../core/lottery-types'

export interface RevealResult {
  prizeId: string
  prizeName: string
  prizeImg?: string
  presentation: PrizePresentation
  winners: Card[]
  drawIndex: number
}

// 控制器只调度演出，布局、相机和逐帧状态由舞台持有。
// 取消时必须结束等待中的 Promise，且之后不能再写入画面。
export interface StageDriver {
  idle(layout: IdleLayout, duration: number): Promise<void>
  prepare(signal: AbortSignal): Promise<void>
  // 返回 true 表示舞台已接管本拍字幕。null 结束倒数或取消准备。
  heartbeat?(cue: HeartbeatStep | null): boolean
  spin(signal: AbortSignal): Promise<void>
  stop(): Promise<void>
  reveal(result: RevealResult, signal: AbortSignal, replay: boolean): Promise<void>
  present(result: RevealResult): Promise<void>
  group(result: RevealResult, page: number | null): Promise<void>
  reset(): Promise<void>
  cancelLayout?(): void
  finishLayout?(): void
}

const indices = (result: RevealResult) => result.winners.map(card => card.index)

export const original: StageDriver = {
  idle: (layout, duration) => transform(layout, duration),
  async prepare(signal) {
    if (transformStatus !== 'table') await transform('table', 500)
    if (!signal.aborted) await transform('sphere', 300)
  },
  async spin(signal) {
    await prepareSpin()
    if (!signal.aborted) rotateBall()
  },
  stop: async () => { await rotateBallStop() },
  reveal: (result, signal, replay) => revealWinners(indices(result), {
    signal, replay, presentation: result.presentation,
  }),
  present: result => finishReveal(indices(result)),
  group: (_, page) => showWinnerGroup(page),
  reset: async () => { await resetCameraView() },
  cancelLayout: () => cancelLayout(),
  finishLayout: () => finishLayout(),
}

let driver = original
export const currentStage = () => driver
export function bindStage(next: StageDriver) {
  driver = next
}

type Loader = () => Promise<void>
let load: Loader | undefined
export function registerStageLoader(loader: Loader) {
  load = loader
  return () => {
    if (load === loader) {
      load = undefined
      driver = original
    }
  }
}

export function loadSelectedStage() {
  return load?.()
}

// 本地按钮、快捷键和配对控制窗共享意图；阶段规则只在 controller 判定。
import type { TransformType } from '../3d/3d-animate'

export type LotteryCommand =
  | { action: 'start' }
  | { action: 'stop' }
  | { action: 'toggleDraw' }
  | { action: 'selectPrize'; prizeId: string }
  | { action: 'resetView' }
  | { action: 'table' }
  | { action: 'layout'; layout: TransformType }
  | { action: 'skipReveal' }
  | { action: 'replayReveal' }
  | { action: 'winnerOverview' }
  | { action: 'winnerNextGroup' }
  | { action: 'winnerPreviousGroup' }

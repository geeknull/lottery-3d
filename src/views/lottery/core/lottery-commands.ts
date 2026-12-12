// 本地按钮、快捷键和配对控制窗共享意图；阶段规则只在 controller 判定。
import type { IdleLayout } from './stage-appearance'

export type LotteryCommand =
  | { action: 'start' }
  | { action: 'stop' }
  | { action: 'toggleDraw' }
  | { action: 'selectPrize'; prizeId: string }
  | { action: 'applyScene' }
  | { action: 'resetView' }
  | { action: 'table' }
  | { action: 'layout'; layout: IdleLayout }
  | { action: 'skipReveal' }
  | { action: 'replayReveal' }
  | { action: 'winnerOverview' }
  | { action: 'winnerNextGroup' }
  | { action: 'winnerPreviousGroup' }

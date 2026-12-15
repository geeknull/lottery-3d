import { currentStage, loadSelectedStage, type RevealResult } from '../stage/driver'
import { WINNER_GROUP_SIZE } from '../stage/groups'
import type { IdleLayout } from './stage-appearance'
import lotteryConfig from './lottery-config'
import { getRandomCard } from './lottery-algorithm'
import STATUS from './lottery-status'
import { toast } from '../components/feedback'
import { bus } from './event-bus'
import { ownsShowcaseLayout, stopShowcase } from './lottery-showcase'
import { ensureSeedCommit } from './lottery-fairness'
import { startSpinTicks, stopSpinTicks, playBrake, playReveal, resetSoundEngine } from './lottery-sound'
import { stopMusic } from './lottery-music'
import { isCountdownEnabled, playCountdown } from './lottery-countdown'
import { notifyLotteryChange } from './lottery-store'
import { getStageAppearance } from './stage-appearance'
import type { PrizePresentation } from './lottery-types'
import type { LotteryCommand } from './lottery-commands'

export type { LotteryCommand } from './lottery-commands'

export type { RevealResult } from '../stage/driver'

let lastReveal: RevealResult | null = null
let winnerGroupIndex: number | null = null
let presentation: { abort: AbortController; result: RevealResult } | null = null
let preparation: AbortController | null = null
let roundPresentation: PrizePresentation = 'standard'
let flowVersion = 0

export function isSpinning(): boolean { return STATUS.getPhase() === 'spinning' }

// 场景卸载使所有旧 await 失效，保留已经落盘的正式抽奖结果。
export function disposeControllerFlow(): void {
  flowVersion++
  const active = presentation
  presentation = null
  active?.abort.abort()
  preparation?.abort()
  preparation = null
  stopShowcase()
  resetSoundEngine()
  stopMusic()
  bus.emit('countdown', -1)
  STATUS.setPhase('init')
}

// 撤销/作废会使这批结果失效，不能重新展示为有效中奖。
export function getLastReveal(): RevealResult | null {
  if (!lastReveal) return null
  const entry = lotteryConfig.drawLog[lastReveal.drawIndex]
  const prize = lotteryConfig.getCurrentPrize(lastReveal.prizeId)
  if (!entry || entry.undone || !prize) return null
  const valid = new Set(prize.cardListWin.map(card => card.id))
  if (lastReveal.winners.some(card => !valid.has(card.id))) return null
  return lastReveal
}

export function canReplayReveal(): boolean {
  return STATUS.isWait() && getLastReveal() !== null
}

export function getPresentationState() {
  const result = getLastReveal()
  return {
    phase: STATUS.getPhase(),
    winnerGroupIndex: result ? winnerGroupIndex : null,
    groupCount: result ? Math.ceil(result.winners.length / WINNER_GROUP_SIZE) : 0,
    replayAvailable: STATUS.isWait() && result !== null,
    supportsCamera: !!currentStage().cancelLayout,
  }
}

function announceResult(result: RevealResult) {
  winnerGroupIndex = null
  STATUS.setPhase('presenting')
  playReveal()
  bus.emit('lottery-win-reveal', result)
}

async function playResult(result: RevealResult, replay = false): Promise<boolean> {
  const current = { abort: new AbortController(), result }
  presentation = current
  STATUS.setPhase('revealing')
  try {
    playBrake(result.presentation)
    await currentStage().reveal(result, current.abort.signal, replay)
    if (presentation !== current) return true
  } catch {
    if (presentation !== current) return true
    // 结果已经落盘。演出故障只能恢复同一份名单，不能重新抽取。
    try { await currentStage().present(result) } catch { /* 保留历史和重放能力 */ }
    if (presentation !== current) return true
    toast('本轮结果已保存，展示恢复后可重放揭晓')
  }
  presentation = null
  announceResult(result)
  return true
}

// 只检查一次进度与奖池，拒绝原因同时决定轮播应收尾还是交给下一次变形。
function prizeForStart() {
  if (lotteryConfig.isProgressStale()) return '此窗口的进度已过期，请刷新后再抽奖'
  const prize = lotteryConfig.getCurrentPrize()
  if (!prize) return '请选择奖项'
  if (prize.countRemain <= 0) return prize.name + '已经抽取完毕，请选择其他奖项'
  if (!lotteryConfig.cardListRemainAll.length) return '奖池已抽取完毕'
  return prize
}

async function start(): Promise<boolean> {
  if (!STATUS.isWait() && !ownsShowcaseLayout()) return false
  const prize = prizeForStart()
  stopShowcase({ finish: typeof prize === 'string' })
  if (!STATUS.isWait()) return false
  if (typeof prize === 'string') { toast(prize); return false }

  // 在第一次 await 前取得执行权，重复 start 不能叠加准备流程。
  roundPresentation = prize.presentation ?? 'standard'
  STATUS.setPhase('preparing')
  const version = flowVersion
  const abort = new AbortController()
  preparation = abort
  try {
    // 承诺先于旋转完成；结果在 stop 时只生成一次。
    await ensureSeedCommit()
    if (version !== flowVersion) return false
    await currentStage().prepare(abort.signal)
    if (version !== flowVersion) return false
    if (isCountdownEnabled() && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      await playCountdown(3, abort.signal, currentStage().heartbeat)
    }
    if (version !== flowVersion) return false
    await currentStage().spin(abort.signal)
    if (version !== flowVersion) return false
    startSpinTicks()
    STATUS.setPhase('spinning')
    return true
  } catch {
    if (version !== flowVersion) return false
    stopSpinTicks()
    bus.emit('countdown', -1)
    try { await currentStage().stop() } catch { /* 允许重新开始 */ }
    if (version !== flowVersion) return false
    STATUS.setPhase('idle')
    toast('准备未完成，请重试开始抽奖')
    return false
  } finally {
    if (preparation === abort) preparation = null
  }
}

async function stop(): Promise<boolean> {
  if (!isSpinning()) return false
  // 同步加锁并固定结果。任何来源的第二个 stop 都在这里被挡住。
  STATUS.setPhase('revealing')
  stopSpinTicks()
  const version = flowVersion
  const prize = lotteryConfig.getCurrentPrize()
  const stale = lotteryConfig.isProgressStale()
  if (stale || !prize || !prize.countRemain || !lotteryConfig.cardListRemainAll.length) {
    try { await currentStage().stop() } catch { /* 恢复可操作状态 */ }
    if (version !== flowVersion) return false
    STATUS.setPhase('idle')
    toast(stale ? '此窗口的进度已过期，本轮没有抽取，请刷新' : '奖项或奖池不可用，请重新选择')
    return false
  }
  try {
    const winners = getRandomCard(prize)
    lastReveal = {
      prizeId: prize.id,
      prizeName: prize.name,
      prizeImg: prize.img || undefined,
      presentation: roundPresentation,
      winners: winners.map(card => ({ ...card })),
      drawIndex: lotteryConfig.drawLog.length - 1,
    }
    return await playResult(lastReveal)
  } catch {
    if (version !== flowVersion) return false
    try { await currentStage().stop() } catch { /* 避免永久忙碌 */ }
    if (version !== flowVersion) return false
    STATUS.setPhase('idle')
    toast('抽奖未完成，请检查本轮历史记录')
    return false
  }
}

async function skip(): Promise<boolean> {
  const current = presentation
  if (STATUS.getPhase() !== 'revealing' || !current) return false
  // 先撤销所有权，再 abort；旧 Promise 不能重复揭晓或覆盖新阶段。
  presentation = null
  current.abort.abort()
  const version = flowVersion
  try { await currentStage().present(current.result) } catch {
    toast('结果已保存，可重放恢复展示')
  }
  if (version !== flowVersion) return false
  announceResult(current.result)
  return true
}

async function transition(work: () => Promise<void>, keepPresentation = false): Promise<boolean> {
  stopShowcase()
  if (!STATUS.isWait()) return false
  const previous = STATUS.getPhase()
  const version = flowVersion
  STATUS.setPhase('transitioning')
  try {
    await work()
    return version === flowVersion
  } catch {
    if (version === flowVersion) toast('展示调整未完成，请重试')
    return false
  } finally {
    if (version === flowVersion) STATUS.setPhase(keepPresentation && previous === 'presenting' ? 'presenting' : 'idle')
  }
}

async function select(prizeId: string): Promise<boolean> {
  if (!lotteryConfig.getCurrentPrize(prizeId)) return false
  return transition(async () => {
    lastReveal = null
    winnerGroupIndex = null
    lotteryConfig.currentPrize = prizeId
    notifyLotteryChange()
    const version = flowVersion
    const loading = loadSelectedStage()
    if (loading) await loading
    if (version !== flowVersion) return
    await currentStage().idle(getStageAppearance().idleLayout, 1000)
  })
}

async function group(action: 'winnerOverview' | 'winnerNextGroup' | 'winnerPreviousGroup'): Promise<boolean> {
  const result = getLastReveal()
  if (!result || STATUS.getPhase() !== 'presenting') return false
  const max = Math.ceil(result.winners.length / WINNER_GROUP_SIZE) - 1
  const next = action === 'winnerOverview' ? null : action === 'winnerNextGroup'
    ? Math.min(max, (winnerGroupIndex ?? -1) + 1)
    : Math.max(0, (winnerGroupIndex ?? 1) - 1)
  if (next === winnerGroupIndex) return false
  const version = flowVersion
  return transition(async () => {
    await currentStage().group(result, next)
    if (version === flowVersion) winnerGroupIndex = next
  }, true)
}

// 唯一命令入口：接线端不判断阶段，也不调用算法或 3D 操作。
export function dispatchLotteryCommand(command: LotteryCommand): Promise<boolean> {
  switch (command.action) {
    case 'start': return start()
    case 'stop': return stop()
    case 'toggleDraw': return isSpinning() ? stop() : start()
    case 'selectPrize': return select(command.prizeId)
    case 'applyScene': {
      const result = STATUS.getPhase() === 'presenting' ? getLastReveal() : null
      const version = flowVersion
      return transition(async () => {
        await loadSelectedStage()
        if (version !== flowVersion) return
        if (!result) return currentStage().idle(getStageAppearance().idleLayout, 650)
        // 同一轮直接定格在新舞台，保留分组，不重复广播中奖事件或播放音效。
        await currentStage().present(result)
        if (version === flowVersion && winnerGroupIndex !== null) await currentStage().group(result, winnerGroupIndex)
      }, !!result)
    }
    case 'resetView':
      stopShowcase({ finish: true })
      return transition(() => currentStage().reset(), true)
    case 'table': return transition(async () => { await currentStage().idle('table', 1000); winnerGroupIndex = null })
    case 'layout': return transition(async () => { await currentStage().idle(command.layout, 1000); winnerGroupIndex = null })
    case 'skipReveal': return skip()
    case 'replayReveal': {
      const result = getLastReveal()
      stopShowcase({ finish: !result })
      return canReplayReveal() && result ? playResult(result, true) : Promise.resolve(false)
    }
    case 'winnerOverview':
    case 'winnerNextGroup':
    case 'winnerPreviousGroup': return group(command.action)
  }
}

// 兼容组件已有的命名入口，规则全部收敛至 dispatchLotteryCommand。
export const lotteryStart = () => dispatchLotteryCommand({ action: 'start' })
export const lotteryStop = () => dispatchLotteryCommand({ action: 'stop' })
export const toggleDraw = () => dispatchLotteryCommand({ action: 'toggleDraw' })
export const selectPrize = (prizeId: string) => dispatchLotteryCommand({ action: 'selectPrize', prizeId })
export const resetView = () => dispatchLotteryCommand({ action: 'resetView' })
export const tableShow = () => dispatchLotteryCommand({ action: 'table' })
export const showStageLayout = (layout: IdleLayout) => dispatchLotteryCommand({ action: 'layout', layout })

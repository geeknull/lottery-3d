import { currentStage } from '../stage/driver'
import type { IdleLayout } from './stage-appearance'
import STATUS from './lottery-status'
import { bus } from './event-bus'
import { toast } from '../components/feedback'

const SEQUENCE: IdleLayout[] = ['sphere', 'helix', 'grid', 'table']
const TRANSFORM_DURATION = 1500
const STAY_MS = 6000

export interface ShowcaseDeps {
  doTransform: (type: IdleLayout, duration: number) => Promise<void>
  wait: (ms: number) => Promise<void>
}

let active = false
let generation = 0
let layoutOwner: number | null = null
let stayTimer = 0
let cancelWait: (() => void) | null = null

function defaultWait(ms: number): Promise<void> {
  return new Promise<void>(resolve => {
    cancelWait = resolve
    stayTimer = window.setTimeout(() => {
      cancelWait = null
      stayTimer = 0
      resolve()
    }, ms)
  })
}

const defaultDeps: ShowcaseDeps = {
  doTransform: (type, duration) => currentStage().idle(type, duration),
  wait: defaultWait,
}

export function isShowcaseActive(): boolean { return active }
export function ownsShowcaseLayout(): boolean { return layoutOwner !== null }

// 轮播和停止后的归位共享所有权。新命令先终止这里的布局与计时器，
// 被取消 Tween 的 Promise 即使随后 resolve，也不再有权更改抽奖阶段。
// 没有新布局接手时用 finish 将卡片和相机直接送到终点。
export function stopShowcase(options?: { finish: boolean }): void {
  generation++
  const wasActive = active
  active = false
  const ownedLayout = ownsShowcaseLayout()
  layoutOwner = null
  if (stayTimer) clearTimeout(stayTimer)
  stayTimer = 0
  const finishWait = cancelWait
  cancelWait = null
  finishWait?.()
  if (ownedLayout) {
    const stage = currentStage()
    if (options?.finish && stage.finishLayout) stage.finishLayout()
    else stage.cancelLayout?.()
    if (STATUS.getPhase() === 'transitioning') STATUS.setStatusWait()
  }
  if (wasActive) bus.emit('showcase-change')
}

export async function startShowcase(
  deps: ShowcaseDeps = defaultDeps,
  options?: { startAfter?: IdleLayout },
): Promise<void> {
  if (!currentStage().cancelLayout || active || !STATUS.isWait()) return
  const owner = ++generation
  active = true
  bus.emit('showcase-change')
  let step = 0
  try {
    if (options?.startAfter) {
      const idx = SEQUENCE.indexOf(options.startAfter)
      step = idx >= 0 ? (idx + 1) % SEQUENCE.length : 0
      // 开场已在默认形态上时先停留一个周期再切下一个形态，避免刚加载就锁住主按钮。
      await deps.wait(STAY_MS)
      if (!active || generation !== owner) return
    }
    while (active && generation === owner) {
      if (!STATUS.isWait()) break
      layoutOwner = owner
      STATUS.setStatusRun()
      await deps.doTransform(SEQUENCE[step++ % SEQUENCE.length], TRANSFORM_DURATION)
      if (generation !== owner) return
      layoutOwner = null
      if (STATUS.getPhase() !== 'transitioning') return
      STATUS.setStatusWait()
      await deps.wait(STAY_MS)
    }
  } catch {
    if (generation === owner) toast('轮播展示未完成，请重试')
  } finally {
    if (generation === owner) stopShowcase()
  }
}

export async function returnToTable(deps: ShowcaseDeps = defaultDeps): Promise<void> {
  stopShowcase()
  if (!STATUS.isWait()) return
  const owner = ++generation
  layoutOwner = owner
  STATUS.setStatusRun()
  try {
    await deps.doTransform('table', 1000)
  } catch {
    if (generation === owner) toast('平铺展示未完成，请重试')
  } finally {
    if (generation === owner) {
      layoutOwner = null
      if (STATUS.getPhase() === 'transitioning') STATUS.setStatusWait()
    }
  }
}

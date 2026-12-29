// 舞台外观与布局参数：全部即时生效、独立于主题配色与抽奖进度，改动绝不清空已抽结果。
import { isSceneId, toSceneId, type SceneId } from '../stage/catalog'
import { setTableSwayEnabled } from '../3d/idle-orbit'
import { removeStoredItem } from './storage-remove'

export type IdleLayout = 'sphere' | 'helix' | 'grid' | 'table'
export type PrizeDock = 'bottom' | 'left' | 'top'
export type ActionDock = 'bottom' | 'with-prizes'
export type TitleAlign = 'center' | 'left' | 'hidden'
export type BackdropStarsMode = 'auto' | 'on' | 'off'

export interface StageAppearance {
  sceneId: SceneId
  sceneByPrize: Partial<Record<string, SceneId>>
  idleLayout: IdleLayout
  autoShowcase: boolean
  prizeDock: PrizeDock
  actionDock: ActionDock
  titleAlign: TitleAlign
  focusMode: boolean
  idleSway: boolean
  backdropStars: BackdropStarsMode
}

export interface IdleLayoutOption {
  id: IdleLayout
  name: string
  hint: string
}

export const IDLE_LAYOUTS: readonly IdleLayoutOption[] = [
  { id: 'sphere', name: '3D 球体', hint: '开场默认 · 缓慢自转' },
  { id: 'helix', name: '3D 螺旋卷', hint: '环绕立体卷轴' },
  { id: 'grid', name: '立体网格', hint: '多层景深矩阵' },
  { id: 'table', name: '平铺卡片墙', hint: '全员一览 · 可微晃' },
]

export const DEFAULT_STAGE_APPEARANCE: StageAppearance = {
  sceneId: 'corona',
  sceneByPrize: {},
  idleLayout: 'sphere',
  autoShowcase: true,
  prizeDock: 'bottom',
  actionDock: 'bottom',
  titleAlign: 'center',
  focusMode: true,
  idleSway: true,
  backdropStars: 'auto',
}

export const STAGE_APPEARANCE_KEY = '___lottery_appearance___'
const LAYOUTS = new Set<IdleLayout>(['sphere', 'helix', 'grid', 'table'])
const DOCKS = new Set<PrizeDock>(['bottom', 'left', 'top'])
const ACTION_DOCKS = new Set<ActionDock>(['bottom', 'with-prizes'])
const ALIGNS = new Set<TitleAlign>(['center', 'left', 'hidden'])
const STARS_MODES = new Set<BackdropStarsMode>(['auto', 'on', 'off'])

const listeners = new Set<() => void>()
let current: StageAppearance = { ...DEFAULT_STAGE_APPEARANCE }

// 顶部胶囊模式占用顶部中央，自动将居中标题避让至左上，避免重叠。
export function resolveEffectiveTitleAlign(appearance: StageAppearance): TitleAlign {
  if (appearance.prizeDock === 'top' && appearance.titleAlign === 'center') return 'left'
  return appearance.titleAlign
}

// 仅当奖项在左侧时，「随左侧栏」会把抽奖操作栏放到左下角；
// 奖项在底部（并排）或顶部（悬浮）时，操作栏固定落在舞台底部。
export function resolveEffectiveActionDock(appearance: StageAppearance): ActionDock {
  if (appearance.prizeDock === 'left' && appearance.actionDock === 'with-prizes') return 'with-prizes'
  return 'bottom'
}

function normalize(raw: unknown): StageAppearance {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_STAGE_APPEARANCE }
  const obj = raw as Partial<Record<keyof StageAppearance, unknown>>
  const overrides = obj.sceneByPrize
  const sceneByPrize = overrides && typeof overrides === 'object' && !Array.isArray(overrides)
    ? Object.fromEntries(Object.entries(overrides).flatMap(([prize, id]) => toSceneId(id) ? [[prize, toSceneId(id)]] : [])) : {}
  return {
    // 已有设置升级后保留原来的演出和布局。
    sceneId: toSceneId(obj.sceneId) ?? 'original',
    sceneByPrize,
    idleLayout: LAYOUTS.has(obj.idleLayout as IdleLayout) ? (obj.idleLayout as IdleLayout) : DEFAULT_STAGE_APPEARANCE.idleLayout,
    autoShowcase: typeof obj.autoShowcase === 'boolean' ? obj.autoShowcase : DEFAULT_STAGE_APPEARANCE.autoShowcase,
    prizeDock: DOCKS.has(obj.prizeDock as PrizeDock) ? (obj.prizeDock as PrizeDock) : DEFAULT_STAGE_APPEARANCE.prizeDock,
    actionDock: ACTION_DOCKS.has(obj.actionDock as ActionDock) ? (obj.actionDock as ActionDock) : DEFAULT_STAGE_APPEARANCE.actionDock,
    titleAlign: ALIGNS.has(obj.titleAlign as TitleAlign) ? (obj.titleAlign as TitleAlign) : DEFAULT_STAGE_APPEARANCE.titleAlign,
    focusMode: typeof obj.focusMode === 'boolean' ? obj.focusMode : DEFAULT_STAGE_APPEARANCE.focusMode,
    idleSway: typeof obj.idleSway === 'boolean' ? obj.idleSway : DEFAULT_STAGE_APPEARANCE.idleSway,
    backdropStars: STARS_MODES.has(obj.backdropStars as BackdropStarsMode)
      ? (obj.backdropStars as BackdropStarsMode)
      : DEFAULT_STAGE_APPEARANCE.backdropStars,
  }
}

export function loadStageAppearance(): StageAppearance {
  try {
    const raw = localStorage.getItem(STAGE_APPEARANCE_KEY)
    if (!raw) return { ...DEFAULT_STAGE_APPEARANCE }
    return normalize(JSON.parse(raw))
  } catch {
    return { ...DEFAULT_STAGE_APPEARANCE }
  }
}

function applyToDom(appearance: StageAppearance): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.prizeDock = appearance.prizeDock
    document.documentElement.dataset.actionDock = resolveEffectiveActionDock(appearance)
    document.documentElement.dataset.titleAlign = resolveEffectiveTitleAlign(appearance)
    document.documentElement.dataset.focusMode = appearance.focusMode ? 'on' : 'off'
    document.documentElement.dataset.backdropStars = appearance.backdropStars
  }
  setTableSwayEnabled(appearance.idleSway)
}

export function getStageAppearance(): StageAppearance {
  return current
}

export function subscribeStageAppearance(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function applyStageAppearance(next: StageAppearance): StageAppearance {
  current = next
  applyToDom(current)
  listeners.forEach(fn => fn())
  return current
}

export function updateStageAppearance(patch: Partial<StageAppearance>, mode: 'live' | 'reload' = 'live'): StageAppearance {
  const next = normalize({ ...current, ...patch })
  try {
    localStorage.setItem(STAGE_APPEARANCE_KEY, JSON.stringify(next))
  } catch {
    // 外观偏好持久化失败不影响抽奖核心功能
  }
  // 刷新会中断旧舞台发起的场景加载，失败回退可能覆盖刚导入的默认场景。
  return mode === 'reload' ? next : applyStageAppearance(next)
}

// 删除旧偏好，避免下次加载时把空对象当成需要保留经典舞台的旧配置。
export function resetStageAppearance(): boolean {
  const saved = removeStoredItem(STAGE_APPEARANCE_KEY)
  applyStageAppearance({ ...DEFAULT_STAGE_APPEARANCE, sceneByPrize: {} })
  return saved
}

export function initStageAppearance(): StageAppearance {
  current = loadStageAppearance()
  applyToDom(current)
  return current
}

export function sceneForPrize(prizeId?: string | null, prefs = current): SceneId {
  const id = prizeId && prefs.sceneByPrize?.[prizeId]
  return isSceneId(id) ? id : prefs.sceneId
}

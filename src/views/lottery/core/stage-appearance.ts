// 舞台外观与布局参数：全部即时生效、独立于主题配色与抽奖进度，改动绝不清空已抽结果。
import { setTableSwayEnabled } from '../3d/idle-orbit'

export type PrizeDock = 'bottom' | 'left' | 'top'
export type TitleAlign = 'center' | 'left' | 'hidden'

export interface StageAppearance {
  prizeDock: PrizeDock
  titleAlign: TitleAlign
  focusMode: boolean
  idleSway: boolean
}

export interface StagePreset {
  id: 'gala' | 'studio' | 'cinema' | 'classic'
  name: string
  description: string
  appearance: StageAppearance
}

export const DEFAULT_STAGE_APPEARANCE: StageAppearance = {
  prizeDock: 'bottom',
  titleAlign: 'center',
  focusMode: true,
  idleSway: true,
}

// 布局预设只调整舞台结构与演出偏好，不覆盖用户当前选择的主题配色。
export const STAGE_PRESETS: readonly StagePreset[] = [
  {
    id: 'gala',
    name: '居中大屏',
    description: '底部横排奖项 · 居中标题 · 专注与微晃',
    appearance: { prizeDock: 'bottom', titleAlign: 'center', focusMode: true, idleSway: true },
  },
  {
    id: 'studio',
    name: '演播厅',
    description: '左侧竖排奖项 · 左上标题 · 专注与微晃',
    appearance: { prizeDock: 'left', titleAlign: 'left', focusMode: true, idleSway: true },
  },
  {
    id: 'cinema',
    name: '极简大屏',
    description: '顶部悬浮胶囊 · 左上标题 · 极致屏占比',
    appearance: { prizeDock: 'top', titleAlign: 'left', focusMode: true, idleSway: true },
  },
  {
    id: 'classic',
    name: '经典布局',
    description: '左侧竖排奖项 · 居中标题 · 静态无淡隐',
    appearance: { prizeDock: 'left', titleAlign: 'center', focusMode: false, idleSway: false },
  },
]

const STORAGE_KEY = '___lottery_appearance___'
const DOCKS = new Set<PrizeDock>(['bottom', 'left', 'top'])
const ALIGNS = new Set<TitleAlign>(['center', 'left', 'hidden'])

const listeners = new Set<() => void>()
let current: StageAppearance = DEFAULT_STAGE_APPEARANCE

// 顶部胶囊模式占用顶部中央，自动将居中标题避让至左上，避免重叠。
export function resolveEffectiveTitleAlign(appearance: StageAppearance): TitleAlign {
  if (appearance.prizeDock === 'top' && appearance.titleAlign === 'center') return 'left'
  return appearance.titleAlign
}

function normalize(raw: unknown): StageAppearance {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_STAGE_APPEARANCE }
  const obj = raw as Partial<Record<keyof StageAppearance, unknown>>
  return {
    prizeDock: DOCKS.has(obj.prizeDock as PrizeDock) ? (obj.prizeDock as PrizeDock) : DEFAULT_STAGE_APPEARANCE.prizeDock,
    titleAlign: ALIGNS.has(obj.titleAlign as TitleAlign) ? (obj.titleAlign as TitleAlign) : DEFAULT_STAGE_APPEARANCE.titleAlign,
    focusMode: typeof obj.focusMode === 'boolean' ? obj.focusMode : DEFAULT_STAGE_APPEARANCE.focusMode,
    idleSway: typeof obj.idleSway === 'boolean' ? obj.idleSway : DEFAULT_STAGE_APPEARANCE.idleSway,
  }
}

export function loadStageAppearance(): StageAppearance {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULT_STAGE_APPEARANCE }
    return normalize(JSON.parse(raw))
  } catch {
    return { ...DEFAULT_STAGE_APPEARANCE }
  }
}

function applyToDom(appearance: StageAppearance): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.prizeDock = appearance.prizeDock
    document.documentElement.dataset.titleAlign = resolveEffectiveTitleAlign(appearance)
    document.documentElement.dataset.focusMode = appearance.focusMode ? 'on' : 'off'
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

export function updateStageAppearance(patch: Partial<StageAppearance>): StageAppearance {
  current = normalize({ ...current, ...patch })
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current))
  } catch {
    // 外观偏好持久化失败不影响抽奖核心功能
  }
  applyToDom(current)
  listeners.forEach(fn => fn())
  return current
}

export function applyStagePreset(presetId: StagePreset['id']): StagePreset | null {
  const preset = STAGE_PRESETS.find(item => item.id === presetId)
  if (!preset) return null
  updateStageAppearance(preset.appearance)
  return preset
}

export function initStageAppearance(): StageAppearance {
  current = loadStageAppearance()
  applyToDom(current)
  return current
}

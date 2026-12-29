import type { SceneId } from '../stage/catalog'
import { PREPARE_MS } from './heartbeat-timing'

// 保留已发布的 ID，旧活动文件夹和人工选择的曲风仍可加载。
export const MUSIC_PRESETS = [
  { id: 'auto', name: '跟随舞台', desc: '切换舞台时自动选曲' },
  { id: 'game-show', name: '临界心跳', desc: '低频心跳，倒数加速后骤停' },
  { id: 'neon-party', name: '全场沸腾', desc: '现场齐拍，电子低音爆发' },
  { id: 'neo-chinese', name: '山河鼓鸣', desc: '清弦入场，鼓阵层层推进' },
  { id: 'gala', name: '鎏金序曲', desc: '低弦追逐，铜管奏响礼赞' },
  { id: 'film', name: '时光快门', desc: '复古琴声，卷片声渐快' },
] as const

export type MusicPresetId = typeof MUSIC_PRESETS[number]['id']
export type ScoreId = Exclude<MusicPresetId, 'auto'>
export const DEFAULT_MUSIC_PRESET: MusicPresetId = 'auto'

export function isMusicPresetId(value: string | null | undefined): value is MusicPresetId {
  return MUSIC_PRESETS.some(p => p.id === value)
}

export const sceneMusic: Record<SceneId, ScoreId> = {
  corona: 'game-show', original: 'game-show', evolution: 'game-show',
  'double-helix': 'neon-party', corridor: 'neon-party', fireworks: 'neon-party',
  landscape: 'neo-chinese', lantern: 'neo-chinese',
  mobius: 'gala',
  newspaper: 'film', departures: 'film',
  'neon-street': 'neon-party', capsule: 'neon-party',
}

export function prepareMs(id: ScoreId) {
  return id === 'game-show' ? PREPARE_MS : 800
}

export function musicName(id: MusicPresetId) {
  return MUSIC_PRESETS.find(p => p.id === id)!.name
}

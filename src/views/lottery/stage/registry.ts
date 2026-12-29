import type { ScenePainter } from './art'
import type { CardSceneId, SceneId } from './catalog'

type PaintedSceneId = Exclude<SceneId, CardSceneId>

// 只加载选中的舞台。生产离线包仍预缓存所有分块。
const painters = {
  corona: () => import('../scenes/corona'),
  mobius: () => import('../scenes/theatre'),
  lantern: () => import('../scenes/lantern'),
  landscape: () => import('../scenes/landscape'),
  corridor: () => import('../scenes/corridor'),
  newspaper: () => import('../scenes/newspaper'),
  fireworks: () => import('../scenes/fireworks'),
  'double-helix': () => import('../scenes/concert'),
  departures: () => import('../scenes/departures'),
  'neon-street': () => import('../scenes/neon-street'),
  capsule: () => import('../scenes/capsule'),
} satisfies Record<PaintedSceneId, () => Promise<{ default: ScenePainter }>>

export async function loadPainter(id: PaintedSceneId): Promise<ScenePainter> {
  return (await painters[id]()).default
}

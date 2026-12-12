import type { ScenePainter } from './art'
import type { CardSceneId, SceneId } from './catalog'

type PaintedSceneId = Exclude<SceneId, CardSceneId>

// 只加载选中的舞台。生产离线包仍预缓存所有分块。
const painters = {
  corona: () => import('../scenes/corona'),
  mobius: () => import('../scenes/mobius'),
  lantern: () => import('../scenes/lantern'),
  landscape: () => import('../scenes/landscape'),
  corridor: () => import('../scenes/corridor'),
  newspaper: () => import('../scenes/newspaper'),
  'photo-wall': () => import('../scenes/photo-wall'),
  fireworks: () => import('../scenes/fireworks'),
  'double-helix': () => import('../scenes/double-helix'),
  'golden-fan': () => import('../scenes/golden-fan'),
} satisfies Record<PaintedSceneId, () => Promise<{ default: ScenePainter }>>

export async function loadPainter(id: PaintedSceneId): Promise<ScenePainter> {
  return (await painters[id]()).default
}

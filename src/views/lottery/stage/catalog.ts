// 固定 ID 用于外观偏好和导入包，显示名只用于界面。
export const SCENES = [
  { id: 'corona', name: '恒星日冕' },
  { id: 'evolution', name: '星光名片' },
  { id: 'mobius', name: '剧院启幕' },
  { id: 'lantern', name: '万家灯火' },
  { id: 'landscape', name: '千里江山' },
  { id: 'corridor', name: '无限光廊' },
  { id: 'newspaper', name: '头版时刻' },
  { id: 'fireworks', name: '海港焰火' },
  { id: 'double-helix', name: '万人现场' },
  { id: 'departures', name: '登机时刻' },
  { id: 'neon-street', name: '霓虹夜街' },
  { id: 'capsule', name: '幸运扭蛋' },
  { id: 'original', name: '经典' },
] as const

export type SceneId = typeof SCENES[number]['id']
export type CardSceneId = 'original' | 'evolution'

// 两套姓名卡舞台共用 CSS3D 布局、镜头和揭晓流程。
export function isCardScene(id: SceneId | undefined): id is CardSceneId {
  return id === 'original' || id === 'evolution'
}

export function isSceneId(value: unknown): value is SceneId {
  return SCENES.some(scene => scene.id === value)
}

// 旧外观偏好和旧活动文件夹里仍有已下架的舞台，读到时换成最接近的现有舞台。
const RETIRED = new Map<unknown, SceneId>([
  ['photo-wall', 'evolution'],
  ['golden-fan', 'mobius'],
])

export function toSceneId(value: unknown): SceneId | undefined {
  return isSceneId(value) ? value : RETIRED.get(value)
}

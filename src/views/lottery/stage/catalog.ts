// 固定 ID 用于外观偏好和导入包，显示名只用于界面。
export const SCENES = [
  { id: 'corona', name: '恒星日冕' },
  { id: 'evolution', name: '经典进化版' },
  { id: 'mobius', name: '莫比乌斯环' },
  { id: 'lantern', name: '万家灯火' },
  { id: 'landscape', name: '千里江山' },
  { id: 'corridor', name: '无限光廊' },
  { id: 'newspaper', name: '头版时刻' },
  { id: 'photo-wall', name: '全员合影' },
  { id: 'fireworks', name: '海港焰火' },
  { id: 'double-helix', name: '声浪双螺旋' },
  { id: 'golden-fan', name: '金扇' },
  { id: 'original', name: '原版' },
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

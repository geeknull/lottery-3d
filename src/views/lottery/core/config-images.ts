// 配置与图片仓的桥接：保存时把奖品图与员工头像的 dataURL 移进 IndexedDB（配置只留 idb: 引用），
// 导出自包含时再还原成 dataURL，启动后把运行时的引用 hydrate 成可显示的图片。
import lotteryConfig from './lottery-config'
import { notifyLotteryChange } from './lottery-store'
import { putManyImages, getManyImages, isImageRef } from './image-store'
import { loadUserConfig, normalizeRoster } from './config-store'
import type { UserLotteryConfig, PrizeConfig, RosterEntry } from './config-store'
import { DEFAULT_AVATAR_STYLE, generateAvatarFor, resolveStyle } from './avatar-styles'

function isDataUrl(s: string | undefined): s is string {
  return typeof s === 'string' && s.startsWith('data:')
}

// 收集配置中所有仍在使用的 IndexedDB 图片引用（奖品图 + 员工头像），供导出与垃圾回收共用。
export function collectConfigImageRefs(cfg: UserLotteryConfig): string[] {
  const refs = new Set<string>()
  for (const prize of cfg.prizes) {
    if (isImageRef(prize.img)) refs.add(prize.img)
  }
  for (const entry of normalizeRoster(cfg.roster)) {
    if (isImageRef(entry.avatar)) refs.add(entry.avatar)
  }
  return [...refs]
}

// 保存/导入前：将奖品图与员工头像的 dataURL 单事务批量存入 IndexedDB，替换为 idb: 引用（http URL / 已是引用 / 空 不动）。
export async function persistConfigImages(cfg: UserLotteryConfig): Promise<UserLotteryConfig> {
  const uniqueDataUrls: string[] = []
  const seen = new Set<string>()
  const register = (url: string | undefined) => {
    if (isDataUrl(url) && !seen.has(url)) {
      seen.add(url)
      uniqueDataUrls.push(url)
    }
  }

  for (const prize of cfg.prizes) register(prize.img)
  for (const entry of cfg.roster) {
    if (typeof entry !== 'string') register(entry.avatar)
  }

  if (uniqueDataUrls.length === 0) return cfg

  const refs = await putManyImages(uniqueDataUrls)
  const urlToRef = new Map<string, string>()
  uniqueDataUrls.forEach((url, i) => urlToRef.set(url, refs[i]))

  const prizes: PrizeConfig[] = cfg.prizes.map(p => (
    isDataUrl(p.img) ? { ...p, img: urlToRef.get(p.img)! } : p
  ))
  const roster: (string | RosterEntry)[] = cfg.roster.map(entry => {
    if (typeof entry === 'string' || !isDataUrl(entry.avatar)) return entry
    return { ...entry, avatar: urlToRef.get(entry.avatar)! }
  })
  return { ...cfg, prizes, roster }
}

// 导出自包含：把奖品图与员工头像的 idb: 引用还原成 dataURL inline 进配置（可移植，能发给他人）
export async function inlineConfigImages(cfg: UserLotteryConfig): Promise<UserLotteryConfig> {
  const refs = collectConfigImageRefs(cfg)
  if (refs.length === 0) {
    return cfg
  }
  const map = await getManyImages(refs)
  const prizes = cfg.prizes.map(p => (
    isImageRef(p.img) ? { ...p, img: map.get(p.img) } : p
  ))
  const roster = cfg.roster.map(entry => {
    if (typeof entry === 'string' || !isImageRef(entry.avatar)) return entry
    const resolved = map.get(entry.avatar)
    if (resolved) return { ...entry, avatar: resolved }
    const { avatar: _missing, ...rest } = entry
    return rest.employeeId || rest.department ? rest : rest.name
  })
  return { ...cfg, prizes, roster }
}

// 运行时 hydrate：把 prizeList[].img 与 cardList[].avatar 的 idb 引用补成可显示图片并通知重渲染。
// 头像缺失或 IndexedDB 不可用时优雅回退为内置生成头像，避免 3D 舞台出现裂图。
export async function hydrateLotteryImages(): Promise<void> {
  const prizeRefs = lotteryConfig.prizeList.map(p => p.img).filter(isImageRef)
  const avatarRefs = lotteryConfig.cardList.map(c => c.avatar).filter(isImageRef)
  const allRefs = [...new Set([...prizeRefs, ...avatarRefs])]
  if (allRefs.length === 0) {
    return void 0
  }
  let map: Map<string, string>
  try {
    map = await getManyImages(allRefs)
  } catch {
    map = new Map() // IndexedDB 不可用：奖品图降级无图，头像降级为内置生成款
  }

  let changed = false
  lotteryConfig.prizeList.forEach(p => {
    if (isImageRef(p.img)) {
      p.img = map.get(p.img) ?? ''
      changed = true
    }
  })

  if (avatarRefs.length > 0) {
    const userConfig = loadUserConfig()
    const style = resolveStyle(
      userConfig?.avatarStyle ?? DEFAULT_AVATAR_STYLE,
      lotteryConfig.cardList.length,
      userConfig?.avatarAutoDowngrade ?? false,
    )
    lotteryConfig.cardList.forEach(card => {
      if (isImageRef(card.avatar)) {
        card.avatar = map.get(card.avatar) ?? generateAvatarFor(card.name, style)
        changed = true
      }
    })
  }

  if (changed) {
    notifyLotteryChange()
  }
}

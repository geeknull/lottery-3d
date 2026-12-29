// 头像风格注册表：把"生成款头像"抽象成可选风格，供配置面板选择、buildCards 生成。
import { createAvatar } from '@dicebear/core'
import { funEmoji, bottts } from '@dicebear/collection'
import { avatarInitial, generateAvatar as letterAvatar, hashCode, rememberLetter } from './avatar'

export interface AvatarStyle {
  id: string
  label: string
  heavy: boolean               // 是否重（触发大名单提示/降级）
  generate: (name: string) => string  // → data URI
}

export const DEFAULT_AVATAR_STYLE = 'letter-rich'
export const LIGHT_FALLBACK_STYLE = 'letter-rich'
export const AVATAR_HEAVY_WARN = 500

// 沉稳高质感色对（低眩光、与深空/红金/紫金舞台都协调）
const RICH_GRADIENTS: readonly [string, string][] = [
  ['#155e75', '#0c2d42'],
  ['#1d4ed8', '#172554'],
  ['#0f766e', '#0d3638'],
  ['#5b21b6', '#2a105a'],
  ['#881337', '#450819'],
  ['#9a3412', '#431407'],
  ['#0369a1', '#0c2d48'],
  ['#4338ca', '#1e1b4b'],
  ['#7c2d12', '#3a1408'],
  ['#334155', '#172030'],
  ['#6d28d9', '#2e1054'],
  ['#115e59', '#0a3332'],
]

// 零依赖「渐变首字」：按名字 seed 出宝石色调渐变底 + 细腻内环与微光 + 首字
function richAvatar(name: string): string {
  const h = hashCode(name)
  const [c1, c2] = RICH_GRADIENTS[h % RICH_GRADIENTS.length]
  const ang = 115 + ((h >>> 4) % 50)
  const ch = avatarInitial(name)
  const id = 'g' + h.toString(36)
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">` +
    `<defs><linearGradient id="${id}" gradientTransform="rotate(${ang} .5 .5)">` +
    `<stop offset="0" stop-color="${c1}"/>` +
    `<stop offset="1" stop-color="${c2}"/></linearGradient></defs>` +
    `<rect width="100" height="100" fill="url(#${id})"/>` +
    `<circle cx="78" cy="20" r="30" fill="rgba(255,255,255,0.09)"/>` +
    `<circle cx="50" cy="50" r="44" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="1.5"/>` +
    `<text x="50" y="53" text-anchor="middle" dominant-baseline="central" ` +
    `font-family="PingFang SC, Microsoft YaHei, sans-serif" font-size="44" font-weight="600" ` +
    `fill="rgba(255,255,255,0.95)">${ch}</text></svg>`
  // 与上面的 SVG 同一构图：右上微光、细内环、斜向渐变。SVG 的 0° 朝右，CSS 的 0° 朝上，相差 90°。
  const background =
    'radial-gradient(circle at 78% 20%, #ffffff17 0 30%, #fff0 30.6%),' +
    'radial-gradient(closest-side, #fff0 86.2%, #ffffff29 87% 89%, #fff0 89.8%),' +
    `linear-gradient(${ang + 90}deg, ${c1}, ${c2})`
  return rememberLetter('data:image/svg+xml;utf8,' + encodeURIComponent(svg), name, background)
}

export const AVATAR_STYLES: AvatarStyle[] = [
  { id: 'letter-rich', label: '渐变首字', heavy: false, generate: richAvatar },
  { id: 'fun-emoji', label: '表情', heavy: false, generate: n => createAvatar(funEmoji, { seed: n, size: 96 }).toDataUri() },
  { id: 'letter', label: '纯色首字', heavy: false, generate: letterAvatar },
  { id: 'bottts', label: '机器人', heavy: true, generate: n => createAvatar(bottts, { seed: n, size: 96 }).toDataUri() },
]

const byId = new Map(AVATAR_STYLES.map(s => [s.id, s]))
function styleOf(id: string): AvatarStyle {
  return byId.get(id) ?? byId.get(DEFAULT_AVATAR_STYLE)!
}

// 生成头像；风格生成出错时回纯色首字，再出错就用问号头像，永不抛。
export function generateAvatarFor(name: string, styleId: string = DEFAULT_AVATAR_STYLE): string {
  try {
    return styleOf(styleId).generate(name)
  } catch {
    try {
      return letterAvatar(name)
    } catch {
      return letterAvatar('?')
    }
  }
}

// 生效风格：开了自动降级 + 重风格 + 名单超阈值 → 降级为轻量；否则原样。非法 id → 默认。
export function resolveStyle(styleId: string, rosterSize: number, autoDowngrade: boolean): string {
  const s = styleOf(styleId)
  if (autoDowngrade && s.heavy && rosterSize > AVATAR_HEAVY_WARN) return LIGHT_FALLBACK_STYLE
  return s.id
}

import type { HeartbeatStep } from '../core/heartbeat-timing'

// 绘图在 1600 × 900 的舞台坐标中进行，宿主负责实际分辨率、缩放、时钟和清理。
export interface Person {
  readonly id: string
  readonly name: string
  readonly label: string
  readonly avatar: string
}
export interface Frame {
  readonly phase: 'idle' | 'spinning' | 'revealing' | 'presenting'
  readonly elapsed: number // 本场景累计动态毫秒，跨阶段连续，静态模式固定
  readonly spin: number // 待机 0，开始后平滑加速到 1，揭晓后保持 1
  readonly reveal: number // 揭晓前 0，揭晓进度 0..1，定格 1
  // 只在参与心跳倒数的本轮提供。滚动和刹停沿用同一时钟，不再显示数字。
  readonly heartbeat?: { cue: HeartbeatStep | null; ageMs: number; totalMs: number }
  readonly title: string // 当前奖项名
  readonly gift: string // 奖项描述，可空
  readonly event: string // 活动标题
  readonly count: number // 开抽人数，揭晓及定格时为本次显示人数
  readonly person: (i: number) => Person // 自动循环，动态展示名单
  readonly population: number
  readonly winners: readonly Person[] // 开奖前为空，开奖后为本次展示完整名单或当前组
  readonly compact: boolean
  readonly low: boolean
  readonly reduced: boolean
}

type Paint = string | CanvasGradient | CanvasPattern
export interface Art {
  c: CanvasRenderingContext2D
  alpha(a: number, draw: () => void): void
  dot(x: number, y: number, r: number, fill: Paint): void
  line(x: number, y: number, xx: number, yy: number, col: Paint, w?: number): void
  glow(x: number, y: number, rx: number, ry: number, col: string, a: number): void
  star(x: number, y: number, r: number, a?: number): void
  grad(x: number, y: number, u: number, v: number, stops: [number, string][]): CanvasGradient
  lettering(str: string, x: number, y: number, size: number, color: Paint, face?: string, weight?: number, gap?: number, align?: CanvasTextAlign, maxWidth?: number): void
  // 在主画布上用逻辑坐标绘制一次，后续按键复用透明离屏图。仅用于与名单、时钟无关的背景。
  layer(key: string, draw: () => void): void
  avatar(person: Person): HTMLImageElement | null
}
export interface ScenePainter {
  (art: Art): (frame: Frame) => void
  readonly supportsHeartbeat?: boolean
}

export const W = 1600, H = 900, pi = Math.PI, tau = 2 * pi
export const serif = '"Songti SC","STSong","Noto Serif CJK SC",serif'
export const sans = '"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif'
export const clamp = (t: number) => Math.min(1, Math.max(0, t))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export function step(a: number, b: number, x: number) {
  const u = clamp((x - a) / (b - a))
  return u * u * (3 - 2 * u)
}
// 纯视觉噪声，不读取抽奖随机流。
export function rand(i: number) {
  const n = Math.sin(i * 152.6 + 4.8) * 24831.593
  return n - Math.floor(n)
}

// 画面中心为原点、一个间距为单位，最后一行单独居中。
export function places(count: number, i: number) {
  const rows = Math.ceil(count / 5)
  const cols = Math.ceil(count / rows)
  const row = Math.floor(i / cols)
  const width = Math.min(cols, count - row * cols)
  return { x: i % cols - (width - 1) / 2, y: row - (rows - 1) / 2, rows, cols }
}

export function prizeLine({ title, gift }: Frame) {
  return gift ? title + '  ·  ' + gift : title
}

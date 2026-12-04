// PWA 更新状态机：
// - 普通更新（release-notes.json 中 breaking !== true）：后台静默激活新 SW，不弹窗、不强刷当前页；
//   用户下次刷新或重开页面时自动进入最新版，绝不打断正在进行的抽奖、音乐或双屏连接。
// - 破坏性更新（breaking === true）：不自动激活，保留新 SW 在 waiting 状态并弹出提示横幅，
//   由用户择机确认后再激活并重载页面。
// - 若检测期间断网导致无法读取 release-notes.json：保持现状，既不盲目激活也不打扰用户。

type Listener = (needRefresh: boolean) => void

export interface ReleaseNotesMeta {
  breaking: boolean
  notes: string[]
}

let needRefresh = false
let reloadOnControl = false
let updateSWFn: ((reloadPage?: boolean) => Promise<void>) | null = null
let reloadPageFn: () => void = () => window.location.reload()
const listeners = new Set<Listener>()

const CHECK_INTERVAL = 5 * 60 * 1000 // 每 5 分钟后台检查一次新版

export function getNeedRefresh(): boolean {
  return needRefresh
}

export function subscribeUpdate(l: Listener): () => void {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

// 仅在发现破坏性更新（需用户确认）时置位并通知横幅显示
export function markNeedRefresh(): void {
  needRefresh = true
  listeners.forEach(l => l(true))
}

// 注入真正的 updateSW / reload 函数（init 与测试共用）
export function _setUpdateSW(fn: (reloadPage?: boolean) => Promise<void>): void {
  updateSWFn = fn
}

export function _setReloadPage(fn: () => void): void {
  reloadPageFn = fn
}

// 拉取服务端最新 release-notes.json（不在 PWA 预缓存里，no-store 保证实时）。
// 网络异常或非 2xx 返回 null，调用方据此保守保持现状。
export async function fetchReleaseNotesMeta(): Promise<ReleaseNotesMeta | null> {
  try {
    const res = await fetch(import.meta.env.BASE_URL + 'release-notes.json', { cache: 'no-store' })
    if (!res.ok) return null
    const data = await res.json()
    const notes = Array.isArray(data?.notes)
      ? data.notes.filter((n: unknown): n is string => typeof n === 'string')
      : []
    return { breaking: data?.breaking === true, notes }
  } catch {
    return null
  }
}

// SW 发现新版本进入 waiting 时的分流入口：
// - breaking === true：停在 waiting 并弹出确认横幅；
// - breaking === false：静默激活新 SW（不重载当前页），下次刷新或打开自动生效；
// - 读取失败（如离线）：静默跳过，避免离线误激活破坏性版本或误弹提示。
export async function handleNeedRefresh(): Promise<'breaking' | 'silent' | 'skipped'> {
  const meta = await fetchReleaseNotesMeta()
  if (!meta) return 'skipped'
  if (meta.breaking) {
    markNeedRefresh()
    return 'breaking'
  }
  reloadOnControl = false
  await updateSWFn?.(false)
  return 'silent'
}

// workbox-window 检测到新 SW 接管当前页时调用：只有用户主动点过「更新」才重载页面
export function handleControllerReload(): void {
  if (!reloadOnControl) return
  reloadOnControl = false
  reloadPageFn()
}

// 用户点击「立即更新 / 仍要更新」：允许接管后重载，再激活等待中的新 SW
export function applyUpdate(): void {
  reloadOnControl = true
  void updateSWFn?.(true)
}

// 注册 SW：发现新版按 breaking 标志自动静默升级或弹窗确认，并周期性后台检查更新
export async function initPwaUpdate(): Promise<void> {
  const { registerSW } = await import('virtual:pwa-register')
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      void handleNeedRefresh()
    },
    onNeedReload() {
      handleControllerReload()
    },
    onRegisteredSW(_swUrl, registration) {
      if (registration) {
        setInterval(() => {
          void registration.update()
        }, CHECK_INTERVAL)
      }
    },
  })
  _setUpdateSW(updateSW)
}

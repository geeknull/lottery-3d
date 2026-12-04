import { describe, it, expect, beforeEach, vi } from 'vitest'

// 每个用例拿一份全新的模块单例
async function fresh() {
  vi.resetModules()
  return await import('./pwa-update')
}

let m: typeof import('./pwa-update')

beforeEach(async () => {
  vi.restoreAllMocks()
  m = await fresh()
})

function mockReleaseNotes(body: unknown, ok = true) {
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok,
    json: async () => body,
  })))
}

describe('PWA 更新状态机', () => {
  it('初始未发现需要确认的新版', () => {
    expect(m.getNeedRefresh()).toBe(false)
  })

  it('markNeedRefresh 置位并通知订阅者', () => {
    const cb = vi.fn()
    m.subscribeUpdate(cb)
    m.markNeedRefresh()
    expect(m.getNeedRefresh()).toBe(true)
    expect(cb).toHaveBeenCalledWith(true)
  })

  it('取消订阅后不再收到通知', () => {
    const cb = vi.fn()
    const off = m.subscribeUpdate(cb)
    off()
    m.markNeedRefresh()
    expect(cb).not.toHaveBeenCalled()
  })

  it('普通更新（breaking: false）：静默激活新 SW、不弹窗且不重载当前页', async () => {
    mockReleaseNotes({ version: '10', build: 'abc', breaking: false, notes: ['优化体验'] })
    const sw = vi.fn(async () => {})
    const reload = vi.fn()
    m._setUpdateSW(sw)
    m._setReloadPage(reload)

    const mode = await m.handleNeedRefresh()
    expect(mode).toBe('silent')
    expect(m.getNeedRefresh()).toBe(false)
    expect(sw).toHaveBeenCalledWith(false)
    // 即使随后触发 controlling/onNeedReload，也不得强刷当前页
    m.handleControllerReload()
    expect(reload).not.toHaveBeenCalled()
  })

  it('破坏性更新（breaking: true）：不自动激活，置位弹窗等待用户确认', async () => {
    mockReleaseNotes({ version: '11', build: 'def', breaking: true, notes: ['feat!: 存储格式调整'] })
    const sw = vi.fn(async () => {})
    const reload = vi.fn()
    const cb = vi.fn()
    m._setUpdateSW(sw)
    m._setReloadPage(reload)
    m.subscribeUpdate(cb)

    const mode = await m.handleNeedRefresh()
    expect(mode).toBe('breaking')
    expect(m.getNeedRefresh()).toBe(true)
    expect(cb).toHaveBeenCalledWith(true)
    expect(sw).not.toHaveBeenCalled()

    // 用户点击确认后，才激活并允许接管重载
    m.applyUpdate()
    expect(sw).toHaveBeenCalledWith(true)
    m.handleControllerReload()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('离线或拉取 release-notes.json 失败时保守跳过：既不激活也不弹窗', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
    const sw = vi.fn(async () => {})
    m._setUpdateSW(sw)

    const mode = await m.handleNeedRefresh()
    expect(mode).toBe('skipped')
    expect(m.getNeedRefresh()).toBe(false)
    expect(sw).not.toHaveBeenCalled()
  })

  it('SW 尚未注册时 applyUpdate 不抛', () => {
    expect(() => m.applyUpdate()).not.toThrow()
  })
})

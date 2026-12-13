import { describe, expect, it, vi } from 'vitest'
import { browserStorageEnvironment, checkDualScreen, checkImages, checkOffline, checkStorage, collectConfiguredImages } from './preflight'

describe('preflight evidence', () => {
  it('reports storage readiness from write, persistence, quota and size evidence', () => {
    const base = { writable: true, persisted: true, usage: 1_000_000, quota: 100_000_000, localChars: 20_000 }
    expect(checkStorage(base, false).state).toBe('ready')
    expect(checkStorage({ ...base, writable: false }, false).state).toBe('failed')
    expect(checkStorage({ ...base, persisted: false }, false).detail).toContain('申请持久保存')
    expect(checkStorage({ ...base, persisted: null }, false).detail).toContain('无法确认')
    expect(checkStorage({ ...base, usage: 90_000_000 }, false).state).toBe('attention')
    expect(checkStorage({ ...base, localChars: 4_500_000 }, false).detail).toContain('导出')
    expect(checkStorage(base, true).detail).toContain('彩排')
  })
  it('checks unique configured images, including unresolved IndexedDB references', () => {
    expect(collectConfiguredImages({ version: 1, headerTitle: '场', prizes: [{ name: '奖', count: 1, everyTimeGet: 1, img: 'idb:missing' }], roster: [{ name: '甲', avatar: 'https://a.test/a.png' }, { name: '乙', avatar: 'https://a.test/a.png' }] })).toEqual(['idb:missing', 'https://a.test/a.png'])
  })
  it('reports missing stored images and failed external images', async () => {
    const load = vi.fn(async () => false)
    const result = await checkImages(['idb:missing', 'https://a.test/broken'], { resolve: async () => new Map(), load })
    expect(result.state).toBe('failed')
    expect(result.detail).toContain('2 / 2')
    expect(load).toHaveBeenCalledTimes(1)
  })
  it('does not mistake service-worker registration for full offline readiness', async () => {
    const result = await checkOffline({ controlled: true, cacheAvailable: true, entryUrl: '/index.html', assetUrls: ['/app.js'], imageUrls: [], cached: async url => url !== '/app.js' })
    expect(result.state).toBe('attention')
    expect(result.detail).toContain('1 个未发现')
  })
  it('reports network image dependency despite cached app shell', async () => {
    const result = await checkOffline({ controlled: true, cacheAvailable: true, entryUrl: '/index.html', assetUrls: ['/app.js'], imageUrls: ['idb:photo', 'https://a.test/photo'], cached: async url => !url.startsWith('https:') })
    expect(result.state).toBe('attention')
    expect(result.detail).toContain('1 张链接图片')
  })
  it('reports cached resources only when all required entries exist', async () => {
    const result = await checkOffline({ controlled: true, cacheAvailable: true, entryUrl: '/index.html', assetUrls: ['/app.js'], imageUrls: ['idb:photo'], cached: async () => true })
    expect(result.state).toBe('ready')
    expect(result.detail).toContain('2 个')
  })
  it('returns actionable uncertainty when cache access fails', async () => {
    const result = await checkOffline({ controlled: true, cacheAvailable: true, entryUrl: '/index.html', assetUrls: [], imageUrls: [], cached: async () => { throw new Error('denied') } })
    expect(result.state).toBe('attention')
  })
  it('distinguishes connected, unsupported and isolated rehearsal screens', () => {
    expect(checkDualScreen(true, true, false).state).toBe('ready')
    expect(checkDualScreen(true, false, false).state).toBe('attention')
    expect(checkDualScreen(false, false, false).detail).toContain('不支持')
    expect(checkDualScreen(true, true, true).detail).toContain('隔离')
  })
})

it('现场检查仅计入配置、进度和未恢复的旧进度备份', async () => {
  localStorage.clear()
  try {
    localStorage.setItem('___lottery___', 'a'.repeat(10))
    localStorage.setItem('___lottery_config___', 'b'.repeat(20))
    localStorage.setItem('___lottery_rejected___', 'c'.repeat(30))
    localStorage.setItem('___unrelated___', 'd'.repeat(1000))
    expect((await browserStorageEnvironment()).localChars).toBe(60)
  } finally {
    localStorage.clear()
  }
})

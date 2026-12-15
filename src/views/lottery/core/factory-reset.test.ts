import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const activity = JSON.stringify({
  version: 1, headerTitle: '年会', roster: ['甲', '乙'],
  prizes: [{ name: '大奖', count: 1, everyTimeGet: 1 }],
})

beforeEach(() => {
  vi.resetModules()
  localStorage.clear()
  localStorage.setItem('___lottery_config___', activity)
  localStorage.setItem('___lottery_theme___', 'festive')
})

afterEach(() => {
  vi.restoreAllMocks()
  window.history.replaceState({}, '', '/')
})

it('彩排不能执行出厂清理，也不接触正式进度和媒体', async () => {
  window.history.replaceState({}, '', '/?mode=rehearsal')
  const { restoreFactorySettings } = await import('./factory-reset')
  const read = vi.spyOn(Storage.prototype, 'getItem')
  const remove = vi.spyOn(Storage.prototype, 'removeItem')
  const open = vi.spyOn(indexedDB, 'open')
  expect(await restoreFactorySettings()).toEqual({ status: 'blocked' })
  expect(read).not.toHaveBeenCalledWith('___lottery___')
  expect(remove).not.toHaveBeenCalled()
  expect(open).not.toHaveBeenCalled()
})

it('确认期间有新进度时，保留所有活动配置和图片', async () => {
  const { restoreFactorySettings } = await import('./factory-reset')
  const { putImage, getImage } = await import('./image-store')
  const image = await putImage('头像')
  localStorage.setItem('___lottery___', '{"revision":5}')
  const before = { ...localStorage }
  expect(await restoreFactorySettings()).toEqual({ status: 'blocked' })
  expect({ ...localStorage }).toEqual(before)
  expect(await getImage(image)).toBe('头像')
})

it('其他窗口清除未开抽的活动后，旧窗口不能再按原名单写入', async () => {
  const lottery = (await import('./lottery-config')).default
  localStorage.removeItem('___lottery_config___')
  window.dispatchEvent(new StorageEvent('storage', { key: '___lottery_config___', oldValue: activity }))
  expect(lottery.isProgressStale()).toBe(true)
  lottery.setLocalStorage()
  expect(localStorage.getItem('___lottery___')).toBeNull()
})

it('一个偏好和图片库清理失败也等待音乐库完成，明确报告未清除的内容', async () => {
  const { restoreFactorySettings } = await import('./factory-reset')
  const images = await import('./image-store')
  const { putMusic, getMusic } = await import('./lottery-music-store')
  await putMusic('音乐')
  vi.spyOn(images, 'clearImages').mockRejectedValue(new Error('无法访问图片库'))
  const remove = Storage.prototype.removeItem
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(function (this: Storage, key: string) {
    if (key !== '___lottery_theme___') remove.call(this, key)
  })
  expect(await restoreFactorySettings()).toEqual({ status: 'partial', failed: ['界面或音频偏好', '头像和奖品图'] })
  expect(await getMusic()).toBeNull()
  expect(localStorage.getItem('___lottery_music_custom___')).toBeNull()
  expect(localStorage.getItem('___lottery_theme___')).toBe('festive')
  expect(localStorage.getItem('___lottery_config___')).toBeNull()
})

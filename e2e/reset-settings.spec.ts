import { expect, test, type Locator, type Page } from '@playwright/test'
import { closeBanner, drawOneRound, gotoFresh, REDUCED_MOTION, waitReloadReady, waitStageReady } from './helpers'

test.use(REDUCED_MOTION)

const prefs = {
  ___lottery_appearance___: JSON.stringify({ sceneId: 'landscape', sceneByPrize: { 三等奖: 'original' } }),
  ___lottery_theme___: 'festive',
  ___lottery_custom_colors___: JSON.stringify({ accent: '#ffaa55' }),
  ___lottery_sound___: 'off',
  ___lottery_music_preset___: 'neo-chinese',
  ___lottery_compat_dismissed___: '1',
  ___lottery_rejected___: JSON.stringify({ at: 1, reason: 'invalid-json', raw: '旧存档' }),
}

const factoryButton = (page: Page) => page.locator('.factory-reset').getByRole('button', { name: '恢复出厂设置', exact: true })
const cancelButton = (page: Page) => page.locator('.confirm-btns').getByRole('button', { name: '取消' })

// 直接检查图片库和音乐库，防止只移除引用和标记却留下实际文件。
function mediaCounts(page: Page) {
  return page.evaluate(() => {
    const count = (name: string) => new Promise<number>((resolve, reject) => {
      const open = indexedDB.open('lottery-' + name)
      open.onerror = () => reject(open.error)
      open.onsuccess = () => {
        const db = open.result
        if (db.objectStoreNames.contains(name)) {
          const request = db.transaction(name).objectStore(name).count()
          request.onsuccess = () => resolve(request.result)
          request.onerror = () => reject(request.error)
        } else {
          resolve(0)
        }
        db.close()
      }
    })
    return Promise.all([count('images'), count('music')])
  })
}

test('恢复出厂设置须两次确认，清空本项目的配置、进度、外观和离线媒体', async ({ page }) => {
  await gotoFresh(page, { storage: { ...prefs, otherApp: '保留' } })
  await page.locator('.config-btn').click()
  await expect(page.getByRole('button', { name: '恢复默认配置' })).toHaveCount(0)
  await page.locator('.title-input').fill('测试年会')
  await page.locator('.prize-img-upload input').first().setInputFiles({
    name: 'prize.svg', mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle cx="8" cy="8" r="8"/></svg>'),
  })
  await expect(page.locator('.prize-img-thumb').first()).toBeVisible()
  await page.locator('input[accept="audio/*"]').setInputFiles({
    name: 'bgm.wav', mimeType: 'audio/wav',
    buffer: Buffer.from('UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQIAAACAgA==', 'base64'),
  })
  await expect(page.getByRole('button', { name: '恢复内置合成音乐' })).toBeVisible()
  await page.locator('.panel-actions .primary').click()
  await waitReloadReady(page, () => page.locator('.confirm-btns .primary').click())
  await drawOneRound(page)
  await closeBanner(page)

  const readStorage = () => page.evaluate(() => ({ ...localStorage }))
  const before = await readStorage()
  expect(before).toMatchObject({ ...prefs, ___lottery_music_custom___: '1' })
  expect(JSON.parse(before.___lottery_config___).headerTitle).toBe('测试年会')
  expect(JSON.parse(before.___lottery___).drawLog).toHaveLength(1)
  expect(await mediaCounts(page)).toEqual([1, 1])
  await page.locator('.config-btn').click()
  const primary = page.locator('.confirm-btns .primary')
  await factoryButton(page).click()
  await expect(primary).toHaveText('继续')
  await primary.click()
  await expect(primary).toHaveText('确认清空')
  await cancelButton(page).click()
  await expect(page.locator('.confirm-dialog')).toHaveCount(0)
  expect(await readStorage()).toEqual(before)
  expect(await mediaCounts(page)).toEqual([1, 1])

  await factoryButton(page).click()
  await primary.click()
  await expect(primary).toHaveText('确认清空')
  await waitReloadReady(page, () => primary.click())
  await expect(page.locator('.lottery-header')).toHaveText('幸运大抽奖')
  await expect(page.locator('.prize-item-count-text').last()).toHaveText('已抽 0/20')
  await expect(page.locator('#container')).toHaveAttribute('data-scene', 'corona')
  await expect(page.locator('html')).not.toHaveAttribute('data-custom-colors', 'on')
  const after = await readStorage()
  for (const key of [...Object.keys(prefs), '___lottery___', '___lottery_config___', '___lottery_music_custom___', '___lottery_countdown___']) {
    expect(after, key).not.toHaveProperty(key)
  }
  expect(after.otherApp).toBe('保留')
  expect(await mediaCounts(page)).toEqual([0, 0])
})

test('无法删除进度时留在原面板并提示主持人', async ({ page }) => {
  await gotoFresh(page)
  await drawOneRound(page)
  await closeBanner(page)
  const before = await page.evaluate(() => {
    const remove = Storage.prototype.removeItem
    Storage.prototype.removeItem = function (key) {
      if (key === '___lottery___') throw new DOMException('denied', 'SecurityError')
      remove.call(this, key)
    }
    return localStorage.getItem('___lottery___')
  })
  await page.locator('.config-btn').click()
  await page.getByRole('button', { name: '重置抽奖进度' }).click()
  await page.locator('.confirm-btns .primary').click()
  await expect(page.locator('.toast-item', { hasText: '未能清空抽奖进度' })).toBeVisible()
  await expect(page.locator('.lottery-config-panel')).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('___lottery___'))).toBe(before)
})

async function expectButtonsFit(area: Locator) {
  expect(await area.evaluate(el => {
    const buttons = Array.from(el.querySelectorAll('button'), b => b.getBoundingClientRect())
    const bounds = el.getBoundingClientRect()
    return el.scrollWidth <= el.clientWidth + 1 && buttons.length > 0 && buttons.every((a, i) =>
      a.left >= bounds.left && a.right <= bounds.right && a.top >= bounds.top && a.bottom <= bounds.bottom
      && buttons.slice(i + 1).every(b => a.bottom <= b.top || a.top >= b.bottom || a.right <= b.left || a.left >= b.right))
  })).toBe(true)
}

for (const viewport of [{ width: 1280, height: 720 }, { width: 375, height: 812 }, { width: 667, height: 375 }]) {
  test('危险操作与常用按钮分隔，出厂确认可逐次取消，宽度 ' + viewport.width, async ({ page }) => {
    await page.setViewportSize(viewport)
    await gotoFresh(page, { storage: prefs })
    await page.locator('.config-btn').click()
    const factory = factoryButton(page)
    await factory.scrollIntoViewIfNeeded()
    await expect(factory).toBeInViewport({ ratio: 1 })
    await expectButtonsFit(page.locator('.panel-actions'))
    await expectButtonsFit(page.locator('.factory-reset'))
    const footer = await page.locator('.panel-actions').boundingBox()
    const button = await factory.boundingBox()
    expect(button!.y + button!.height).toBeLessThanOrEqual(footer!.y)

    const dialog = page.locator('.confirm-dialog')
    let continueRight = 0
    for (const step of ['继续', '确认清空']) {
      await factory.click()
      if (step === '确认清空') await dialog.getByRole('button', { name: '继续' }).click()
      await expect(dialog.locator('.primary')).toHaveText(step)
      await expect(cancelButton(page)).toBeFocused()
      await expect(dialog).toBeInViewport({ ratio: 1 })
      await expectButtonsFit(dialog)
      // 两步操作不能处在同一落点，避免双击「继续」误清空。
      const primary = (await dialog.locator('.primary').boundingBox())!
      if (step === '继续') continueRight = primary.x + primary.width
      else expect(primary.x).toBeGreaterThanOrEqual(continueRight)
      await dialog.locator('.confirm-message').click()
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
      await expect(factory).toBeVisible()
      expect(await page.evaluate(() => ({ ...localStorage }))).toMatchObject(prefs)
    }
  })
}

test('图片库清理受限时提示未清除项目，刷新后不回写旧进度', async ({ page }) => {
  await gotoFresh(page)
  await drawOneRound(page)
  await closeBanner(page)
  await page.evaluate(() => {
    IDBObjectStore.prototype.clear = () => { throw new DOMException('denied', 'SecurityError') }
  })
  await page.locator('.config-btn').click()
  await factoryButton(page).click()
  await page.getByRole('button', { name: '继续', exact: true }).click()
  await page.getByRole('button', { name: '确认清空' }).click()
  await expect(page.locator('.confirm-warning')).toContainText('头像和奖品图')
  await waitReloadReady(page, () => page.getByRole('button', { name: '刷新页面', exact: true }).click())
  expect(await page.evaluate(() => localStorage.getItem('___lottery___'))).toBeNull()
})

test('出厂确认期间另一窗口保存了新活动，旧窗口不能清除新配置', async ({ page, context }) => {
  await gotoFresh(page, { storage: prefs })
  await page.locator('.config-btn').click()
  await factoryButton(page).click()
  await page.getByRole('button', { name: '继续', exact: true }).click()
  const other = await context.newPage()
  await other.goto('/')
  await waitStageReady(other)
  await other.locator('.config-btn').click()
  await other.locator('.title-input').fill('新活动')
  await other.locator('.panel-actions .primary').click()
  await waitReloadReady(other, () => other.locator('.confirm-btns .primary').click())
  await page.getByRole('button', { name: '确认清空', exact: true }).click()
  await expect(page.locator('.lottery-stale-notice')).toBeVisible()
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('___lottery_config___')!).headerTitle)).toBe('新活动')
  expect(await page.evaluate(() => ({ ...localStorage }))).toMatchObject(prefs)
})

test('另一窗口恢复出厂后，旧窗口里尚未确认的保存不会写回旧名单', async ({ page, context }) => {
  await gotoFresh(page, { storage: { ___lottery_config___: JSON.stringify({
    version: 1, headerTitle: '旧活动', roster: ['小陈', '小何'], prizes: [{ name: '大奖', count: 1, everyTimeGet: 1 }],
  }) } })
  await page.locator('.config-btn').click()
  await page.locator('.title-input').fill('修改后的旧活动')
  await page.locator('.panel-actions .primary').click()
  const other = await context.newPage()
  await other.goto('/')
  await waitStageReady(other)
  await other.locator('.config-btn').click()
  await factoryButton(other).click()
  await other.getByRole('button', { name: '继续', exact: true }).click()
  await waitReloadReady(other, () => other.locator('.confirm-btns .primary').click())
  await page.locator('.confirm-btns .primary').click()
  await expect(page.locator('.lottery-stale-notice')).toBeVisible()
  await expect(page.locator('.panel-actions .primary')).toBeEnabled()
  expect(await page.evaluate(() => localStorage.getItem('___lottery_config___'))).toBeNull()
})

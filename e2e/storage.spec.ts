import { test, expect } from '@playwright/test'
import { gotoFresh, drawOneRound, closeBanner, waitReloadReady, waitStageReady, REDUCED_MOTION } from './helpers'

test.use(REDUCED_MOTION)

test('含奖品图的抽奖保存轻量进度，刷新仍恢复中奖和图片', async ({ page }) => {
  await gotoFresh(page)
  await page.locator('.config-btn').click()
  await page.locator('.prize-img-upload input').last().setInputFiles({
    name: 'prize.svg', mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="red"/></svg>'),
  })
  await expect(page.locator('.prize-img-thumb').last()).toBeVisible()
  await waitReloadReady(page, () => page.locator('.panel-actions button.primary').click())
  await expect(page.locator('.lottery-config-panel')).toHaveCount(0)
  await drawOneRound(page)
  await closeBanner(page)
  const stored = await page.evaluate(() => {
    const raw = localStorage.getItem('___lottery___')!
    return { length: raw.length, containsImage: raw.includes('data:image'), saved: JSON.parse(raw) }
  })
  expect(stored.containsImage).toBe(false)
  expect(stored.length).toBeLessThan(100_000)
  expect(stored.saved.version).toBe(2)
  expect(stored.saved.cardListWinAll).toHaveLength(10)
  await waitReloadReady(page)
  await expect(page.locator('.prize-item-count-text').last()).toHaveText('已抽 10/20')
  await expect(page.locator('.element.prize')).toHaveCount(10)
  await expect(page.locator('.prize-item img').last()).toHaveAttribute('src', /^data:image/)
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('___lottery___')!).cardListWinAll)).toEqual(stored.saved.cardListWinAll)
})

test('浏览器禁止站点存储时仍可启动和抽奖，在开场及首次保存失败时提醒主持人', async ({ page }, testInfo) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  // 属性访问本身就可能抛错，不能用需要播种 localStorage 的 gotoFresh。
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() { throw new DOMException('denied', 'SecurityError') },
    })
  })
  const notice = page.locator('.lottery-compat-notice')
  const card = notice.locator('.compat-card')
  for (const viewport of [{ width: 1280, height: 720 }, { width: 375, height: 812 }]) {
    await page.setViewportSize(viewport)
    await page.goto('/')
    await expect(notice).toBeVisible({ timeout: 20_000 })
    await expect(notice.locator('.compat-feature').first()).toHaveText('本地存储')
    await expect(notice).toContainText('配置和抽奖进度无法保存')
    await expect(card).toBeInViewport({ ratio: 1 })
    expect(await card.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
    if (process.env.STORAGE_SCREENSHOTS) {
      await page.screenshot({ path: testInfo.outputPath('compat-' + viewport.width + '.png') })
    }
  }
  await notice.getByRole('button', { name: '知道了，继续使用' }).click()
  await waitStageReady(page)
  await Promise.all([
    expect(page.locator('.toast-item', { hasText: '抽奖进度保存失败' })).toBeVisible({ timeout: 30_000 }),
    drawOneRound(page),
  ])
  expect(errors).toEqual([])
})

test('之前关过提示，后续存储只读时仍需警示主持人', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('___lottery_compat_dismissed___', '1')
    const setItem = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (this === localStorage) throw new DOMException('full', 'QuotaExceededError')
      setItem.call(this, key, value)
    }
  })
  await page.goto('/')
  await expect(page.locator('.compat-intro')).toContainText('请先处理存储问题')
  await page.locator('.compat-dismiss').click()
  await expect(page.locator('.lottery-compat-notice')).toBeHidden()
})

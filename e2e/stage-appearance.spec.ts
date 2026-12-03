import { test, expect, type Page } from '@playwright/test'
import { gotoFresh, drawOneRound, closeBanner } from './helpers'

interface Rect {
  left: number
  right: number
  top: number
  bottom: number
  width: number
  height: number
}

function overlaps(a: Rect, b: Rect, tolerance = 2): boolean {
  return (
    a.left < b.right - tolerance
    && a.right > b.left + tolerance
    && a.top < b.bottom - tolerance
    && a.bottom > b.top + tolerance
  )
}

async function getRect(page: Page, selector: string): Promise<Rect> {
  return page.locator(selector).evaluate(el => {
    const r = el.getBoundingClientRect()
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }
  })
}

test('主题配色与布局预设互相独立、跨刷新保留，且不清空已抽进度', async ({ page }) => {
  await gotoFresh(page)
  // 默认待机平铺墙应开启微晃动，且为默认深空极光 + 底部横排
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'cyan')
  await expect(page.locator('html')).toHaveAttribute('data-prize-dock', 'bottom')
  await expect(page.locator('#container')).toHaveAttribute('data-table-sway', 'active')

  // 先抽一轮留下正式进度，验证改外观不会重置进度
  await drawOneRound(page)
  await closeBanner(page)
  await expect(page.locator('.prize-item-count-text').last()).toHaveText('已抽 10/20')

  // 打开配置面板，先切主题到「经典赛博」，再切布局预设，验证两者互不覆盖
  await page.locator('.config-btn').click()
  await page.locator('.theme-option.theme-classic').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'classic')
  await expect(page.locator('html')).toHaveAttribute('data-prize-dock', 'bottom')

  await page.locator('.preset-classic').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'classic')
  await expect(page.locator('html')).toHaveAttribute('data-prize-dock', 'left')
  await expect(page.locator('html')).toHaveAttribute('data-title-align', 'center')
  await expect(page.locator('html')).toHaveAttribute('data-focus-mode', 'off')
  await expect(page.locator('#container')).not.toHaveAttribute('data-table-sway', 'active')

  // 切到「星云紫金」主题后点「极简大屏」布局预设，主题保持紫金不被冲掉
  await page.locator('.theme-option.theme-violet').click()
  await page.locator('.preset-cinema').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'violet')
  await expect(page.locator('html')).toHaveAttribute('data-prize-dock', 'top')
  await expect(page.locator('html')).toHaveAttribute('data-title-align', 'left')
  await expect(page.locator('html')).toHaveAttribute('data-focus-mode', 'on')

  // 顶部胶囊模式下「居中大标题」按钮应置灰避让，避免与顶部奖项胶囊重叠
  const titleGroup = page.getByRole('group', { name: '活动标题位置' })
  await expect(titleGroup.getByRole('button', { name: '居中大标题' })).toBeDisabled()

  // 切回底部横排，居中大标题恢复可选；再切回顶部胶囊时自动避让回 left
  const dockGroup = page.getByRole('group', { name: '奖项栏位置' })
  await dockGroup.getByRole('button', { name: /底部横排/ }).click()
  await expect(titleGroup.getByRole('button', { name: '居中大标题' })).toBeEnabled()
  await titleGroup.getByRole('button', { name: '居中大标题' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-title-align', 'center')

  await dockGroup.getByRole('button', { name: /顶部极简胶囊/ }).click()
  await expect(page.locator('html')).toHaveAttribute('data-title-align', 'left')

  await page.locator('.lottery-config-panel .close-btn').click()

  // 刷新后外观和已抽进度都应完整保留
  await page.reload()
  await page.waitForTimeout(2500)
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'violet')
  await expect(page.locator('html')).toHaveAttribute('data-prize-dock', 'top')
  await expect(page.locator('html')).toHaveAttribute('data-title-align', 'left')
  await expect(page.locator('.prize-item-count-text').last()).toHaveText('已抽 10/20')
})

test('三种奖项栏位置在 1440×900 与 1280×600 下均无页面溢出且关键区域互不重叠', async ({ page }) => {
  await gotoFresh(page)
  const viewports = [
    { width: 1440, height: 900 },
    { width: 1280, height: 600 },
  ]
  const modes: Array<{ dock: 'bottom' | 'left' | 'top'; preset: string }> = [
    { dock: 'bottom', preset: '.preset-gala' },
    { dock: 'left', preset: '.preset-studio' },
    { dock: 'top', preset: '.preset-cinema' },
  ]

  for (const vp of viewports) {
    await page.setViewportSize(vp)
    for (const mode of modes) {
      await page.locator('.config-btn').click()
      await page.locator(mode.preset).click()
      await page.locator('.lottery-config-panel .close-btn').click()
      await page.waitForTimeout(250)

      await expect(page.locator('html')).toHaveAttribute('data-prize-dock', mode.dock)

      // 整页零滚动溢出
      const overflow = await page.evaluate(() => ({
        x: document.documentElement.scrollWidth - window.innerWidth,
        y: document.documentElement.scrollHeight - window.innerHeight,
      }))
      expect(overflow.x).toBeLessThanOrEqual(1)
      expect(overflow.y).toBeLessThanOrEqual(1)

      // 主按钮完全落在视口内
      const cta = await getRect(page, '#primaryCta')
      expect(cta.left).toBeGreaterThanOrEqual(0)
      expect(cta.top).toBeGreaterThanOrEqual(0)
      expect(cta.right).toBeLessThanOrEqual(vp.width + 1)
      expect(cta.bottom).toBeLessThanOrEqual(vp.height + 1)

      const stage = await getRect(page, '.lottery-3d-wrap')
      if (mode.dock === 'bottom') {
        const dock = await getRect(page, '.prize-wrap')
        expect(stage.width).toBeGreaterThanOrEqual(vp.width - 4)
        expect(overlaps(stage, dock)).toBe(false)
      } else if (mode.dock === 'left') {
        const dock = await getRect(page, '.prize-wrap')
        expect(dock.right).toBeLessThanOrEqual(stage.left + 2)
        expect(overlaps(stage, dock)).toBe(false)
      } else {
        const header = await getRect(page, '.lottery-header')
        const pills = await getRect(page, '.prize-list')
        const tools = await getRect(page, '.stage-topbar-right')
        expect(overlaps(header, pills)).toBe(false)
        expect(overlaps(pills, tools)).toBe(false)
        // 顶部胶囊模式下，主操作悬浮坞应稳居舞台下方，不挤到顶部
        expect(cta.top).toBeGreaterThanOrEqual(stage.bottom - 2)
      }
    }
  }
})

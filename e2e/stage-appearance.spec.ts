import { test, expect, type Page } from '@playwright/test'
import { gotoFresh, drawOneRound, closeBanner, waitStageReady, waitReloadReady } from './helpers'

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

async function getCurrent3dLayout(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const path = '/src/views/lottery/3d/3d-animate.ts'
    return (await import(path)).transformStatus
  })
}

test('全新页面默认：深空极光、3D 球体并自动轮播、标题居中、奖项居底、操作底部居中', async ({ page }) => {
  await page.goto('/')
  await waitStageReady(page)

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'cyan')
  await expect(page.locator('html')).toHaveAttribute('data-title-align', 'center')
  await expect(page.locator('html')).toHaveAttribute('data-prize-dock', 'bottom')
  await expect(page.locator('html')).toHaveAttribute('data-action-dock', 'bottom')
  const header = await getRect(page, '.lottery-header')
  const tools = await getRect(page, '.stage-topbar-right')
  const vpWidth = page.viewportSize()?.width ?? 1280
  expect(Math.abs((header.left + header.right) / 2 - vpWidth / 2)).toBeLessThanOrEqual(4)
  expect(overlaps(header, tools)).toBe(false)
  await expect.poll(() => getCurrent3dLayout(page)).toBe('sphere')
  // 默认已开启自动轮播，主按钮不阻塞且 6 秒后会自动切往 3D 螺旋卷
  await expect(page.locator('#primaryCta')).toBeEnabled()
  await expect(page.getByRole('button', { name: '停止轮播' })).toBeVisible()
  await expect.poll(() => getCurrent3dLayout(page), { timeout: 12_000 }).toBe('helix')
})

test('开场默认 3D 球体，右侧无遮罩外观抽屉可实时切 4 种 3D 形态、主题与元素位置且不清空进度', async ({ page }) => {
  await gotoFresh(page)

  // 开场默认 3D 球体 + 深空极光 + 底部横排 + 底部操作栏
  await expect.poll(() => getCurrent3dLayout(page)).toBe('sphere')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'cyan')
  await expect(page.locator('html')).toHaveAttribute('data-prize-dock', 'bottom')
  await expect(page.locator('html')).toHaveAttribute('data-action-dock', 'bottom')

  // 先抽一轮留下正式进度，验证改外观不会重置进度
  await drawOneRound(page)
  await closeBanner(page)
  await expect(page.locator('.prize-item-count-text').last()).toHaveText('已抽 10/20')

  // 打开右侧无遮罩「舞台外观」抽屉，左侧舞台应完全露出（宽于视口一半，不被全屏遮罩挡住）
  await page.locator('.appearance-btn').click()
  const drawer = page.locator('.appearance-drawer')
  await expect(drawer).toBeVisible()
  const drawerBox = await getRect(page, '.appearance-drawer')
  expect(drawerBox.left).toBeGreaterThan(800)

  // 切换 3D 形态：螺旋卷 -> 立体网格 -> 平铺卡片墙（平铺墙开启微晃动）
  await drawer.locator('.layout-helix').click()
  await expect.poll(() => getCurrent3dLayout(page)).toBe('helix')
  await expect(page.locator('#primaryCta')).toBeEnabled({ timeout: 10_000 })

  await drawer.locator('.layout-grid').click()
  await expect.poll(() => getCurrent3dLayout(page)).toBe('grid')
  await expect(page.locator('#primaryCta')).toBeEnabled({ timeout: 10_000 })

  await drawer.locator('.layout-table').click()
  await expect.poll(() => getCurrent3dLayout(page)).toBe('table')
  await expect(page.locator('#primaryCta')).toBeEnabled({ timeout: 10_000 })
  await expect(page.locator('#container')).toHaveAttribute('data-table-sway', 'active')

  // 主题「经典赛博」与布局完全独立，切布局不会覆盖已选主题
  await drawer.locator('.drawer-theme-btn.theme-classic').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'classic')

  const prizeGroup = drawer.getByRole('group', { name: '奖项列表位置' })
  const actionGroup = drawer.getByRole('group', { name: '抽奖操作栏位置' })
  const titleGroup = drawer.getByRole('group', { name: '活动标题位置' })

  // 奖项居左时，操作栏支持「底部居中」与「随左侧栏」切换，且主题保持 classic
  await prizeGroup.getByRole('button', { name: '左侧' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'classic')
  await expect(page.locator('html')).toHaveAttribute('data-prize-dock', 'left')
  await expect(page.locator('html')).toHaveAttribute('data-action-dock', 'bottom')
  await expect(actionGroup.getByRole('button', { name: '随左侧栏' })).toBeEnabled()

  await actionGroup.getByRole('button', { name: '随左侧栏' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-action-dock', 'with-prizes')

  // 奖项切到顶部胶囊时，标题居中自动避让到左上，操作栏自动回底部
  await prizeGroup.getByRole('button', { name: '顶部' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-title-align', 'left')
  await expect(page.locator('html')).toHaveAttribute('data-action-dock', 'bottom')
  await expect(titleGroup.getByRole('button', { name: '居中' })).toBeDisabled()
  await expect(actionGroup.getByRole('button', { name: '随左侧栏' })).toBeDisabled()

  // 切回 3D 螺旋卷并刷新，验证开场形态、主题、布局与已抽进度全部保留
  await drawer.locator('.layout-helix').click()
  await expect.poll(() => getCurrent3dLayout(page)).toBe('helix')
  await drawer.locator('.drawer-close').click()
  await expect(drawer).toHaveCount(0)

  await waitReloadReady(page)
  await expect.poll(() => getCurrent3dLayout(page)).toBe('helix')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'classic')
  await expect(page.locator('html')).toHaveAttribute('data-prize-dock', 'top')
  await expect(page.locator('html')).toHaveAttribute('data-title-align', 'left')
  await expect(page.locator('.prize-item-count-text').last()).toHaveText('已抽 10/20')
})

test('四种页面元素布局组合在 1440×900 与 1280×600 下均无页面溢出且关键区域互不重叠', { tag: '@smoke' }, async ({ page }) => {
  await gotoFresh(page)
  const viewports = [
    { width: 1440, height: 900 },
    { width: 1280, height: 600 },
  ]
  const combinations: Array<{
    prizeLabel: '底部' | '左侧' | '顶部'
    actionLabel?: '底部居中' | '随左侧栏'
    dock: 'bottom' | 'left' | 'top'
    actionDock: 'bottom' | 'with-prizes'
  }> = [
    { prizeLabel: '底部', dock: 'bottom', actionDock: 'bottom' },
    { prizeLabel: '左侧', actionLabel: '底部居中', dock: 'left', actionDock: 'bottom' },
    { prizeLabel: '左侧', actionLabel: '随左侧栏', dock: 'left', actionDock: 'with-prizes' },
    { prizeLabel: '顶部', dock: 'top', actionDock: 'bottom' },
  ]

  for (const vp of viewports) {
    await page.setViewportSize(vp)
    await page.locator('.appearance-btn').click()
    const drawer = page.locator('.appearance-drawer')
    const prizeGroup = drawer.getByRole('group', { name: '奖项列表位置' })
    const actionGroup = drawer.getByRole('group', { name: '抽奖操作栏位置' })

    for (const combo of combinations) {
      await prizeGroup.getByRole('button', { name: combo.prizeLabel }).click()
      if (combo.actionLabel) {
        await actionGroup.getByRole('button', { name: combo.actionLabel }).click()
      }
      // 等两帧让 Lottery3d 里的 rAF syncSceneLayout 落地
      await page.evaluate(() => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))))

      await expect(page.locator('html')).toHaveAttribute('data-prize-dock', combo.dock)
      await expect(page.locator('html')).toHaveAttribute('data-action-dock', combo.actionDock)

      const overflow = await page.evaluate(() => ({
        x: document.documentElement.scrollWidth - window.innerWidth,
        y: document.documentElement.scrollHeight - window.innerHeight,
      }))
      expect(overflow.x).toBeLessThanOrEqual(1)
      expect(overflow.y).toBeLessThanOrEqual(1)

      const cta = await getRect(page, '#primaryCta')
      expect(cta.left).toBeGreaterThanOrEqual(0)
      expect(cta.top).toBeGreaterThanOrEqual(0)
      expect(cta.right).toBeLessThanOrEqual(vp.width + 1)
      expect(cta.bottom).toBeLessThanOrEqual(vp.height + 1)

      const stage = await getRect(page, '.lottery-3d-wrap')
      const prizeWrap = await getRect(page, '.prize-wrap')
      const actionWrap = await getRect(page, '.lottery-action')
      const header = await getRect(page, '.lottery-header')
      const tools = await getRect(page, '.stage-topbar-right')
      expect(overlaps(header, tools)).toBe(false)

      if (combo.dock === 'bottom') {
        expect(stage.width).toBeGreaterThanOrEqual(vp.width - 4)
        expect(overlaps(stage, prizeWrap)).toBe(false)
        expect(overlaps(stage, actionWrap)).toBe(false)
        expect(overlaps(prizeWrap, actionWrap)).toBe(false)
      } else if (combo.dock === 'left' && combo.actionDock === 'bottom') {
        expect(overlaps(prizeWrap, stage)).toBe(false)
        expect(overlaps(prizeWrap, actionWrap)).toBe(false)
        expect(overlaps(stage, actionWrap)).toBe(false)
        // 操作栏居于右侧 3D 舞台底部居中
        expect(cta.top).toBeGreaterThanOrEqual(stage.bottom - 2)
      } else if (combo.dock === 'left' && combo.actionDock === 'with-prizes') {
        expect(overlaps(prizeWrap, stage)).toBe(false)
        expect(overlaps(actionWrap, stage)).toBe(false)
        expect(overlaps(prizeWrap, actionWrap)).toBe(false)
      } else {
        expect(overlaps(header, prizeWrap)).toBe(false)
        expect(overlaps(prizeWrap, tools)).toBe(false)
        expect(cta.top).toBeGreaterThanOrEqual(stage.bottom - 2)
      }
    }

    await drawer.locator('.drawer-close').click()
  }
})

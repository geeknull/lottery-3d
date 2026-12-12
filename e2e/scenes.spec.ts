import { expect, test, type Page } from '@playwright/test'
import { drawOneRound, gotoFresh, REDUCED_MOTION, waitReloadReady } from './helpers'
import { SCENES } from '../src/views/lottery/stage/catalog'

const painted = SCENES.filter(scene => scene.id !== 'original')
const initial = { ___lottery_appearance___: JSON.stringify({ sceneId: 'corona', autoShowcase: false }) }
const progress = (page: Page) => page.evaluate(() => localStorage.getItem('___lottery___'))
const phase = (page: Page, state: string) => expect(page.locator('.lottery-wrap')).toHaveAttribute('data-stage-phase', state)

async function selectScene(page: Page, id: string) {
  await page.locator('[data-scene-id="' + id + '"]').click()
  await expect(page.locator('#container')).toHaveAttribute('data-scene', id)
  await expect(page.locator('#primaryCta')).toBeEnabled()
  if (id !== 'original') {
    await expect(page.locator('#container canvas.scene-art')).toBeVisible()
    await expect(page.locator('#container .element')).toHaveCount(0)
    if ((page.viewportSize()?.width ?? 0) >= 1050) {
      const drawer = await page.locator('.appearance-drawer').boundingBox()
      const art = await page.locator('.scene-art').boundingBox()
      expect(art!.x + art!.width).toBeLessThanOrEqual(drawer!.x + 1)
    }
  } else {
    await expect(page.locator('#container canvas')).toHaveCount(0)
    await expect(page.locator('.element').first()).toBeAttached()
  }
}

async function checkGeometry(page: Page) {
  const collisions = await page.evaluate(() => {
    const selectors = ['.scene-art', '.presentation-controls', '.prize-wrap', '.lottery-action', '.stage-topbar']
    const issues: string[] = []
    const items = selectors.flatMap(name => {
      const box = document.querySelector(name)?.getBoundingClientRect()
      return box ? [{ name, box }] : []
    })
    for (const [i, { name, box }] of items.entries()) {
      if (box.left < -1 || box.right > innerWidth + 1 || box.top < -1 || box.bottom > innerHeight + 1) issues.push(name)
      for (const other of items.slice(i + 1)) {
        const r = other.box
        if (Math.min(r.right, box.right) - Math.max(r.left, box.left) > 1 &&
          Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top) > 1) issues.push(name + ' / ' + other.name)
      }
    }
    for (const button of document.querySelectorAll('.lottery-action button, .presentation-controls button')) {
      const box = button.getBoundingClientRect()
      if (box.left < -1 || box.right > innerWidth + 1) issues.push(button.textContent ?? '按钮')
    }
    return issues
  })
  expect(collisions).toEqual([])
}

test('停止先落盘，切换场景、跳过和重放不改变同一轮结果', { tag: '@smoke' }, async ({ page }) => {
  await gotoFresh(page, { storage: initial })
  await page.locator('#primaryCta').click()
  await phase(page, 'spinning')
  await page.locator('.appearance-btn').click()
  await expect(page.locator('[data-scene-id="mobius"]')).toBeDisabled()
  await page.locator('.drawer-close').click()
  await page.locator('#primaryCta').click()
  await phase(page, 'revealing')
  const saved = await progress(page)
  const names = JSON.parse(saved!).drawLog[0].winnerNames
  expect(names).toHaveLength(10)
  await page.getByText('跳过动画，直接定格').click()
  await phase(page, 'presenting')
  await expect(page.locator('.scene-results li')).toHaveText(names)
  await page.getByText('分组近景').click()
  await page.getByText('切换场景').click()
  await selectScene(page, 'lantern')
  await expect(page.locator('.scene-results li')).toHaveText(names.slice(0, 5))
  await page.locator('.drawer-close').click()
  await page.getByText('重放揭晓').click()
  await phase(page, 'revealing')
  await phase(page, 'presenting')
  await expect(page.locator('.scene-results li')).toHaveText(names)
  expect(await progress(page)).toBe(saved)
})

test.describe('独立舞台与共用结果', () => {
  test.use(REDUCED_MOTION)

  test('十个场景逐一开抽，原版与新舞台切换，完整保留流水及姓名', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', e => errors.push(e.message))
    await gotoFresh(page, { storage: initial })
    await page.locator('.prize-item').first().click()
    for (const [index, { id }] of painted.entries()) {
      if (index === 5) await page.locator('.prize-item').nth(1).click()
      await page.locator('.appearance-btn').click()
      await selectScene(page, id)
      await page.locator('.drawer-close').click()
      await drawOneRound(page)
      const saved = await progress(page)
      const log = JSON.parse(saved!).drawLog
      expect(log).toHaveLength(index + 1)
      await expect(page.locator('.scene-results li')).toHaveText(log[index].winnerNames)
      await checkGeometry(page)
      await page.getByText('重放揭晓').click()
      await phase(page, 'presenting')
      expect(await progress(page)).toBe(saved)
    }
    const saved = await progress(page)
    await page.locator('.appearance-btn').click()
    await selectScene(page, 'original')
    await expect(page.locator('.element.prize')).toHaveCount(10)
    await selectScene(page, 'corona')
    await expect(page.locator('.scene-results li')).toHaveText(JSON.parse(saved!).drawLog[9].winnerNames)
    expect(await progress(page)).toBe(saved)
    expect(errors).toEqual([])
  })

  test('按奖项设置可跨刷新，双屏选奖自动换场并同步分组', async ({ page }) => {
    await gotoFresh(page, { storage: initial })
    await page.locator('.appearance-btn').click()
    await page.locator('.scene-picker input').check()
    await selectScene(page, 'fireworks')
    await waitReloadReady(page)
    await expect(page.locator('#container')).toHaveAttribute('data-scene', 'fireworks')
    const popup = page.waitForEvent('popup')
    await page.locator('.dual-screen-btn').click()
    const control = await popup
    await expect(control.locator('.control-conn')).toHaveText('● 已连接')
    await control.locator('.control-prize').first().click()
    await expect(page.locator('#container')).toHaveAttribute('data-scene', 'corona')
    await control.locator('.control-prize').last().click()
    await expect(page.locator('#container')).toHaveAttribute('data-scene', 'fireworks')
    await expect(control.getByText('视角复位')).toHaveCount(0)
    await control.locator('.control-cta').click()
    await expect(control.locator('.control-cta')).toHaveText('停 !')
    await control.locator('.control-cta').click()
    await phase(page, 'presenting')
    await control.getByText('分组近景').click()
    await expect(page.locator('.scene-results li')).toHaveCount(5)
    await control.getByText('中奖总览').click()
    await expect(page.locator('.scene-results li')).toHaveCount(10)
  })

  test('窄屏大榜单与同名工号，分组均分，彩排不保存正式结果', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const roster = Array.from({ length: 13 }, (_, i) => ({ name: '同名', employeeId: 'ID' + i }))
    await gotoFresh(page, { url: '/?mode=rehearsal', storage: {
      ...initial, ___lottery_compat_dismissed___: '1',
      ___lottery_config___: JSON.stringify({ version: 1, headerTitle: '公司年度庆典',
        prizes: [{ name: '年度团队特别贡献纪念大奖', count: 13, everyTimeGet: 13 }], roster }),
    } })
    await drawOneRound(page)
    await expect(page.locator('.scene-results[data-layout="board"] li')).toHaveCount(13)
    const names = await page.locator('.scene-results li').allTextContents()
    expect(new Set(names)).toEqual(new Set(roster.map(row => '同名（' + row.employeeId + '）')))
    await checkGeometry(page)
    for (const part of [names.slice(0, 5), names.slice(5, 9), names.slice(9)]) {
      await page.getByRole('button', { name: '下一组中奖者' }).click()
      await expect(page.locator('.scene-results li')).toHaveText(part)
      await checkGeometry(page)
    }
    expect(await progress(page)).toBeNull()
  })
})

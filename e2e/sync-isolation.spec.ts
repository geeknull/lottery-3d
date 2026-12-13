import { test, expect } from '@playwright/test'
import { gotoFresh, waitStageReady, REDUCED_MOTION } from './helpers'

test.use(REDUCED_MOTION)

test('两个展示页独立，控制窗只控制它配对的展示页', async ({ page, context }) => {
  await gotoFresh(page)
  const other = await context.newPage()
  await other.goto('/')
  await waitStageReady(other)
  await expect(page.locator('.lottery-wrap')).not.toHaveClass(/control-active/)
  await expect(other.locator('.lottery-wrap')).not.toHaveClass(/control-active/)

  const popup = page.waitForEvent('popup')
  await page.locator('.dual-screen-btn').click()
  const control = await popup
  await expect(control.locator('.control-conn')).toHaveText('● 已连接')
  await expect(page.locator('.lottery-wrap')).toHaveClass(/control-active/)
  await expect(other.locator('.lottery-wrap')).not.toHaveClass(/control-active/)

  await control.locator('.control-prize').first().click()
  await expect(control.locator('.control-prize').first()).toHaveClass(/selected/)
  await expect(control.locator('.control-cta')).toBeEnabled()
  await control.locator('.control-cta').click()
  await expect(control.locator('.control-cta')).toHaveText('停 !')
  await control.locator('.control-cta').click()
  await expect(control.locator('.control-prize').first().locator('.cp-remain')).toHaveText('剩余 4')
  await expect(other.locator('.prize-item-count-text').first()).toHaveText('已抽 0/5')
  await expect(other.locator('.prize-item-count-text').last()).toHaveText('已抽 0/20')
  await expect(other.locator('.element.prize')).toHaveCount(0)
})

test('未配对的控制地址不会自动接管展示页', async ({ page, context }) => {
  await gotoFresh(page)
  const control = await context.newPage()
  await control.goto('/?mode=control')
  await expect(control.locator('.control-hint')).toContainText('请从展示窗')
  // 等一个完整心跳周期（3000ms），确认展示页广播心跳不会被未配对控制页接管
  await control.waitForTimeout(3200)
  await expect(control.locator('.control-prize')).toHaveCount(0)
  await expect(page.locator('.lottery-wrap')).not.toHaveClass(/control-active/)
})

test('单屏抽奖不广播快照，稍后配对仍立即得到最新进度', async ({ page }) => {
  await page.addInitScript(() => {
    const send = BroadcastChannel.prototype.postMessage
    BroadcastChannel.prototype.postMessage = function (data) {
      if (data?.kind === 'state') document.body.dataset.sentState = 'yes'
      send.call(this, data)
    }
  })
  await gotoFresh(page)
  await page.locator('#primaryCta').click()
  await expect(page.locator('.lottery-wrap')).toHaveAttribute('data-stage-phase', 'spinning')
  await page.locator('#primaryCta').click()
  await expect(page.locator('.lottery-wrap')).toHaveAttribute('data-stage-phase', 'presenting')
  expect(await page.locator('body').getAttribute('data-sent-state')).toBeNull()
  const popup = page.waitForEvent('popup')
  await page.locator('.dual-screen-btn').click()
  const control = await popup
  await expect(control.locator('.control-prize').last().locator('.cp-remain')).toHaveText('剩余 10')
  await expect(page.locator('body')).toHaveAttribute('data-sent-state', 'yes')
})

test('重新配对时首条停止指令已失效，控制窗仍收到最新进度', async ({ page, context }) => {
  await gotoFresh(page)
  // 模拟失联的控制窗恢复通信后先发来过期的停止指令，没有重新请求快照。
  await context.addInitScript(() => {
    const send = BroadcastChannel.prototype.postMessage
    BroadcastChannel.prototype.postMessage = function (data) {
      if (data?.command?.action === 'requestState') data = { ...data, command: { action: 'stop' } }
      send.call(this, data)
    }
  })
  const popup = page.waitForEvent('popup')
  await page.locator('.dual-screen-btn').click()
  const control = await popup
  await expect(control.locator('.control-prize').last().locator('.cp-remain')).toHaveText('剩余 20')
  await expect(page.locator('.lottery-wrap')).toHaveAttribute('data-stage-phase', 'idle')
})

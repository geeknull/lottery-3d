import { test, expect, type Page } from '@playwright/test'
import { gotoFresh, waitStageReady } from './helpers'

test('真实卡片反复切换布局后，完成的动画不留在每帧更新队列', async ({ page }) => {
  await gotoFresh(page)
  const result = await page.evaluate(async () => {
    const groupPath = '/src/views/lottery/3d/tween-group.ts'
    const animationPath = '/src/views/lottery/3d/3d-animate.ts'
    const { tweenGroup } = await import(groupPath)
    const { transform } = await import(animationPath)
    for (let i = 0; i < 10; i++) await transform(i % 2 ? 'grid' : 'helix', 0)
    return { cards: document.querySelectorAll('.element').length, tweens: tweenGroup.getAll().length }
  })
  expect(result.cards).toBe(300)
  expect(result.tweens).toBe(0)
})

async function layoutState(page: Page) {
  return page.evaluate(async () => {
    const corePath = '/src/views/lottery/3d/3d-core.ts'
    const animationPath = '/src/views/lottery/3d/3d-animate.ts'
    const { objects, targets, controls, camera } = await import(corePath)
    const { transformStatus } = await import(animationPath)
    const list = targets[transformStatus]
    let maxOffset = 0
    objects.forEach((object: { position: { distanceTo(v: unknown): number } }, index: number) => {
      maxOffset = Math.max(maxOffset, object.position.distanceTo(list[index].position))
    })
    return { layout: transformStatus, maxOffset, controlsEnabled: controls.enabled, rotation: camera.quaternion.toArray() as number[] }
  })
}

async function startShowcase(page: Page, sceneId: 'original' | 'evolution') {
  // 固定从平铺进入球体，保证中断时卡片仍在移动。
  await gotoFresh(page, { storage: {
    ___lottery_appearance___: JSON.stringify({ sceneId, autoShowcase: false, idleLayout: 'table' }),
  } })
  await expect(page.locator('#container')).toHaveAttribute('data-scene', sceneId)
  await page.getByRole('button', { name: '轮播展示', exact: true }).click()
  await expect(page.locator('.lottery-wrap')).toHaveAttribute('data-stage-phase', 'transitioning')
  expect((await layoutState(page)).maxOffset).toBeGreaterThan(1)
}

async function checkSettled(page: Page) {
  await waitStageReady(page)
  await expect(page.getByRole('button', { name: '轮播展示', exact: true })).toBeVisible()
  const settled = await layoutState(page)
  expect(settled.layout).toBe('sphere')
  expect(settled.maxOffset).toBeLessThan(0.001)
  expect(settled.controlsEnabled).toBe(true)
  return settled.rotation
}

test('经典舞台轮播变形时按下鼠标，卡片落位且同一次拖动即可旋转相机', async ({ page }) => {
  await startShowcase(page, 'original')
  const box = (await page.locator('#container').boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  const before = await checkSettled(page)
  await page.mouse.move(x + 90, y + 50, { steps: 6 })
  await page.mouse.up()
  await expect.poll(async () => {
    const { rotation } = await layoutState(page)
    return Math.max(...rotation.map((v, i) => Math.abs(v - before[i])))
  }).toBeGreaterThan(0.01)
})

test('星光名片轮播变形时按 R，卡片和相机一起复位', async ({ page }) => {
  await startShowcase(page, 'evolution')
  await page.keyboard.press('r')
  const [x, y, z, w] = await checkSettled(page)
  expect(Math.hypot(x, y, z, 1 - w)).toBeLessThan(1e-6)
  await expect(page.locator('.evolution-backdrop')).toHaveAttribute('data-layout', 'sphere')
})

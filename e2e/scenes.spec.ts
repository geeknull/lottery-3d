import { expect, test, type Page } from '@playwright/test'
import { drawOneRound, gotoFresh, REDUCED_MOTION, waitReloadReady } from './helpers'
import { isCardScene, SCENES, type SceneId } from '../src/views/lottery/stage/catalog'

const painted = SCENES.filter(scene => !isCardScene(scene.id))
const initial = { ___lottery_appearance___: JSON.stringify({ sceneId: 'corona', autoShowcase: false }) }
const progress = (page: Page) => page.evaluate(() => localStorage.getItem('___lottery___'))
const phase = (page: Page, state: string) => expect(page.locator('.lottery-wrap')).toHaveAttribute('data-stage-phase', state)

async function selectScene(page: Page, id: SceneId) {
  await page.locator('[data-scene-id="' + id + '"]').click()
  await expect(page.locator('#container')).toHaveAttribute('data-scene', id)
  await expect(page.locator('#primaryCta')).toBeEnabled()
  await expect(page.locator('.evolution-backdrop')).toHaveCount(id === 'evolution' ? 1 : 0)
  await expect(page.getByRole('button', { name: '3D 形态与动效', exact: true })).toHaveCount(isCardScene(id) ? 1 : 0)
  if (!isCardScene(id)) {
    await expect(page.locator('#container canvas.scene-art')).toBeVisible()
    await expect(page.locator('#container .element')).toHaveCount(0)
    if ((page.viewportSize()?.width ?? 0) >= 1050) {
      const drawer = await page.locator('.appearance-drawer').boundingBox()
      const art = await page.locator('.scene-art').boundingBox()
      expect(art!.x + art!.width).toBeLessThanOrEqual(drawer!.x + 1)
    }
  } else {
    await expect(page.locator('#container .scene-art, #container .scene-ambient')).toHaveCount(0)
    await expect(page.locator('.element').first()).toBeAttached()
  }
}

async function checkGeometry(page: Page, stage = ['.scene-art', '.stage-topbar']) {
  await expect.poll(() => page.evaluate(stage => {
    const selectors = [...stage, '.presentation-controls', '.prize-wrap', '.lottery-action']
    const issues: string[] = []
    const items = selectors.flatMap(name => Array.from(document.querySelectorAll(name), element => ({
      name, box: element.getBoundingClientRect(),
    }))).filter(({ box }) => box.width && box.height)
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
  }, stage)).toEqual([])
}

for (const width of [1440, 390]) {
  test(`临界心跳在 ${width}px 日冕舞台只绘制一组倒数，心跳逐拍加密`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await gotoFresh(page, { storage: { ...initial, ___lottery_countdown___: 'on' } })
    // 桌面验证初始的独立音效，窄屏同时打开音乐，确保同一重拍只响一次。
    if (width === 390) {
      await page.locator('.compat-dismiss').click()
      await page.locator('.music-box').click()
    }
    const probe = await page.evaluateHandle(() => {
      const trace = { digits: [] as string[], beats: [0, 0, 0, 0], centered: true, doubled: false }
      const ink = CanvasRenderingContext2D.prototype.fillText
      const audio = AudioBufferSourceNode.prototype.start
      CanvasRenderingContext2D.prototype.fillText = function (...args) {
        ink.apply(this, args)
        const [text, x, y] = args
        if (!this.canvas.matches('.scene-art') || !['3', '2', '1', 'GO'].includes(text) || y !== 8) return
        if (trace.digits.at(-1) !== text) trace.digits.push(text)
        const center = this.getTransform().transformPoint({ x, y })
        trace.centered &&= Math.abs(center.x / this.canvas.width - .5) < .05 && Math.abs(center.y / this.canvas.height - .5) < .08
        if (document.querySelector('.countdown-num')) trace.doubled = true
      }
      AudioBufferSourceNode.prototype.start = function (...args) {
        audio.apply(this, args)
        // 每次心跳分为两声，取第一声，区分随后的回响与周围的星尘声。
        const digit = trace.digits.at(-1)
        if (digit && digit !== 'GO' && Math.abs(this.playbackRate.value - .94) < .001 &&
          Math.abs((this.buffer?.duration ?? 0) - .54) < .001) trace.beats[Number(digit)]++
      }
      return { trace, restore() { CanvasRenderingContext2D.prototype.fillText = ink; AudioBufferSourceNode.prototype.start = audio } }
    })
    await page.locator('#primaryCta').click()
    await phase(page, 'preparing')
    await checkGeometry(page)
    await expect(page.locator('.lottery-wrap')).toHaveAttribute('data-stage-phase', 'spinning', { timeout: 10_000 })
    expect(await probe.evaluate(({ trace, restore }) => {
      restore()
      return trace
    })).toEqual({ digits: ['3', '2', '1', 'GO'], beats: [0, 4, 3, 2], centered: true, doubled: false })
    await page.locator('#primaryCta').click()
    await phase(page, 'presenting')
  })
}

test('旧舞台偏好载入剧院启幕，停止先落盘，跳过、切换场景和重放不改变结果', { tag: '@smoke' }, async ({ page }) => {
  await gotoFresh(page, { storage: {
    ___lottery_appearance___: JSON.stringify({ sceneId: 'mobius', autoShowcase: false }),
  } })
  await expect(page.locator('#container')).toHaveAttribute('data-scene', 'mobius')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'festive')
  await page.locator('#primaryCta').click()
  await phase(page, 'spinning')
  await page.locator('.appearance-btn').click()
  await expect(page.locator('[data-scene-id="mobius"]')).toContainText('剧院启幕')
  await expect(page.locator('[data-scene-id="lantern"]')).toBeDisabled()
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

test('旧奖项设置在剧院滚动候选人，启幕后只展示本轮保存的姓名', async ({ page }) => {
  const roster = Array.from({ length: 30 }, (_, i) => '嘉宾' + (i + 1))
  await gotoFresh(page, { storage: {
    ___lottery_appearance___: JSON.stringify({ sceneId: 'corona', sceneByPrize: { 特等奖: 'mobius' } }),
    ___lottery_config___: JSON.stringify({ version: 1, headerTitle: '年度盛典', roster,
      prizes: [{ name: '特等奖', count: 1, everyTimeGet: 1 }] }),
  } })
  const canvas = page.locator('#container[data-scene="mobius"] .scene-art')
  await canvas.evaluate((node: HTMLCanvasElement) => {
    const ctx = node.getContext('2d')!
    const draw = ctx.fillText.bind(ctx)
    const seen = new Set<string>()
    ctx.fillText = (text, x, y, limit) => {
      draw(text, x, y, limit)
      if (text.startsWith('嘉宾')) {
        seen.add(text)
        node.dataset.rolling = String(seen.size)
        node.dataset.lastName = text
      }
    }
  })
  await page.locator('#primaryCta').click()
  await phase(page, 'spinning')
  await expect.poll(async () => Number(await canvas.getAttribute('data-rolling'))).toBeGreaterThan(2)
  await page.locator('#primaryCta').click()
  await phase(page, 'presenting')
  const saved = await progress(page)
  const winner = JSON.parse(saved!).drawLog[0].winnerNames[0]
  await expect(canvas).toHaveAttribute('data-last-name', winner)
  await expect(page.locator('.scene-results li')).toHaveText([winner])
  await page.getByText('重放揭晓').click()
  await phase(page, 'revealing')
  await phase(page, 'presenting')
  await expect(canvas).toHaveAttribute('data-last-name', winner)
  expect(await progress(page)).toBe(saved)
})

test.describe('独立舞台与共用结果', () => {
  test.use(REDUCED_MOTION)

  test('旧音乐舞台载入万人现场，切换剧院启幕后宽窄屏均完整展示 12 位同名者的工号且互不遮挡', async ({ page }) => {
    const roster = Array.from({ length: 12 }, (_, i) => ({ name: '李欣', employeeId: 'ID' + (100 + i) }))
    await gotoFresh(page, { storage: {
      ___lottery_appearance___: JSON.stringify({ sceneId: 'double-helix', autoShowcase: false }),
      ___lottery_config___: JSON.stringify({ version: 1, headerTitle: '年度盛典', roster,
        prizes: [{ name: '年度特别贡献奖', count: 12, everyTimeGet: 12 }] }),
    } })
    await expect(page.locator('#container')).toHaveAttribute('data-scene', 'double-helix')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'obsidian')
    await drawOneRound(page)
    const saved = await progress(page)
    for (const id of ['double-helix', 'mobius']) {
      if (id === 'mobius') {
        await page.getByText('切换场景').click()
        await expect(page.locator('[data-scene-id="double-helix"]')).toContainText('万人现场')
        await selectScene(page, id)
        await page.locator('.drawer-close').click()
      }
      // 尺寸更新后重新检查每个工号的画布坐标，不能沿用上一个视口的数据。
      const canvas = page.locator('.scene-art')
      await canvas.evaluate((node: HTMLCanvasElement) => {
        const context = node.getContext('2d')!
        const draw = context.fillText.bind(context)
        const boxes = new Map<string, DOMRect>()
        let width = 0
        context.fillText = (text, x, y, limit) => {
          draw(text, x, y, limit)
          if (!text.startsWith('（ID')) return
          if (width !== node.width) {
            boxes.clear()
            width = node.width
          }
          const pos = context.getTransform()
          const point = pos.transformPoint({ x, y })
          const m = context.measureText(text)
          const w = Math.min(limit ?? Infinity, m.width) * pos.a
          const h = (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) * pos.d
          boxes.set(text, new DOMRect(point.x - w / 2, point.y - h / 2, w, h))
          const all = [...boxes.values()]
          const clear = all.every((r, i) => r.left >= 0 && r.top >= 0 && r.right <= node.width && r.bottom <= node.height &&
            all.slice(i + 1).every(b => r.right <= b.left || b.right <= r.left || r.bottom <= b.top || b.bottom <= r.top))
          node.dataset.visibleIds = clear ? innerWidth + ':' + boxes.size : '遮挡'
        }
      })
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 844 })
        await expect(canvas).toHaveAttribute('data-visible-ids', width + ':12')
        await checkGeometry(page)
      }
      const names = await page.locator('.scene-results li').allTextContents()
      expect(new Set(names)).toEqual(new Set(roster.map(row => '李欣（' + row.employeeId + '）')))
      expect(await progress(page)).toBe(saved)
    }
  })

  test('全部绘制场景逐一开抽，切回经典舞台完整保留流水及姓名', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', e => errors.push(e.message))
    await gotoFresh(page, { storage: initial })
    await page.locator('.prize-item').first().click()
    for (const [index, { id }] of painted.entries()) {
      // 四个默认奖项依次够抽 5、5、2、2 轮，抽完换下一个。
      const next = [0, 5, 10, 12].indexOf(index)
      if (next > 0) await page.locator('.prize-item').nth(next).click()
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
    const log: { winnerNames: string[] }[] = JSON.parse(saved!).drawLog
    await page.locator('.appearance-btn').click()
    await selectScene(page, 'original')
    await expect(page.locator('.element.prize')).toHaveCount(log.flatMap(round => round.winnerNames).length)
    await selectScene(page, 'corona')
    await expect(page.locator('.scene-results li')).toHaveText(log.at(-1)!.winnerNames)
    expect(await progress(page)).toBe(saved)
    expect(errors).toEqual([])
  })

  test('星光名片四种形态与光效同步，开抽、重放和换场保留同一轮结果', async ({ page }) => {
    const wide = { width: 1440, height: 900 }
    const narrow = { width: 720, height: 600 }
    const regions = [
      '.lottery-header', '.stage-topbar-right', '.evolution-prize',
      '.lottery-view-controls', '.lottery-win-banner', '.element.winner-current',
    ]
    const backdrop = page.locator('.evolution-backdrop')
    const prize = page.locator('.evolution-prize')
    await page.setViewportSize(wide)
    await gotoFresh(page, { storage: initial })
    await page.locator('.appearance-btn').click()
    await expect(page.locator('[data-scene-id]')).toHaveCount(SCENES.length)
    await selectScene(page, 'evolution')
    const population = await page.locator('#container .element').count()
    await expect(backdrop).toBeVisible()
    await expect(backdrop).toHaveAttribute('data-layout', 'sphere')
    await page.getByRole('button', { name: '3D 形态与动效', exact: true }).click()
    for (const layout of ['helix', 'grid', 'table']) {
      await page.locator('.layout-' + layout).click()
      await phase(page, 'idle')
      await expect(backdrop).toHaveAttribute('data-layout', layout)
    }
    await page.locator('.drawer-close').click()
    await expect(prize).toContainText(/三等奖[\s\S]*10/)
    await checkGeometry(page, regions)
    await page.setViewportSize(narrow)
    await page.locator('#primaryCta').click()
    await phase(page, 'spinning')
    await expect(backdrop).toHaveAttribute('data-layout', 'sphere')
    await expect(prize).toBeVisible()
    await checkGeometry(page, regions)
    await page.locator('#primaryCta').click()
    await phase(page, 'presenting')
    const saved = await progress(page)
    const winners: string[] = JSON.parse(saved!).drawLog[0].winnerIds
    const cards = page.locator('.element.winner-current:visible')
    await expect(cards).toHaveCount(10)
    await expect(prize).toBeHidden()
    await expect(page.locator('.lottery-win-banner')).toBeVisible()
    await checkGeometry(page, regions)
    await page.setViewportSize(wide)
    await page.getByText('重放揭晓').click()
    await phase(page, 'presenting')
    expect(await progress(page)).toBe(saved)
    await checkGeometry(page, regions)
    await page.locator('.appearance-btn').click()
    for (const id of ['original', 'evolution', 'corona', 'evolution'] as const) {
      await selectScene(page, id)
      await phase(page, 'presenting')
      if (isCardScene(id)) {
        await expect(page.locator('#container .element')).toHaveCount(population)
        await expect(cards).toHaveCount(winners.length)
        const ids = await cards.evaluateAll(items => items.map(el => el.getAttribute('data-card-id')))
        expect(new Set(ids)).toEqual(new Set(winners))
      }
      expect(await progress(page)).toBe(saved)
    }
  })

  test('星光名片仅在球面分批展示，平铺、经典舞台和实际抽取都使用完整名单', async ({ page }) => {
    const roster = Array.from({ length: 601 }, (_, i) => '嘉宾' + (i + 1))
    await gotoFresh(page, { storage: {
      ___lottery_appearance___: JSON.stringify({ sceneId: 'evolution', autoShowcase: false }),
      ___lottery_config___: JSON.stringify({
        version: 1, headerTitle: '年度盛典', roster,
        prizes: [{ name: '幸运奖', count: 20, everyTimeGet: 10 }],
      }),
    } })
    const visible = page.locator('#container .element:visible')
    await expect(visible).toHaveCount(201)
    await expect(page.locator('.sphere-batch-hint')).toBeVisible()
    await page.locator('.appearance-btn').click()
    const selected = page.getByRole('button', { name: '星光名片', exact: true, pressed: true })
    await expect(selected).toHaveAttribute('data-scene-id', 'evolution')
    await page.getByRole('button', { name: '3D 形态与动效', exact: true }).click()
    await page.locator('.layout-table').click()
    await expect(visible).toHaveCount(601)
    await page.locator('.layout-sphere').click()
    await expect(visible).toHaveCount(201)
    await selectScene(page, 'original')
    await expect(visible).toHaveCount(601)
    await selectScene(page, 'evolution')
    await expect(visible).toHaveCount(201)
    await page.locator('.drawer-close').click()
    await drawOneRound(page)
    const saved = await progress(page)
    const { poolIds, winnerIds } = JSON.parse(saved!).drawLog[0]
    const ids = await page.locator('#container .element').evaluateAll(items => items.map(el => el.getAttribute('data-card-id')))
    expect(poolIds).toEqual(ids)
    const winners = page.locator('.winner-current:visible')
    await expect(winners).toHaveCount(10)
    expect(new Set(await winners.evaluateAll(items => items.map(el => el.getAttribute('data-card-id'))))).toEqual(new Set(winnerIds))
    await page.getByText('重放揭晓').click()
    await phase(page, 'presenting')
    await expect(winners).toHaveCount(10)
    expect(await progress(page)).toBe(saved)
  })

  test('恢复跟随场景后按当前场景配色，清除手选覆盖并保留同一轮结果', async ({ page }) => {
    await gotoFresh(page, { storage: initial })
    await drawOneRound(page)
    const saved = await progress(page)
    await page.getByText('切换场景').click()
    const advanced = page.getByRole('button', { name: '高级设置', exact: true })
    const follow = page.getByRole('button', { name: '跟随场景', exact: true })
    const html = page.locator('html')
    await advanced.click()
    const focus = page.getByRole('checkbox', { name: '演出专注模式' })
    await expect(focus).toBeChecked()
    await focus.uncheck()
    await expect(follow).toHaveAttribute('aria-pressed', 'true')
    // 固定当前推荐色也算手选，换场时应保持不变。
    await page.locator('.drawer-theme-btn.theme-obsidian').click()
    await expect(follow).toHaveAttribute('aria-pressed', 'false')
    await page.locator('.drawer-custom-toggle').click()
    await page.getByRole('button', { name: '活力橙' }).click()
    await selectScene(page, 'landscape')
    await expect(html).toHaveAttribute('data-theme', 'obsidian')
    await expect(html).toHaveAttribute('data-custom-colors', 'on')
    await follow.click()
    await expect(follow).toHaveAttribute('aria-pressed', 'true')
    await expect(html).toHaveAttribute('data-theme', 'paper')
    await expect(html).not.toHaveAttribute('data-custom-colors', /.+/)
    await expect(html).toHaveAttribute('data-focus-mode', 'off')
    await expect(page.locator('.scene-results li')).toHaveText(JSON.parse(saved!).drawLog[0].winnerNames)
    expect(await progress(page)).toBe(saved)
    await waitReloadReady(page)
    await expect(html).toHaveAttribute('data-theme', 'paper')
    await expect(html).not.toHaveAttribute('data-custom-colors', /.+/)
    await page.locator('.appearance-btn').click()
    await selectScene(page, 'fireworks')
    await expect(html).toHaveAttribute('data-theme', 'cyan')
  })

  test('按奖项设置可跨刷新，双屏选奖自动换场并同步配色与分组', async ({ page }) => {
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
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'obsidian')
    await control.locator('.control-prize').last().click()
    await expect(page.locator('#container')).toHaveAttribute('data-scene', 'fireworks')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'cyan')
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

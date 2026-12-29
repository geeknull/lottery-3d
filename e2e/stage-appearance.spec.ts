import { test, expect, type Page } from '@playwright/test'
import { gotoFresh, drawOneRound, closeBanner, waitStageReady, waitReloadReady } from './helpers'
import { SCENES } from '../src/views/lottery/stage/catalog'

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

test('新用户看到恒星日冕，切回经典舞台保留默认配色、自动轮播和布局', async ({ page }) => {
  await page.goto('/')
  await waitStageReady(page)
  await expect(page.locator('#container')).toHaveAttribute('data-scene', 'corona')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'obsidian')
  await page.locator('.appearance-btn').click()
  await page.locator('[data-scene-id="original"]').click()
  await page.locator('.drawer-close').click()
  await waitStageReady(page)

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'classic')
  await expect(page.locator('html')).toHaveAttribute('data-theme-style', 'cyber')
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

test('恢复默认外观保留活动配置、音频和已定格的中奖结果，刷新后仍跟随场景', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const config = JSON.stringify({
    version: 1, headerTitle: '年度庆典', roster: ['小林', '小张', '小周', '小陈'],
    prizes: [{ name: '幸运奖', count: 2, everyTimeGet: 1 }],
  })
  await gotoFresh(page, { storage: {
    ___lottery_config___: config,
    ___lottery_sound___: 'off',
    ___lottery_music_preset___: 'neo-chinese',
    ___lottery_appearance___: JSON.stringify({ sceneId: 'evolution', autoShowcase: false, prizeDock: 'left', focusMode: false }),
    ___lottery_theme___: 'festive',
    ___lottery_custom_colors___: '{"accent":"#ff7700"}',
  } })
  const reset = page.getByRole('button', { name: '恢复默认外观', exact: true })
  const scope = page.locator('.scene-scope input')
  const progress = () => page.evaluate(() => localStorage.getItem('___lottery___'))
  await page.locator('#primaryCta').click()
  await expect(page.locator('.lottery-wrap')).toHaveAttribute('data-stage-phase', 'spinning')
  await page.locator('.appearance-btn').click()
  await expect(reset).toBeDisabled()
  await page.locator('.drawer-close').click()
  await page.locator('#primaryCta').click()
  await expect(page.locator('.lottery-wrap')).toHaveAttribute('data-stage-phase', 'presenting')
  await closeBanner(page)
  const saved = await progress()
  await page.locator('.appearance-btn').click()
  await scope.check()
  await reset.click()
  await expect(page.locator('.confirm-dialog')).toContainText('保留活动配置')
  await page.keyboard.press('Escape')
  await expect(page.locator('.confirm-dialog')).toHaveCount(0)
  await expect(scope).toBeChecked()
  await expect(page.locator('#container')).toHaveAttribute('data-scene', 'evolution')
  await expect(page.locator('html')).toHaveAttribute('data-custom-colors', 'on')

  await reset.click()
  await page.getByRole('button', { name: '恢复外观', exact: true }).click()
  await expect(page.locator('#container')).toHaveAttribute('data-scene', 'corona')
  await expect(page.locator('.scene-results li')).toHaveText(JSON.parse(saved!).drawLog[0].winnerNames)
  await expect(scope).not.toBeChecked()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'obsidian')
  await expect(page.locator('html')).not.toHaveAttribute('data-custom-colors', 'on')
  await expect(page.locator('html')).toHaveAttribute('data-prize-dock', 'bottom')
  await expect(page.locator('html')).toHaveAttribute('data-focus-mode', 'on')
  expect(await progress()).toBe(saved)
  expect(await page.evaluate(() => [
    localStorage.getItem('___lottery_config___'), localStorage.getItem('___lottery_sound___'),
    localStorage.getItem('___lottery_music_preset___'), localStorage.getItem('___lottery_countdown___'),
  ])).toEqual([config, 'off', 'neo-chinese', 'off'])

  await waitReloadReady(page)
  await expect(page.locator('#container')).toHaveAttribute('data-scene', 'corona')
  await expect(page.locator('.prize-item-count-text').last()).toHaveText('已抽 1/2')
  await page.locator('.appearance-btn').click()
  await page.getByRole('button', { name: '千里江山', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'paper')
  await expect(page.locator('html')).not.toHaveAttribute('data-custom-colors', 'on')
})

test('开场默认 3D 球体，右侧无遮罩外观抽屉可实时切 4 种 3D 形态、主题与元素位置且不清空进度', async ({ page }) => {
  await gotoFresh(page)

  // 开场默认 3D 球体 + 经典赛博 + 底部横排 + 底部操作栏
  await expect.poll(() => getCurrent3dLayout(page)).toBe('sphere')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'classic')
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
  await drawer.getByRole('button', { name: '3D 形态与动效', exact: true }).click()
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

  // 主题「盛典红金」与布局完全独立，切布局不会覆盖已选主题
  await drawer.getByRole('button', { name: '高级设置', exact: true }).click()
  await drawer.locator('.drawer-style-btn.style-stage').click()
  await drawer.locator('.drawer-theme-btn.theme-festive').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'festive')

  await drawer.getByRole('button', { name: '布局设置', exact: true }).click()
  const prizeGroup = drawer.getByRole('group', { name: '奖项列表位置' })
  const actionGroup = drawer.getByRole('group', { name: '抽奖操作栏位置' })
  const titleGroup = drawer.getByRole('group', { name: '活动标题位置' })

  // 奖项居左时，操作栏支持「底部居中」与「随左侧栏」切换，且主题保持 festive
  await prizeGroup.getByRole('button', { name: '左侧' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'festive')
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
  await expect(titleGroup.getByRole('button', { name: '居中' })).toHaveAttribute('aria-pressed', 'false')
  await expect(titleGroup.getByRole('button', { name: '左上' })).toHaveAttribute('aria-pressed', 'true')
  await expect(actionGroup.getByRole('button', { name: '随左侧栏' })).toBeDisabled()

  // 切回 3D 螺旋卷并刷新，验证开场形态、主题、布局与已抽进度全部保留
  await drawer.locator('.layout-helix').click()
  await expect.poll(() => getCurrent3dLayout(page)).toBe('helix')
  await drawer.locator('.drawer-close').click()
  await expect(drawer).toHaveCount(0)

  await waitReloadReady(page)
  await expect.poll(() => getCurrent3dLayout(page)).toBe('helix')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'festive')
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
    await drawer.getByRole('button', { name: '布局设置', exact: true }).click()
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

test('风格×配色二级切换、折叠式三色槽自定义颜色、独立星空与独立音效开关可实时生效且不清空进度', async ({ page }) => {
  await gotoFresh(page)

  // 先抽一轮留下正式进度，确认改风格、自定义颜色、星空都不会清空已抽结果
  await drawOneRound(page)
  await closeBanner(page)
  await expect(page.locator('.prize-item-count-text').last()).toHaveText('已抽 10/20')

  // 顶栏音效快捷按钮独立于背景音乐，点击可单独静音并持久化
  const soundBtn = page.locator('.sound-box')
  const musicBtn = page.locator('.music-box')
  await expect(soundBtn).toHaveAttribute('aria-pressed', 'true')
  await expect(musicBtn).toHaveAttribute('aria-pressed', 'false')
  await soundBtn.click()
  await expect(soundBtn).toHaveAttribute('aria-pressed', 'false')
  await expect(musicBtn).toHaveAttribute('aria-pressed', 'false')
  await soundBtn.click()
  await expect(soundBtn).toHaveAttribute('aria-pressed', 'true')

  await page.locator('.appearance-btn').click()
  const drawer = page.locator('.appearance-drawer')
  await expect(drawer).toBeVisible()

  // 当前在默认霓虹赛博风格，只展示该风格的 4 套精选配色，且「自定义颜色」默认折叠
  await drawer.getByRole('button', { name: '高级设置', exact: true }).click()
  await expect(drawer.locator('.drawer-theme-btn')).toHaveCount(4)
  const customToggle = drawer.locator('.drawer-custom-toggle')
  await expect(customToggle).toHaveAttribute('aria-expanded', 'false')
  await expect(drawer.locator('.drawer-custom-panel')).toHaveCount(0)

  // 切到剧场光影风格，验证翡翠鎏金
  await drawer.locator('.drawer-style-btn.style-stage').click()
  await expect(drawer.locator('.drawer-theme-btn')).toHaveCount(4)
  await drawer.locator('.drawer-theme-btn.theme-emerald').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'emerald')
  await expect(page.locator('html')).toHaveAttribute('data-theme-style', 'stage')

  // 切换到「简约实体」风格，按色系桥接自动切到宣纸素白，并展示 4 套精选配色
  await drawer.locator('.drawer-style-btn.style-matte').click()
  await expect(drawer.locator('.drawer-theme-btn')).toHaveCount(4)
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'paper')
  await expect(page.locator('html')).toHaveAttribute('data-theme-style', 'matte')
  await expect(page.locator('html')).toHaveAttribute('data-color-scheme', 'light')
  await expect.poll(async () => Number(
    await page.locator('.stage-lights').evaluate(el => getComputedStyle(el).opacity),
  )).toBe(0)

  // 依次验证其他三套简约实体皮肤：晴空雾灰 / 朱红纸金 / 曜石素黑
  for (const [id, scheme] of [['slate', 'light'], ['crimson', 'dark'], ['obsidian', 'dark']] as const) {
    await drawer.locator(`.drawer-theme-btn.theme-${id}`).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', id)
    await expect(page.locator('html')).toHaveAttribute('data-theme-style', 'matte')
    await expect(page.locator('html')).toHaveAttribute('data-color-scheme', scheme)
  }

  // 切回「剧场光影」应记住刚才选过的「翡翠鎏金」
  await drawer.locator('.drawer-style-btn.style-stage').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'emerald')

  // 展开「自定义颜色」，依次定制 舞台底色 + 强调色 + 中奖卡色
  await customToggle.click()
  await expect(customToggle).toHaveAttribute('aria-expanded', 'true')
  await expect(drawer.locator('.drawer-custom-panel')).toBeVisible()

  await drawer.getByRole('group', { name: '舞台底色' }).getByRole('button', { name: '纯白净底' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-color-scheme', 'light')
  await expect(page.locator('html')).toHaveAttribute('data-custom-colors', 'on')

  await drawer.getByRole('group', { name: '强调色' }).getByRole('button', { name: '活力橙' }).click()
  await drawer.getByRole('group', { name: '中奖卡色' }).getByRole('button', { name: '喜庆中国红' }).click()
  await expect(customToggle).toContainText('已自定 3 项')
  const winnerBg = await page.evaluate(() => document.documentElement.style.getPropertyValue('--winner-bg-1'))
  expect(winnerBg).toBe('#991b1b')

  // 独立背景星空开关：关闭 / 开启
  await drawer.getByRole('button', { name: '3D 形态与动效', exact: true }).click()
  const starsGroup = drawer.getByRole('group', { name: '背景星空' })
  await starsGroup.getByRole('button', { name: '关闭' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-backdrop-stars', 'off')
  await starsGroup.getByRole('button', { name: '开启' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-backdrop-stars', 'on')

  // 刷新后验证三色槽自定义颜色、背景星空与已抽进度全部保留
  await waitReloadReady(page)
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'emerald')
  await expect(page.locator('html')).toHaveAttribute('data-custom-colors', 'on')
  await expect(page.locator('html')).toHaveAttribute('data-color-scheme', 'light')
  await expect(page.locator('html')).toHaveAttribute('data-backdrop-stars', 'on')
  await expect(page.locator('.prize-item-count-text').last()).toHaveText('已抽 10/20')

  // 重新打开外观抽屉，验证点选其他预设配色会直接覆盖清空自定义颜色
  await page.locator('.appearance-btn').click()
  await expect(drawer).toBeVisible()
  await drawer.getByRole('button', { name: '高级设置', exact: true }).click()
  await expect(drawer.getByRole('button', { name: '跟随场景', exact: true })).toHaveAttribute('aria-pressed', 'false')
  await expect(drawer.locator('.drawer-custom-toggle')).toContainText('已自定 3 项')
  await drawer.locator('.drawer-theme-btn.theme-festive').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'festive')
  await expect(page.locator('html')).not.toHaveAttribute('data-custom-colors', /.+/)
  await expect(page.locator('html')).toHaveAttribute('data-color-scheme', 'dark')
  await expect(drawer.locator('.drawer-custom-toggle')).toContainText('跟随主题')
  await drawer.getByRole('button', { name: '3D 形态与动效', exact: true }).click()
  await drawer.getByRole('group', { name: '背景星空' }).getByRole('button', { name: '跟随主题' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-backdrop-stars', 'auto')

  // 验证四套霓虹赛博皮肤均启用四边流光、关闭舞台光晕，且三组风格对等（无特例排布按钮）
  await drawer.locator('.drawer-style-btn.style-cyber').click()
  await expect(drawer.locator('.drawer-theme-btn')).toHaveCount(4)
  await expect(drawer.locator('.drawer-classic-preset-btn')).toHaveCount(0)
  for (const id of ['amber', 'synthwave', 'matrix', 'classic'] as const) {
    await drawer.locator(`.drawer-theme-btn.theme-${id}`).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', id)
    await expect(page.locator('html')).toHaveAttribute('data-theme-style', 'cyber')
    await expect(page.locator('.prize-item.shine .classic-line')).toHaveCount(4)
  }
  await expect.poll(async () => Number(
    await page.locator('.stage-light-halo').evaluate(el => getComputedStyle(el).opacity),
  )).toBe(0)
})

test('外观抽屉优先显示场景，桌面与窄屏下收起和展开设置均无溢出或重叠', async ({ page }) => {
  await gotoFresh(page)
  const drawer = page.locator('.appearance-drawer')
  const sections = ['3D 形态与动效', '布局设置', '高级设置'].map(name =>
    drawer.getByRole('button', { name, exact: true }))
  const checkDrawer = async () => {
    const bounds = await getRect(page, '.appearance-drawer')
    expect(bounds.left).toBeGreaterThanOrEqual(0)
    expect(bounds.right).toBeLessThanOrEqual(page.viewportSize()!.width + 1)
    const reset = await getRect(page, '.drawer-reset')
    expect(overlaps(reset, await getRect(page, '.drawer-header h2'))).toBe(false)
    expect(overlaps(reset, await getRect(page, '.drawer-header p'))).toBe(false)
    expect(overlaps(reset, await getRect(page, '.drawer-close'))).toBe(false)
    expect(reset.right).toBeLessThanOrEqual(bounds.right)
    const body = drawer.locator('.drawer-body')
    expect(await body.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    const controls = await body.locator('button, .drawer-label, .drawer-toggle').evaluateAll(items =>
      items.map(el => ({
        name: el.getAttribute('aria-label') || el.textContent,
        rect: el.getBoundingClientRect().toJSON() as Rect,
      })))
    const collisions = controls.flatMap(({ name, rect }, i) => controls.slice(i + 1)
      .filter(other => overlaps(rect, other.rect)).map(other => [name, other.name]))
    expect(collisions).toEqual([])
  }
  for (const vp of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }, { width: 1280, height: 600 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(vp)
    await page.locator('.appearance-btn').click()
    await expect(drawer.locator('.scene-options button')).toHaveCount(SCENES.length)
    for (const section of sections) await expect(section).toHaveAttribute('aria-expanded', 'false')
    await expect(drawer.locator('.drawer-layout-btn, .drawer-theme-btn, .drawer-seg')).toHaveCount(0)
    if (vp.height >= 720) await expect(sections[2]).toBeInViewport({ ratio: 0.99 })
    await checkDrawer()
    for (const section of sections) await section.click()
    await drawer.locator('.drawer-custom-toggle').click()
    await expect(drawer.locator('.drawer-custom-panel')).toBeInViewport({ ratio: 0.99 })
    for (const section of sections) await expect(section).toHaveAttribute('aria-expanded', 'true')
    await checkDrawer()
    await drawer.locator('.drawer-close').click()
  }
})

test('经典舞台星空在窗口仅高度变化时同步调整绘图尺寸', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await gotoFresh(page, { storage: {
    ___lottery_appearance___: JSON.stringify({ sceneId: 'original', autoShowcase: false, backdropStars: 'on' }),
  } })
  const sky = page.locator('canvas.lottery-depth-field')
  await expect(sky).toHaveAttribute('height', '800')
  await page.setViewportSize({ width: 1280, height: 620 })
  await expect(sky).toHaveAttribute('height', '620')
  await expect(sky).toHaveAttribute('width', '1280')
})

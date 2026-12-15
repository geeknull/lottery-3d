import { readFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import { gotoFresh, drawOneRound, closeBanner, openMoreTool, waitStageReady, waitReloadReady, REDUCED_MOTION } from './helpers'

test.describe('抽奖核心流程', () => {
  test('抽奖后剩余数量减少、卡片中奖染色、横幅展示', { tag: '@smoke' }, async ({ page }) => {
    await gotoFresh(page)
    // 默认选中最后一个奖项（三等奖，每轮 10 人）
    await expect(page.locator('.prize-item-count-text').last()).toHaveText('已抽 0/20')
    await expect(page.locator('.prize-item-remaining').last()).toHaveText('剩余 20')
    const progress = page.locator('.prize-item').last().getByRole('progressbar')
    await expect(progress).toHaveAttribute('aria-valuenow', '0')
    await expect(progress).toHaveAttribute('aria-valuemax', '20')

    await drawOneRound(page)

    // 揭晓横幅出现且有 10 个中奖人
    await expect(page.locator('.lottery-win-banner')).toBeVisible()
    await expect(page.locator('.banner-winner')).toHaveCount(10)
    await closeBanner(page)

    // 已抽完成度、剩余数量与中奖染色同步
    await expect(page.locator('.prize-item-count-text').last()).toHaveText('已抽 10/20')
    await expect(page.locator('.prize-item-remaining').last()).toHaveText('剩余 10')
    await expect(progress).toHaveAttribute('aria-valuenow', '10')
    await expect(page.locator('.element.prize')).toHaveCount(10)
  })

  test('刷新后抽奖进度恢复', { tag: '@smoke' }, async ({ page }) => {
    await gotoFresh(page)
    await drawOneRound(page)
    await closeBanner(page)
    await expect(page.locator('.prize-item-count-text').last()).toHaveText('已抽 10/20')

    await waitReloadReady(page)
    await expect(page.locator('.prize-item-count-text').last()).toHaveText('已抽 10/20')
    await expect(page.locator('.element.prize')).toHaveCount(10)
  })
})

test.describe('重置抽奖进度', () => {
  test.use(REDUCED_MOTION)

  test('取消保留抽奖记录，确认后只清空本场进度', async ({ page }) => {
    const storage = {
      ___lottery_config___: JSON.stringify({
        version: 1, headerTitle: '年会抽奖',
        prizes: [{ name: '幸运奖', count: 2, everyTimeGet: 1 }],
        roster: ['小张', '小王', '小李'],
      }),
      ___lottery_appearance___: JSON.stringify({ sceneId: 'landscape' }),
      ___lottery_theme___: 'festive',
      ___lottery_custom_colors___: JSON.stringify({ accent: '#ffaa55' }),
      ___lottery_music_preset___: 'neo-chinese',
      ___lottery_rejected___: JSON.stringify({ at: 1, reason: 'invalid-json', raw: '旧存档' }),
    }
    await gotoFresh(page, { storage })
    await drawOneRound(page)
    await closeBanner(page)

    const before = await page.evaluate(() => localStorage.getItem('___lottery___'))
    expect(JSON.parse(before!).drawLog).toHaveLength(1)
    await page.locator('.config-btn').click()
    const reset = page.getByRole('button', { name: '重置抽奖进度', exact: true })
    await reset.click()
    await page.locator('.confirm-btns').getByRole('button', { name: '取消' }).click()
    expect(await page.evaluate(() => localStorage.getItem('___lottery___'))).toBe(before)

    await reset.click()
    await waitReloadReady(page, () => page.locator('.confirm-btns button.primary').click())
    await expect(page.locator('.prize-item-count-text')).toHaveText('已抽 0/2')
    await expect(page.locator('.lottery-header')).toHaveText('年会抽奖')
    await expect(page.locator('#container')).toHaveAttribute('data-scene', 'landscape')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'festive')
    expect(await page.evaluate(() => ({ ...localStorage }))).toMatchObject(storage)
    expect(await page.evaluate(() => localStorage.getItem('___lottery___'))).toBeNull()
    await drawOneRound(page)
    const restarted = await page.evaluate(() => JSON.parse(localStorage.getItem('___lottery___')!))
    expect(restarted.drawLog).toHaveLength(1)
    expect(restarted.cardListWinAll).toHaveLength(1)
  })
})

test.describe('中奖作废与补抽', () => {
  test.use(REDUCED_MOTION)

  test('作废中奖名额退回，可补抽出新的人', async ({ page }) => {
    await gotoFresh(page)
    // 用特等奖（每轮 1 人）便于断言
    await page.locator('.prize-item').first().click()
    await expect(page.locator('.prize-item').first()).toHaveClass(/shine/)
    await waitStageReady(page)
    await drawOneRound(page)
    await closeBanner(page)
    await expect(page.locator('.prize-item-count-text').first()).toHaveText('已抽 1/5')

    // 打开中奖名单作废（不退回奖池）
    await page.locator('.icon-action:has-text("展示中奖")').click()
    const voidName = (await page.locator('.prize-win-user-name').first().textContent())?.replace('✖', '').trim()
    // 键盘可达：作废按钮是真正的 button，能聚焦并用回车触发（非 hover-only 的 <i>）
    const voidBtn = page.locator('.void-btn').first()
    await voidBtn.focus()
    await expect(voidBtn).toBeFocused()
    await page.keyboard.press('Enter')
    await page.locator('.void-confirm-btns button').nth(1).click() // TA 不再参与
    await expect(page.locator('.prize-item-count-text').first()).toHaveText('已抽 0/5')
    await page.locator('.show-all-win-user .close-btn').click()

    // 示例名单有同名者，用流水 ID 核对补抽资格，另行检查展示姓名。
    await drawOneRound(page)
    await closeBanner(page)
    await page.locator('.icon-action:has-text("展示中奖")').click()
    const newName = (await page.locator('.prize-win-user-name').first().textContent())?.replace('✖', '').trim()
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('___lottery___')!))
    const [first, removed, replacement] = saved.drawLog
    expect(first.winnerNames).toEqual([voidName])
    expect(removed).toMatchObject({ type: 'void', note: '不再参与', winnerIds: first.winnerIds })
    expect(saved.cardListExcluded).toEqual(first.winnerIds)
    expect(replacement.poolIds).not.toContain(first.winnerIds[0])
    expect(replacement.winnerIds).not.toEqual(first.winnerIds)
    expect(replacement.winnerNames).toEqual([newName])
    expect(saved.cardListWinAll).toEqual(replacement.winnerIds)
  })
})

test.describe('可验证公平与历史', () => {
  test.use(REDUCED_MOTION)

  test('抽奖后公平性面板自验证通过，历史记录该轮', async ({ page }) => {
    await gotoFresh(page)
    await drawOneRound(page)
    await closeBanner(page)

    // 公平性自验证
    await openMoreTool(page, '.fairness-btn')
    await page.locator('button:has-text("立即自验证")').click()
    await expect(page.locator('.verify-result.ok')).toBeVisible()
    await page.locator('.lottery-fairness .close-btn').click()

    // 历史时间线记录了这一轮抽奖
    await openMoreTool(page, '.history-btn')
    await expect(page.locator('.history-item.type-draw')).toHaveCount(1)
  })
})

test.describe('撤销整轮', () => {
  test.use(REDUCED_MOTION)

  test('撤销后名额退回、卡片去染色', { tag: '@smoke' }, async ({ page }) => {
    await gotoFresh(page)
    await drawOneRound(page)
    await closeBanner(page)
    await expect(page.locator('.prize-item-count-text').last()).toHaveText('已抽 10/20')
    await expect(page.locator('.element.prize')).toHaveCount(10)

    await page.locator('.icon-action:has-text("撤销")').click()
    await page.locator('.confirm-btns button.primary').click()
    await expect(page.locator('.prize-item-count-text').last()).toHaveText('已抽 0/20')
    await expect(page.locator('.element.prize')).toHaveCount(0)
  })
})

test.describe('快捷键与主题', () => {
  test('空格控制开始/停止抽奖', async ({ page }) => {
    await gotoFresh(page)
    await page.keyboard.press('Space')
    await expect(page.locator('#primaryCta')).toHaveText('停 !', { timeout: 20_000 })
    await page.keyboard.press('Space')
    await expect(page.locator('.lottery-wrap')).toHaveAttribute('data-stage-phase', 'presenting', { timeout: 20_000 })
    await closeBanner(page)
    await expect(page.locator('.prize-item-count-text').last()).toHaveText('已抽 10/20')
  })

  test('切换主题改变 data-theme 并持久化', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await gotoFresh(page)
    await page.locator('.appearance-btn').click()
    await page.getByRole('button', { name: '高级设置', exact: true }).click()
    await page.locator('.drawer-style-btn.style-stage').click()
    await page.locator('.drawer-theme-btn.theme-festive').click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'festive')

    await page.locator('.appearance-drawer .drawer-close').click()
    await waitReloadReady(page)
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'festive')
  })
})

test.describe('双屏控制', () => {
  test.use(REDUCED_MOTION)

  test('控制窗遥控展示窗完成一轮抽奖', async ({ page }) => {
    await gotoFresh(page)

    // 从展示窗打开带配对标识的控制窗。
    const popup = page.waitForEvent('popup')
    await page.locator('.dual-screen-btn').click()
    const control = await popup

    // 连上：已连接 + 奖项列表 + 展示窗自动隐藏操作 UI
    await expect(control.locator('.control-conn')).toHaveText('● 已连接')
    await expect(control.locator('.control-prize')).toHaveCount(4)
    await expect(page.locator('.lottery-wrap')).toHaveClass(/control-active/)

    // 控制窗选三等奖 → 开始（按钮镜像 spinning）→ 停
    await control.locator('.control-prize').nth(3).click()
    await expect(control.locator('.control-prize').nth(3)).toHaveClass(/selected/)
    await expect(control.locator('.control-cta')).toBeEnabled()
    await control.locator('.control-cta').click()
    await expect(control.locator('.control-cta')).toContainText('停', { timeout: 8000 })
    await control.locator('.control-cta').click()

    // 中奖名单回传控制窗 + 剩余数同步
    await expect(control.locator('.control-reveal .cr-title')).toHaveText('最近中奖 · 三等奖', { timeout: 12_000 })
    await expect(control.locator('.control-prize').nth(3).locator('.cp-remain')).toHaveText('剩余 10')
    await expect(control.locator('.control-prize').nth(3).locator('.cp-drawn')).toHaveText('已抽 10/20')

    // 关闭控制窗 → 展示窗恢复操作 UI
    await control.close()
    await expect(page.locator('.lottery-wrap')).not.toHaveClass(/control-active/, { timeout: 12_000 })
  })
})

test.describe('中奖名单与流水 CSV 导出', () => {
  test.use(REDUCED_MOTION)

  test('导出中奖名单与抽奖流水 CSV 均带 BOM 且转义公式前缀与逗号', async ({ page }) => {
    // 名字同时含公式前缀(=)与逗号，确保两类导出都走到转义分支；
    // 每轮抽满全部 3 人，保证这个名字必进中奖名单（不受随机影响）
    const evilName = '=坑,组长'
    await gotoFresh(page, {
      storage: {
        ___lottery_config___: JSON.stringify({
          version: 1,
          headerTitle: '测试抽奖',
          prizes: [{ name: '一等奖', count: 3, everyTimeGet: 3 }],
          roster: [evilName, '张三', '李四'],
        }),
      },
    })

    // 抽一轮，3 人全中
    await drawOneRound(page)
    await closeBanner(page)

    // 1. 配置面板导出中奖名单 CSV
    await page.locator('.config-btn').click()
    const [winnersDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('button:has-text("导出中奖名单 CSV")').click(),
    ])
    const winnersContent = readFileSync(await winnersDownload.path(), 'utf-8')
    expect(winnersContent.startsWith('﻿')).toBe(true)
    expect(winnersContent).toContain('奖项,姓名')
    expect(winnersContent).toContain('一等奖,"\'=坑,组长"')
    await page.locator('.lottery-config-panel .close-btn').click()

    // 2. 历史面板导出抽奖流水 CSV
    await openMoreTool(page, '.history-btn')
    const [historyDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('.lottery-history .export-btn').click(),
    ])
    const historyContent = readFileSync(await historyDownload.path(), 'utf-8')
    expect(historyContent.startsWith('﻿')).toBe(true)
    expect(historyContent).toContain(',抽奖,一等奖,"\'=坑,组长",')
  })
})

test.describe('对话框键盘可达', () => {
  test.use(REDUCED_MOTION)

  test('Escape 关闭配置/公平/历史面板', { tag: '@smoke' }, async ({ page }) => {
    await gotoFresh(page)

    await page.locator('.config-btn').click()
    await expect(page.locator('.lottery-config-panel')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('.lottery-config-panel')).toHaveCount(0)

    await openMoreTool(page, '.fairness-btn')
    await expect(page.locator('.lottery-fairness')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('.lottery-fairness')).toHaveCount(0)

    await openMoreTool(page, '.history-btn')
    await expect(page.locator('.lottery-history')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('.lottery-history')).toHaveCount(0)
  })

  test('确认框叠加时 Escape 不穿透关掉底层配置面板', async ({ page }) => {
    await gotoFresh(page)
    await page.locator('.config-btn').click()
    await page.locator('.title-input').fill('改个标题触发确认')
    await page.locator('.panel-actions .primary').click()
    await expect(page.locator('.confirm-dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    // Escape 被确认框守卫拦下：底层配置面板仍在
    await expect(page.locator('.lottery-config-panel')).toBeVisible()
  })
})

test.describe('背景音乐', () => {
  test.use(REDUCED_MOTION)

  test('桌面和窄屏均能完整显示自动选曲和五个曲风的名称与说明', async ({ page }) => {
    await gotoFresh(page, { storage: { ___lottery_music_preset___: 'game-show' } })
    await page.locator('.config-btn').click()
    const options = page.locator('.music-preset-option')
    await expect(options).toHaveCount(6)
    const selected = page.locator('.music-preset-option[aria-pressed="true"]')
    await expect(selected.locator('.music-preset-name')).toHaveText('临界心跳')
    await expect(selected.locator('.music-preset-desc')).toHaveText('低频心跳，倒数加速后骤停')
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 844 })
      await expect(options.first()).toBeVisible()
      const fits = await options.evaluateAll(buttons => buttons.every(button => {
        const rect = button.getBoundingClientRect()
        const title = button.querySelector('.music-preset-name')!.getBoundingClientRect()
        const desc = button.querySelector('.music-preset-desc')!.getBoundingClientRect()
        return rect.left >= 0 && rect.right <= window.innerWidth &&
          button.scrollWidth <= button.clientWidth && title.bottom <= desc.top && desc.bottom <= rect.bottom
      }))
      expect(fits, `${width}px 下曲风文字越界或重叠`).toBe(true)
    }
  })

  test('切换舞台自动换曲，试听不会抽奖，结束后恢复背景音乐', async ({ page }) => {
    await gotoFresh(page)
    const progress = () => page.evaluate(() => localStorage.getItem('___lottery___'))
    const saved = await progress()
    await page.locator('.music-box').click()
    await page.locator('.appearance-btn').click()
    await page.locator('[data-scene-id="mobius"]').click()
    await expect(page.locator('#container')).toHaveAttribute('data-scene', 'mobius')
    await page.locator('.drawer-close').click()
    await page.locator('.config-btn').click()
    const section = page.locator('section').filter({ has: page.locator('.music-presets') }).last()
    await expect(section.locator('.inline-status')).toContainText('鎏金序曲')
    await page.getByRole('button', { name: '试听一轮' }).click()
    await expect(section.locator('[role="status"]')).toHaveText('鎏金序曲 · 暖场')
    await expect(section.locator('[role="status"]')).toHaveText('鎏金序曲 · 倒数 3', { timeout: 9000 })
    await expect(page.locator('.lottery-wrap')).toHaveAttribute('data-stage-phase', 'idle')
    await expect(page.locator('.lottery-countdown')).toHaveCount(0)
    await page.getByRole('button', { name: '停止试听' }).click()
    await expect(page.locator('.music-box')).toHaveAttribute('aria-pressed', 'true')
    await page.locator('[data-preset="film"]').click()
    await page.getByRole('button', { name: '试听一轮' }).click()
    await page.locator('.close-btn').click()
    await expect(page.locator('.music-box')).toHaveAttribute('aria-pressed', 'true')
    await page.locator('.appearance-btn').click()
    await page.locator('[data-scene-id="lantern"]').click()
    await expect(page.locator('#container')).toHaveAttribute('data-scene', 'lantern')
    await page.locator('.drawer-close').click()
    await page.locator('.config-btn').click()
    await expect(section.locator('.inline-status')).toContainText('时光快门')
    await page.locator('[data-preset="auto"]').click()
    await expect(section.locator('.inline-status')).toContainText('山河鼓鸣')
    expect(await progress()).toBe(saved)
  })

  test('山河鼓鸣的乐器文件不可用时用合成音色继续播放', async ({ page }) => {
    await gotoFresh(page, { storage: { ___lottery_music_preset___: 'neo-chinese' } })
    await page.route('**/stage-instruments.mp3', route => route.fulfill({ status: 503 }))
    const probe = await page.evaluateHandle(() => {
      const start = OscillatorNode.prototype.start
      const notes = { count: 0 }
      OscillatorNode.prototype.start = function (...args) {
        start.apply(this, args)
        notes.count++
      }
      return notes
    })
    const btn = page.locator('.music-box')
    const [bank] = await Promise.all([page.waitForResponse('**/stage-instruments.mp3'), btn.click()])
    expect(bank.status()).toBe(503)
    await expect.poll(() => probe.evaluate(notes => notes.count)).toBeGreaterThan(0)
    await btn.click()
    await expect(btn).toHaveAttribute('aria-pressed', 'false')
  })

  test('顶栏播放和暂停默认临界心跳，不请求乐器采样或已失效的外链', async ({ page }) => {
    const badRequests: string[] = []
    page.on('request', r => {
      if (r.url().includes('music.163.com') || r.url().endsWith('/stage-instruments.mp3')) badRequests.push(r.url())
    })
    await gotoFresh(page)

    const btn = page.locator('.music-box')
    await expect(btn).toHaveAttribute('aria-pressed', 'false')
    await btn.click()
    await expect(btn).toHaveAttribute('aria-pressed', 'true') // 无自定义音乐时启动内置音乐
    await btn.click()
    await expect(btn).toHaveAttribute('aria-pressed', 'false')

    expect(badRequests).toEqual([])
  })

  test('配置面板切换内置曲风即时生效、持久化不清空进度，且与顶栏播放态同步', async ({ page }) => {
    await gotoFresh(page)
    await drawOneRound(page)
    await closeBanner(page)
    await expect(page.locator('.prize-item-count-text').last()).toHaveText('已抽 10/20')

    await page.locator('.config-btn').click()
    const defaultOpt = page.locator('.music-preset-option', { hasText: '跟随舞台' })
    const chineseOpt = page.locator('.music-preset-option', { hasText: '山河鼓鸣' })
    await expect(defaultOpt).toHaveAttribute('aria-pressed', 'true')

    // 面板内播放暖场，同步点亮顶栏音乐按钮；再切曲风继续播放
    await page.getByRole('button', { name: '播放暖场' }).click()
    await expect(page.locator('.music-box')).toHaveAttribute('aria-pressed', 'true')
    await chineseOpt.click()
    await expect(chineseOpt).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.music-box')).toHaveAttribute('aria-pressed', 'true')

    // 暂停后关闭配置并刷新，曲风与已抽进度均保留
    await page.getByRole('button', { name: '暂停音乐' }).click()
    await expect(page.locator('.music-box')).toHaveAttribute('aria-pressed', 'false')
    await page.locator('.close-btn').click()
    await waitReloadReady(page, () => page.reload())

    await expect(page.locator('.prize-item-count-text').last()).toHaveText('已抽 10/20')
    await page.locator('.config-btn').click()
    await expect(page.locator('.music-preset-option', { hasText: '山河鼓鸣' })).toHaveAttribute('aria-pressed', 'true')
  })
})

test.describe('头像风格设置', () => {
  test.use(REDUCED_MOTION)

  test('选风格保存后持久化，不清空进度', { tag: '@smoke' }, async ({ page }) => {
    await gotoFresh(page)
    await drawOneRound(page)
    await closeBanner(page)
    await expect(page.locator('.prize-item-count-text').last()).toHaveText('已抽 10/20')

    await page.locator('.config-btn').click()
    await page.locator('.avatar-style-option:has-text("机器人")').click()
    // 换风格不改 hash，无确认框，直接触发页面重载
    await waitReloadReady(page, () => page.locator('.panel-actions .primary').click())

    // 进度仍在（换头像不清进度）
    await expect(page.locator('.prize-item-count-text').last()).toHaveText('已抽 10/20')
    // 风格已持久化
    await page.locator('.config-btn').click()
    await expect(page.locator('.avatar-style-option:has-text("机器人")')).toHaveClass(/selected/)
  })

  test('大名单选重风格出软提示；开自动降级则实际用轻量', async ({ page }) => {
    const bigRoster = Array.from({ length: 600 }, (_, i) => '选手' + i)
    // 600 人 + bottts + 不降级：出提示
    await gotoFresh(page, {
      storage: {
        ___lottery_config___: JSON.stringify({
          version: 1, headerTitle: '压测', prizes: [{ name: '一等奖', count: 1, everyTimeGet: 1 }],
          roster: bigRoster, avatarStyle: 'bottts',
        }),
      },
    })
    await page.locator('.config-btn').click()
    await expect(page.locator('.perf-warning:has-text("可能卡顿")')).toBeVisible()

    // 600 人 + bottts + 开降级：第一张卡片头像是轻量（含 linearGradient），不是 bottts
    await page.evaluate((roster) => {
      localStorage.setItem('___lottery_config___', JSON.stringify({
        version: 1, headerTitle: '压测', prizes: [{ name: '一等奖', count: 1, everyTimeGet: 1 }],
        roster, avatarStyle: 'bottts', avatarAutoDowngrade: true,
      }))
    }, bigRoster)
    await waitReloadReady(page)
    const src = await page.locator('.element .card-avatar').first().getAttribute('src')
    expect(src).toContain('linearGradient')
  })
})

test.describe('浏览器兼容性降级', () => {
  test.use(REDUCED_MOTION)

  test('无 BroadcastChannel 时提示且不崩，核心抽奖仍可用', async ({ page }) => {
    // 模拟老浏览器（如 Safari < 15.4）：移除 BroadcastChannel
    await page.addInitScript(() => {
      Object.defineProperty(window, 'BroadcastChannel', { value: undefined, configurable: true, writable: true })
    })
    await gotoFresh(page)

    // 兼容性提示出现、内容正确，双屏按钮置灰
    await expect(page.locator('.lottery-compat-notice')).toBeVisible()
    await expect(page.locator('.compat-issues li')).toContainText('双屏遥控')
    await expect(page.locator('.dual-screen-btn')).toHaveClass(/hud-disabled/)

    // 关闭提示后核心抽奖仍可用（展示窗没被 new BroadcastChannel 拖垮）
    await page.locator('.compat-dismiss').click()
    await expect(page.locator('.lottery-compat-notice')).toHaveCount(0)
    await page.locator('.prize-item').nth(3).click()
    await waitStageReady(page)
    await drawOneRound(page)
    await expect(page.locator('.lottery-win-banner')).toBeVisible()
  })
})

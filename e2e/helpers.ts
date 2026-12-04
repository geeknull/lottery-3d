import { expect, type Page } from '@playwright/test'

/** 用于不测 3D 物理动画、仅验证业务/持久化/双屏/公平性链路的测试，跳过补间时长等待 */
export const REDUCED_MOTION = { contextOptions: { reducedMotion: 'reduce' as const } }

export interface GotoFreshOptions {
  /** 首次打开前写入的额外 localStorage 键值（如自定义配置） */
  storage?: Record<string, string>
  /** 需要测默认自动轮播时传 true；默认关闭以保持测试时序确定 */
  autoShowcase?: boolean
  /** 目标路径，默认 '/' */
  url?: string
}

/** 等待 3D 舞台完成入场并进入可操作 idle 状态，替代固定时长死等 */
export async function waitStageReady(page: Page) {
  await expect(page.locator('.lottery-wrap')).toHaveAttribute('data-stage-phase', 'idle', { timeout: 20_000 })
  await expect(page.locator('#primaryCta')).toBeEnabled({ timeout: 20_000 })
}

/** 触发会引起页面重载的操作，并等待重载后的舞台就绪 */
export async function waitReloadReady(page: Page, trigger?: () => Promise<unknown>) {
  if (trigger) {
    await Promise.all([page.waitForEvent('load'), trigger()])
  } else {
    await page.reload()
  }
  await waitStageReady(page)
}

export async function gotoFresh(page: Page, options: GotoFreshOptions = {}) {
  const entries: Record<string, string> = {
    ___lottery_countdown___: 'off',
    ...(options.autoShowcase ? {} : { ___lottery_appearance___: JSON.stringify({ autoShowcase: false }) }),
    ...options.storage,
  }
  const targetUrl = options.url ?? '/'

  if (page.url() === 'about:blank') {
    // 仅在首次加载前播种一次，后续 page.reload() 经 sessionStorage 标记跳过，保留测试写入的进度/配置
    await page.addInitScript(({ items, keepAppearance }) => {
      if (sessionStorage.getItem('__e2e_seeded__')) return
      sessionStorage.setItem('__e2e_seeded__', '1')
      localStorage.removeItem('___lottery___')
      localStorage.removeItem('___lottery_config___')
      localStorage.removeItem('___lottery_theme___')
      localStorage.removeItem('___lottery_custom_colors___')
      if (!keepAppearance) localStorage.removeItem('___lottery_appearance___')
      for (const [k, v] of Object.entries(items)) {
        localStorage.setItem(k, v)
      }
    }, { items: entries, keepAppearance: !options.autoShowcase })
    await page.goto(targetUrl)
  } else {
    await page.evaluate(({ items, keepAppearance }) => {
      localStorage.removeItem('___lottery___')
      localStorage.removeItem('___lottery_config___')
      localStorage.removeItem('___lottery_theme___')
      localStorage.removeItem('___lottery_custom_colors___')
      if (!keepAppearance) localStorage.removeItem('___lottery_appearance___')
      for (const [k, v] of Object.entries(items)) {
        localStorage.setItem(k, v)
      }
    }, { items: entries, keepAppearance: !options.autoShowcase })
    if (new URL(targetUrl, page.url()).href === page.url()) {
      await page.reload()
    } else {
      await page.goto(targetUrl)
    }
  }
  await waitStageReady(page)
}

// 打开右上角「更多工具」菜单并点击其中的入口（公平性 / 历史 / 现场检查 / 独立彩排）
export async function openMoreTool(page: Page, selector: string) {
  await page.locator('.more-btn').click()
  await page.locator(selector).click()
}

// 完整抽一轮：开始 → 等旋转 → 停 → 等开奖
// 主操作是单个 toggle 大按钮 #primaryCta（开始抽奖 ↔ 停 !），两次点同一按钮
export async function drawOneRound(page: Page) {
  await page.locator('#primaryCta').click()
  await expect(page.locator('#primaryCta')).toHaveText('停 !', { timeout: 20_000 })
  await page.locator('#primaryCta').click()
  await expect(page.locator('.lottery-wrap')).toHaveAttribute('data-stage-phase', 'presenting', { timeout: 20_000 })
  await expect(page.locator('#primaryCta')).toBeEnabled({ timeout: 20_000 })
}

export async function closeBanner(page: Page) {
  const banner = page.locator('.lottery-win-banner')
  if (await banner.isVisible()) {
    await banner.click()
    await expect(banner).toHaveCount(0)
  }
}

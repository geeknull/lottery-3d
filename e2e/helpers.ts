import { expect, type Page } from '@playwright/test'

// 3D 初始化是异步的（卡片从随机位飞到 table），给足时间
const INIT_WAIT = 3500

export async function gotoFresh(page: Page) {
  await page.goto('/')
  await page.evaluate(() => {
    localStorage.removeItem('___lottery___')
    localStorage.removeItem('___lottery_config___')
    localStorage.removeItem('___lottery_theme___')
    localStorage.setItem('___lottery_appearance___', JSON.stringify({ autoShowcase: false })) // 关自动轮播，保持测试时序确定
    localStorage.setItem('___lottery_countdown___', 'off') // 关倒计时，保持测试时序确定
  })
  await page.reload()
  await page.waitForTimeout(INIT_WAIT)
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
  await expect(page.locator('#primaryCta')).toHaveText('停 !', { timeout: 20000 })
  await page.locator('#primaryCta').click()
  await expect(page.locator('#primaryCta')).toBeEnabled({ timeout: 20000 })
}

export async function closeBanner(page: Page) {
  const banner = page.locator('.lottery-win-banner')
  if (await banner.count()) {
    await banner.click()
    await page.waitForTimeout(300)
  }
}

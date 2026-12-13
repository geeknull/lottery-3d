import { readFile } from 'node:fs/promises'
import { test, expect, type Page } from '@playwright/test'
import { gotoFresh, drawOneRound, closeBanner, openMoreTool, waitStageReady, waitReloadReady, REDUCED_MOTION } from './helpers'

test.use(REDUCED_MOTION)

async function downloadVerification(page: Page, path: string) {
  await openMoreTool(page, '.fairness-btn')
  const downloaded = page.waitForEvent('download')
  await page.getByRole('button', { name: '下载验证文件', exact: true }).click()
  await (await downloaded).saveAs(path)
  await page.locator('.lottery-fairness .close-btn').click()
}

async function prizeCounts(page: Page) {
  return page.locator('.prize-item-count-text').allTextContents()
}

const CONFIG = {
  version: 1,
  headerTitle: '换机恢复演练',
  prizes: [{ name: '一等奖', count: 3, everyTimeGet: 1 }, { name: '二等奖', count: 6, everyTimeGet: 3 }],
  roster: ['甲', '乙', { name: '张伟', employeeId: 'A001' }, { name: '张伟', employeeId: 'A002' }, '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'],
  avatarStyle: 'letter',
}

// 用配置面板导入配置 JSON 并保存（有进度时确认清空），等舞台按新配置重建。
async function importConfig(page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }) {
  await page.locator('.config-btn').click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '导入配置 JSON', exact: true }).click()
  await (await chooser).setFiles(file)
  await expect(page.locator('.title-input')).toHaveValue(CONFIG.headerTitle)
  const load = page.waitForEvent('load')
  await page.locator('.panel-actions button.primary').click()
  const confirm = page.locator('.confirm-btns button.primary')
  if (await confirm.isVisible({ timeout: 1000 }).catch(() => false)) await confirm.click()
  await load
  await waitStageReady(page)
  await expect(page.locator('.lottery-header')).toHaveText(CONFIG.headerTitle)
}

// 在公平性面板选择验证文件恢复。不点确认，留给调用方检查确认框。
async function chooseRestoreFile(page: Page, path: string) {
  await openMoreTool(page, '.fairness-btn')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '从验证文件恢复进度', exact: true }).click()
  await (await chooser).setFiles(path)
  await expect(page.locator('.confirm-dialog')).toBeVisible()
}

test('换新浏览器上下文恢复后继续抽奖仍可验证；覆盖已有进度时红字确认并留底', async ({ page, browser, baseURL }, testInfo) => {
  // 原场次：导入带工号的配置，抽两轮，其间作废一人（不再参与）；导出配置 JSON 和验证文件。
  await gotoFresh(page)
  await importConfig(page, { name: 'config.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(CONFIG)) })
  await drawOneRound(page)
  await closeBanner(page)
  await page.getByRole('button', { name: '展示中奖', exact: true }).click()
  await page.locator('.void-btn').first().click()
  await page.locator('.void-confirm-btns button').nth(1).click()
  await page.locator('.show-all-win-user .close-btn').click()
  await drawOneRound(page)
  await closeBanner(page)
  const originalCounts = await prizeCounts(page)
  const twoRounds = testInfo.outputPath('two-rounds.json')
  await downloadVerification(page, twoRounds)
  await page.locator('.config-btn').click()
  const configDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出配置 JSON', exact: true }).click()
  const exportedConfig = testInfo.outputPath('exported-config.json')
  await (await configDownload).saveAs(exportedConfig)
  await page.locator('.lottery-config-panel .close-btn').click()
  expect(JSON.parse(await readFile(twoRounds, 'utf8')).roster[2]).toEqual({ id: '张伟', name: '张伟', employeeId: 'A001' })

  // 新的浏览器上下文：没有原场次的 localStorage、IndexedDB 和种子。
  const fresh = await browser.newContext({ baseURL, acceptDownloads: true, reducedMotion: 'reduce' })
  try {
    const stage = await fresh.newPage()
    await gotoFresh(stage)
    await importConfig(stage, exportedConfig)
    await chooseRestoreFile(stage, twoRounds)
    await expect(stage.locator('.confirm-message')).toContainText('备份：2 轮')
    await expect(stage.locator('.confirm-message')).toContainText('当前：0 轮、0 人中奖')
    await expect(stage.locator('.confirm-warning')).toHaveCount(0)
    await stage.screenshot({ path: testInfo.outputPath('restore-confirm-empty.png') })
    await waitReloadReady(stage, () => stage.getByRole('button', { name: '恢复并刷新', exact: true }).click())
    expect(await prizeCounts(stage)).toEqual(originalCounts)
    expect(await stage.evaluate(() => localStorage.getItem('___lottery_rejected___'))).toBeNull()

    // 恢复后接着抽一轮，整场仍然能复算。
    await drawOneRound(stage)
    await closeBanner(stage)
    await openMoreTool(stage, '.fairness-btn')
    await expect(stage.locator('.lottery-fairness')).toContainText('已记录 3 轮抽奖')
    await stage.getByRole('button', { name: '立即自验证', exact: true }).click()
    await expect(stage.locator('.verify-result.ok')).toContainText('已复算 3 轮及全部操作')
    await stage.locator('.lottery-fairness .close-btn').click()

    // 已有 3 轮时用 2 轮的旧备份恢复：红字写明替换和丢失轮数，按钮换成专用文案。
    const replacedRaw = await stage.evaluate(() => localStorage.getItem('___lottery___'))
    await chooseRestoreFile(stage, twoRounds)
    await expect(stage.locator('.confirm-warning')).toContainText('当前场次已有 3 轮')
    await expect(stage.locator('.confirm-warning')).toContainText('备份比当前场次少 1 轮，这 1 轮的结果会丢失')
    await stage.screenshot({ path: testInfo.outputPath('restore-confirm-replace.png') })
    await waitReloadReady(stage, () => stage.getByRole('button', { name: '替换当前进度并刷新', exact: true }).click())
    expect(await prizeCounts(stage)).toEqual(originalCounts)
    const rejected = JSON.parse((await stage.evaluate(() => localStorage.getItem('___lottery_rejected___')))!)
    expect(rejected.reason).toBe('replaced-by-restore')
    expect(rejected.raw).toBe(replacedRaw)
    // 留底不是“启动时被拒绝”，不能弹旧进度被拒绝的提醒。
    await expect(stage.locator('.toast-item')).toHaveCount(0)
    await stage.locator('.config-btn').click()
    await expect(stage.getByRole('button', { name: '导出未恢复的旧进度', exact: true })).toBeVisible()
  } finally {
    await fresh.close()
  }
})

test('另一个正式窗口恢复后，本窗口进入过期状态，强行恢复也被拒绝', async ({ page, context }, testInfo) => {
  await gotoFresh(page)
  await drawOneRound(page)
  await closeBanner(page)
  const backup = testInfo.outputPath('backup.json')
  await downloadVerification(page, backup)

  const other = await context.newPage()
  await other.goto('/')
  await waitStageReady(other)
  await openMoreTool(other, '.fairness-btn')

  await chooseRestoreFile(page, backup)
  await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: '替换当前进度并刷新', exact: true }).click()])
  await expect(other.locator('.lottery-stale-notice')).toBeVisible()

  // 过期窗口被遮罩挡住；绕过遮罩直接选文件，写入流程同样拒绝，存储不变。
  const stored = await other.evaluate(() => localStorage.getItem('___lottery___'))
  await other.locator('.lottery-fairness .restore-input').setInputFiles(backup)
  await other.locator('.confirm-btns button.primary').click()
  await expect(other.locator('.restore-result')).toHaveText('没有恢复：其他窗口已更新进度，请关闭其他正式窗口后刷新页面再试')
  expect(await other.evaluate(() => localStorage.getItem('___lottery___'))).toBe(stored)
})

test('当前名单和备份不同时拒绝恢复并指出差异，不弹确认', async ({ page }, testInfo) => {
  await gotoFresh(page)
  await drawOneRound(page)
  await closeBanner(page)
  const backup = testInfo.outputPath('backup.json')
  await downloadVerification(page, backup)

  await page.evaluate(() => {
    localStorage.removeItem('___lottery___')
    localStorage.setItem('___lottery_config___', JSON.stringify({
      version: 1, headerTitle: '另一场', prizes: [{ name: '大奖', count: 1, everyTimeGet: 1 }], roster: ['甲', '乙', '丙'],
    }))
  })
  await waitReloadReady(page)
  await openMoreTool(page, '.fairness-btn')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '从验证文件恢复进度', exact: true }).click()
  await (await chooser).setFiles(backup)
  await expect(page.locator('.restore-result')).toContainText('备份里的名单和当前名单不一致')
  await expect(page.locator('.restore-result')).toContainText('请先导入这份备份对应的配置')
  await expect(page.locator('.confirm-dialog')).toHaveCount(0)
  // 打开面板会生成并保存承诺，但不能写入备份里的任何结果。
  const stored = JSON.parse((await page.evaluate(() => localStorage.getItem('___lottery___')))!)
  expect(stored.drawLog).toEqual([])
  expect(stored.cardListWinAll).toEqual([])
  await page.screenshot({ path: testInfo.outputPath('restore-rejected-roster.png') })
})

test('奖项抽完后不在舞台主动弹出备份提醒，需要时可从公平性面板手动下载验证文件', async ({ page }) => {
  await gotoFresh(page, {
    storage: {
      ___lottery_config___: JSON.stringify({
        version: 1, headerTitle: '备份提醒', prizes: [{ name: '大奖', count: 2, everyTimeGet: 2 }], roster: ['甲', '乙', '丙', '丁', '戊'],
      }),
    },
  })
  await drawOneRound(page)
  await expect(page.locator('.lottery-backup-reminder')).toHaveCount(0)

  await openMoreTool(page, '.fairness-btn')
  const downloaded = page.waitForEvent('download')
  await page.getByRole('button', { name: '下载验证文件', exact: true }).click()
  const download = await downloaded
  expect(download.suggestedFilename()).toBe('抽奖验证.json')
  await page.locator('.lottery-fairness .close-btn').click()
})

test('恢复写入失败时当前进度和原有的旧进度备份都不变', async ({ page }, testInfo) => {
  await gotoFresh(page)
  await importConfig(page, { name: 'config.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(CONFIG)) })
  await drawOneRound(page)
  await closeBanner(page)
  const oneRound = testInfo.outputPath('one-round.json')
  await downloadVerification(page, oneRound)
  await drawOneRound(page)
  await closeBanner(page)

  const earlier = JSON.stringify({ at: 1, reason: 'config-mismatch', raw: '{"旧":"进度"}' })
  const before = await page.evaluate(value => {
    localStorage.setItem('___lottery_rejected___', value)
    // 允许写入留底，随后模拟正式进度超出配额。
    const setItem = Storage.prototype.setItem
    Storage.prototype.setItem = function (this: Storage, key: string, data: string) {
      if (key === '___lottery___') throw new DOMException('quota', 'QuotaExceededError')
      return setItem.call(this, key, data)
    }
    return localStorage.getItem('___lottery___')
  }, earlier)

  await chooseRestoreFile(page, oneRound)
  await page.getByRole('button', { name: '替换当前进度并刷新', exact: true }).click()
  await expect(page.locator('.restore-result.fail')).toHaveText('没有恢复：本地存储写入失败（可能已满），进度没有改变')
  expect(await page.evaluate(() => localStorage.getItem('___lottery___'))).toBe(before)
  expect(await page.evaluate(() => localStorage.getItem('___lottery_rejected___'))).toBe(earlier)
})

test('现场检查将未恢复的旧进度备份计入本地容量预警', async ({ page }) => {
  await gotoFresh(page)
  await page.evaluate(() => {
    localStorage.setItem('___lottery_rejected___', JSON.stringify({ at: 1, reason: 'invalid-json', raw: 'x'.repeat(4_000_000) }))
  })
  await openMoreTool(page, '.preflight-btn')
  const storage = page.locator('.preflight-check').filter({ has: page.getByRole('heading', { name: '本地存储' }) })
  await expect(storage).toContainText('接近浏览器上限')
})

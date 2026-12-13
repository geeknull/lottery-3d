import { readFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import { buildStoredZip } from '../src/views/lottery/core/event-folder-template'
import { gotoFresh, drawOneRound, closeBanner, openMoreTool, waitReloadReady, REDUCED_MOTION } from './helpers'

test.use(REDUCED_MOTION)

test('作废后撤销整轮不会重复归还名额，刷新后结果一致', async ({ page }) => {
  await gotoFresh(page)
  await drawOneRound(page)
  await closeBanner(page)
  await page.locator('.icon-action:has-text("展示中奖")').click()
  await page.locator('.void-btn').first().click()
  await page.locator('.void-confirm-btns button').nth(1).click()
  await expect(page.locator('.prize-item-count-text').last()).toHaveText('已抽 9/20')
  await page.locator('.show-all-win-user .close-btn').click()
  await page.locator('.icon-action:has-text("撤销")').click()
  await page.locator('.confirm-btns button.primary').click()
  await expect(page.locator('.prize-item-count-text').last()).toHaveText('已抽 0/20')
  await expect(page.locator('.element.prize')).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.prize-item-count-text').last()).toHaveText('已抽 0/20')
  await expect(page.locator('.element.prize')).toHaveCount(0)
})

test('新配置保存失败保留既有中奖进度，重试成功才应用新配置', async ({ page }) => {
  await gotoFresh(page)
  await drawOneRound(page)
  await closeBanner(page)
  const original = await page.evaluate(() => localStorage.getItem('___lottery___'))
  await page.evaluate(() => {
    const originalSetItem = Storage.prototype.setItem
    Storage.prototype.setItem = function(key, value) {
      if (key === '___lottery_config___') {
        Storage.prototype.setItem = originalSetItem
        throw new DOMException('quota', 'QuotaExceededError')
      }
      return originalSetItem.call(this, key, value)
    }
  })
  await page.locator('.config-btn').click()
  await page.locator('.title-input').fill('新活动')
  await page.locator('.panel-actions button.primary').click()
  await page.locator('.confirm-btns button.primary').click()
  await expect(page.getByText(/配置保存失败/)).toBeVisible()
  await expect(page.locator('.lottery-config-panel')).toBeVisible()
  expect(await page.evaluate(raw => localStorage.getItem('___lottery___') === raw, original)).toBe(true)
  await waitReloadReady(page)
  await expect(page.locator('.prize-item-count-text').last()).toHaveText('已抽 10/20')
  await page.locator('.config-btn').click()
  await page.locator('.title-input').fill('新活动')
  await page.locator('.panel-actions button.primary').click()
  await waitReloadReady(page, () => page.locator('.confirm-btns button.primary').click())
  await expect(page.locator('.prize-item-count-text').last()).toHaveText('已抽 0/20')
  await expect(page.locator('.lottery-config-panel')).toHaveCount(0)
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('___lottery_config___')!).headerTitle)).toBe('新活动')
})

test('奖品图片写入失败保留原配置与进度，并恢复保存按钮', async ({ page }) => {
  await gotoFresh(page)
  await drawOneRound(page)
  await closeBanner(page)
  const original = await page.evaluate(() => localStorage.getItem('___lottery___'))
  await page.locator('.config-btn').click()
  await page.locator('.title-input').fill('图片保存失败的新活动')
  await page.locator('.prize-img-upload input').first().setInputFiles({
    name: 'prize.svg', mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="red"/></svg>'),
  })
  await expect(page.locator('.prize-img-thumb').first()).toBeVisible()
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = function() { throw new DOMException('quota', 'QuotaExceededError') }
  })
  await page.locator('.panel-actions button.primary').click()
  await page.locator('.confirm-btns button.primary').click()
  await expect(page.getByText(/配置保存失败/)).toBeVisible()
  await expect(page.locator('.panel-actions button.primary')).toBeEnabled()
  expect(await page.evaluate(raw => localStorage.getItem('___lottery___') === raw, original)).toBe(true)
  expect(await page.evaluate(() => localStorage.getItem('___lottery_config___'))).toBeNull()
  await page.reload()
  await expect(page.locator('.prize-item-count-text').last()).toHaveText('已抽 10/20')
})

test('保存过 emoji 开头名字的配置后，页面仍能打开', async ({ page }) => {
  await gotoFresh(page, {
    storage: {
      ___lottery_config___: JSON.stringify({
        version: 1, headerTitle: '头像回归',
        prizes: [{ name: '一等奖', count: 1, everyTimeGet: 1 }],
        roster: ['🐱小明', '𠮷田', '&小红'],
        avatarStyle: 'letter-rich',
      }),
    },
  })
  await expect(page.locator('.lottery-wrap')).toBeVisible()
  await expect(page.locator('.element')).toHaveCount(3)
  await expect(page.locator('.config-btn')).toBeVisible()
})

test('配置面板贴入 emoji 开头的名字不会让页面白屏', async ({ page }) => {
  await gotoFresh(page)
  await page.locator('.config-btn').click()
  await page.locator('.lottery-config-panel textarea').fill('🐱小明\n李四\n王五')
  await expect(page.locator('.lottery-config-panel')).toBeVisible()
  await expect(page.locator('.avatar-style-option')).toHaveCount(4)
})

test('导入 GBK 编码的名单文件后姓名正确', async ({ page }) => {
  await gotoFresh(page)
  await page.locator('.config-btn').click()
  await page.locator('.lottery-config-panel input[accept=".txt,.csv,.xlsx"]').setInputFiles({
    name: 'roster.csv',
    mimeType: 'text/csv',
    // GBK 编码的「张三\n李四」
    buffer: Buffer.from([0xd5, 0xc5, 0xc8, 0xfd, 0x0a, 0xc0, 0xee, 0xcb, 0xc4]),
  })
  await expect(page.locator('.lottery-config-panel textarea')).toHaveValue('张三\n李四')
})

test('名单序号撞车时全部人都能中奖，公平验证通过', async ({ page }) => {
  await gotoFresh(page, {
    storage: {
      ___lottery_config___: JSON.stringify({
        version: 1, headerTitle: 'ID 回归',
        prizes: [{ name: '一等奖', count: 3, everyTimeGet: 3 }],
        roster: ['张三', '张三', '张三-2'],
      }),
    },
  })
  await drawOneRound(page)
  await closeBanner(page)
  await expect(page.locator('.element.prize')).toHaveCount(3)
  await openMoreTool(page, '.fairness-btn')
  await page.getByRole('button', { name: '立即自验证', exact: true }).click()
  await expect(page.locator('.verify-result.ok')).toContainText('已复算 1 轮及全部操作')
})

test('无法恢复的旧进度会备份并提示，可从配置面板导出', async ({ page }) => {
  await gotoFresh(page)
  await drawOneRound(page)
  await closeBanner(page)
  const tampered = await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('___lottery___')!)
    saved.hash = 'changed'
    const raw = JSON.stringify(saved)
    localStorage.setItem('___lottery___', raw)
    return raw
  })
  await page.reload()
  await expect(page.getByText(/发现无法恢复的旧抽奖进度/)).toBeVisible()
  await expect(page.locator('.prize-item-count-text').last()).toHaveText('已抽 0/20')

  await page.locator('.config-btn').click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: '导出未恢复的旧进度' }).click(),
  ])
  const backup = JSON.parse(readFileSync(await download.path(), 'utf-8'))
  expect(backup.reason).toBe('config-mismatch')
  expect(backup.raw).toBe(tampered)
})

test('导入带格式空单元格的 .xlsx 名单后部门不丢失', async ({ page }) => {
  await gotoFresh(page)
  await page.locator('.config-btn').click()
  const sheet = '<worksheet><sheetData>'
    + '<row r="1"><c r="A1" t="inlineStr"><is><t>姓名</t></is></c><c r="B1" t="inlineStr"><is><t>工号</t></is></c><c r="C1" t="inlineStr"><is><t>部门</t></is></c></row>'
    + '<row r="2"><c r="A2" t="inlineStr"><is><t>张三</t></is></c><c r="B2" s="1"/><c r="C2" t="inlineStr"><is><t>研发部</t></is></c></row>'
    + '<row r="3"><c r="A3" t="inlineStr"><is><t>李四</t></is></c><c r="B3" t="inlineStr"><is><t>A2</t></is></c><c r="C3" t="inlineStr"><is><t>市场部</t></is></c></row>'
    + '</sheetData></worksheet>'
  await page.locator('.lottery-config-panel input[accept=".txt,.csv,.xlsx"]').setInputFiles({
    name: 'roster.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(buildStoredZip([{ path: 'xl/worksheets/sheet1.xml', content: sheet }])),
  })
  await expect(page.locator('.lottery-config-panel textarea')).toHaveValue('姓名,工号,部门\n张三,,研发部\n李四,A2,市场部')
})

for (const opaque of [false, true]) {
  test(opaque ? '压缩不透明奖品图时仍用 JPEG' : '缩小并保存奖品图时保留透明背景', async ({ page }) => {
    await gotoFresh(page)
    const base64 = await page.evaluate(filled => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 512
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#e11d48'
      if (filled) ctx.fillRect(0, 0, 512, 512)
      else ctx.fillRect(128, 128, 256, 256)
      return canvas.toDataURL('image/png').split(',')[1]
    }, opaque)
    await page.locator('.config-btn').click()
    await page.locator('.prize-img-upload input[type=file]').first().setInputFiles({
      name: 'prize.png', mimeType: 'image/png', buffer: Buffer.from(base64, 'base64'),
    })
    const thumb = page.locator('.prize-img-thumb').first()
    await expect(thumb).toHaveAttribute('src', opaque ? /^data:image\/jpeg;/ : /^data:image\/(webp|png);/)
    const pixels = await thumb.evaluate(async (img: HTMLImageElement) => {
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = img.naturalWidth
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0)
      return [canvas.width, ctx.getImageData(0, 0, 1, 1).data[3], ctx.getImageData(128, 128, 1, 1).data[3]]
    })
    expect(pixels).toEqual([256, opaque ? 255 : 0, 255])
  })
}

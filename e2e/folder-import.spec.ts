import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test, expect } from '@playwright/test'
import { drawOneRound, gotoFresh, REDUCED_MOTION, waitReloadReady } from './helpers'

test.use(REDUCED_MOTION)

// 1x1 半透明 PNG（红色像素，alpha 为 127），用于验证浏览器真实图片解码、压缩、IndexedDB 存取与启动水合
const SAMPLE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

test('活动文件夹模板下载、完整导入（含离线头像入库）与增量覆盖不清空进度', async ({ page }, testInfo) => {
  await gotoFresh(page)
  await page.locator('.config-btn').click()

  // 1. 验证一键下载模板压缩包
  const tplDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: '下载文件夹模板', exact: true }).click()
  const dl = await tplDownload
  expect(dl.suggestedFilename()).toBe('lottery-3d-活动模板.zip')
  const zipPath = testInfo.outputPath('template.zip')
  await dl.saveAs(zipPath)
  const zipBuf = await readFile(zipPath)
  expect(zipBuf[0]).toBe(0x50)
  expect(zipBuf[1]).toBe(0x4b)

  // 2. 在临时目录构造完整活动文件夹并经文件夹选择器导入
  const fullDir = testInfo.outputPath('event-full')
  await mkdir(join(fullDir, 'prizes'), { recursive: true })
  await mkdir(join(fullDir, 'avatars'), { recursive: true })
  await writeFile(join(fullDir, 'event.json'), JSON.stringify({
    headerTitle: '文件夹导入盛典',
    theme: 'festive',
    appearance: { sceneId: 'landscape', sceneByPrize: { 二等奖: 'original' } },
    musicPreset: 'neo-chinese',
  }))
  await writeFile(join(fullDir, 'prizes.csv'), '名称,总数,每轮抽取,揭晓节奏\n一等奖,1,1,隆重\n二等奖,2,1,简洁\n')
  await writeFile(join(fullDir, 'roster.csv'), '工号,姓名,部门\nE001,张伟,"研发部,平台组"\nE002,张伟,市场部\nE003,李娜,设计部\n')
  await writeFile(join(fullDir, 'prizes', '一等奖.png'), SAMPLE_PNG)
  await writeFile(join(fullDir, 'avatars', 'E001.png'), SAMPLE_PNG)

  const folderInput = page.locator('.folder-dropzone input[type="file"]')
  await folderInput.setInputFiles(fullDir)

  const modal = page.locator('.folder-import-dialog')
  await expect(modal).toBeVisible()
  await expect(modal).toContainText('更新为「文件夹导入盛典」')
  await expect(modal).toContainText('匹配 1 / 2 个奖项')
  await expect(modal).toContainText('匹配 1 / 3 位参与者')
  // 导入预览弹窗独立于配置面板 DOM，不继承配置面板的 section 底部分割线或溢出
  const modalLayout = await modal.evaluate(el => {
    const insideConfig = Boolean(el.closest('.lottery-config-panel'))
    const sections = Array.from(el.querySelectorAll('.folder-import-section'))
    const leakedBorder = sections.some(s => parseFloat(getComputedStyle(s).borderBottomWidth) > 0)
    const heads = Array.from(el.querySelectorAll('.module-head')).map(h => {
      const label = h.querySelector('.module-label')?.getBoundingClientRect()
      const badge = h.querySelector('.module-badge')?.getBoundingClientRect()
      return label && badge ? Math.round(badge.left - label.right) : 999
    })
    return { insideConfig, leakedBorder, minHeadGap: Math.min(...heads), overflowX: el.scrollWidth - el.clientWidth }
  })
  expect(modalLayout.insideConfig).toBe(false)
  expect(modalLayout.leakedBorder).toBe(false)
  expect(modalLayout.minHeadGap).toBeGreaterThanOrEqual(6)
  expect(modalLayout.overflowX).toBeLessThanOrEqual(1)

  await waitReloadReady(page, () => modal.locator('.folder-import-confirm').click())

  await expect(page.locator('.lottery-header')).toHaveText('文件夹导入盛典')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'festive')
  await expect(page.locator('#container')).toHaveAttribute('data-scene', 'original')
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('___lottery_appearance___') || '{}')))
    .toMatchObject({ sceneId: 'landscape', sceneByPrize: { 二等奖: 'original' } })

  // 验证 localStorage 中头像与奖品图均为 idb: 短引用，而 3D 卡片已水合为保留透明度的真实图片
  const storedCfg = await page.evaluate(() => JSON.parse(localStorage.getItem('___lottery_config___') || '{}'))
  expect(storedCfg.prizes[0].img).toMatch(/^idb:/)
  expect(storedCfg.roster[0].avatar).toMatch(/^idb:/)
  expect(storedCfg.roster[0].department).toBe('研发部,平台组')
  const card0Src = await page.locator('.element[data-card-id="张伟"] img.card-avatar').getAttribute('src')
  expect(card0Src).toMatch(/^data:image\/(webp|png);base64,/)

  const alpha = await page.locator('.element[data-card-id="张伟"] img.card-avatar').evaluate(async (img: HTMLImageElement) => {
    await img.decode()
    const ctx = document.createElement('canvas').getContext('2d')!
    ctx.drawImage(img, 0, 0)
    return ctx.getImageData(0, 0, 1, 1).data[3]
  })
  expect(alpha).toBe(127)

  // 3. 抽一轮后，再导入只含 avatars/E002.png + theme=violet 的增量文件夹，确认保留中奖进度
  await drawOneRound(page)
  await page.locator('.lottery-win-banner').click()
  await expect(page.locator('.element.prize')).toHaveCount(1)

  const patchDir = testInfo.outputPath('event-patch')
  await mkdir(join(patchDir, 'avatars'), { recursive: true })
  await writeFile(join(patchDir, 'event.json'), JSON.stringify({ theme: 'violet' }))
  await writeFile(join(patchDir, 'avatars', 'E002.png'), SAMPLE_PNG)

  await page.locator('.config-btn').click()
  await page.locator('.folder-dropzone input[type="file"]').setInputFiles(patchDir)

  await expect(modal).toBeVisible()
  await expect(modal).toContainText('不改动配置指纹，应用后保留已抽进度')
  await expect(modal.locator('.kept-tag')).toContainText(['活动标题', '奖项规则', '抽奖名单'])

  await waitReloadReady(page, () => modal.locator('.folder-import-confirm').click())

  // 主题与新头像生效，且先前抽出的 1 名中奖者完整保留
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'violet')
  await expect(page.locator('.element.prize')).toHaveCount(1)
  const card1Src = await page.locator('.element[data-card-id="张伟-2"] img.card-avatar').getAttribute('src')
  expect(card1Src).toMatch(/^data:image\/(webp|png);base64,/)
  await page.locator('.prize-item').first().click()
  await expect(page.locator('#container')).toHaveAttribute('data-scene', 'landscape')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'violet')
})

test('获取数据导入 Skill：支持下载无嵌套 Skill 压缩包、展示自动安装 Prompt 且 Escape 不穿透', async ({ page, request }, testInfo) => {
  await gotoFresh(page)
  await page.locator('.config-btn').click()
  await page.getByRole('button', { name: '获取导入 Skill', exact: true }).click()

  const dialog = page.locator('.skill-dialog-shell')
  await expect(dialog).toBeVisible()
  // Skill 弹窗独立于配置面板 DOM，无横向溢出，卡片标题与右侧标签互不重叠
  const skillLayoutFromConfig = await dialog.evaluate(el => {
    const insideConfig = Boolean(el.closest('.lottery-config-panel'))
    const heads = Array.from(el.querySelectorAll('.skill-card-head')).map(h => {
      const h4 = h.querySelector('h4')?.getBoundingClientRect()
      const tag = h.querySelector('.skill-tag')?.getBoundingClientRect()
      if (!h4 || !tag) return { overlaps: false }
      const overlaps = h4.left < tag.right && h4.right > tag.left && h4.top < tag.bottom && h4.bottom > tag.top
      return { overlaps }
    })
    return {
      insideConfig,
      overflowX: el.scrollWidth - el.clientWidth,
      anyHeadOverlap: heads.some(h => h.overlaps),
    }
  })
  expect(skillLayoutFromConfig.insideConfig).toBe(false)
  expect(skillLayoutFromConfig.overflowX).toBeLessThanOrEqual(1)
  expect(skillLayoutFromConfig.anyHeadOverlap).toBe(false)

  const promptText = await dialog.locator('textarea.skill-prompt-box').inputValue()
  expect(promptText).toContain('https://lottery.geeknull.cn/install-skill.md')
  expect(promptText).toContain('https://lottery.geeknull.cn/lottery-3d-import-skill.zip')

  // 真实点击下载 Skill 压缩包，校验魔数且根目录含 SKILL.md
  const skillDownload = page.waitForEvent('download')
  await dialog.locator('a.skill-primary-link').click()
  const dl = await skillDownload
  expect(dl.suggestedFilename()).toBe('lottery-3d-import-skill.zip')
  const zipPath = testInfo.outputPath('lottery-3d-import-skill.zip')
  await dl.saveAs(zipPath)
  const zipBuf = await readFile(zipPath)
  expect(zipBuf[0]).toBe(0x50)
  expect(zipBuf[1]).toBe(0x4b)
  expect(zipBuf.toString('utf8')).toContain('SKILL.md')

  // 校验随站提供的 install-skill.md 可访问
  const docRes = await request.get('/install-skill.md')
  expect(docRes.status()).toBe(200)
  expect(await docRes.text()).toContain('lottery-3d-import-skill.zip')

  // Escape 只关闭技能弹窗，保留底层配置面板
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('.lottery-config-panel')).toBeVisible()

  // 关闭配置面板后，先校验「更多工具」下拉菜单中每一项左右文案互不重叠且在视口内
  await page.locator('.lottery-config-panel .close-btn').click()
  await page.locator('.more-btn').click()
  const menu = page.locator('.stage-more-menu')
  await expect(menu).toBeVisible()
  const menuGeometry = await menu.evaluate(el => {
    const menuRect = el.getBoundingClientRect()
    const items = Array.from(el.querySelectorAll('.more-menu-item')).map(item => {
      const main = item.querySelector('.more-menu-main')
      const mainText = main?.querySelector('span')
      const small = item.querySelector('small')
      const mainTextRect = mainText?.getBoundingClientRect()
      const smallRect = small?.getBoundingClientRect()
      return {
        label: mainText?.textContent?.trim() ?? '',
        gap: mainTextRect && smallRect ? Math.round(smallRect.left - mainTextRect.right) : 999,
        mainOverflow: main ? Math.round(main.scrollWidth - main.clientWidth) : 0,
        itemOverflow: Math.round(item.scrollWidth - item.clientWidth),
        smallInsideMenu: smallRect ? smallRect.right <= menuRect.right + 1 : true,
      }
    })
    return {
      inViewport: menuRect.left >= 0 && menuRect.right <= window.innerWidth + 1,
      items,
    }
  })
  expect(menuGeometry.inViewport).toBe(true)
  for (const row of menuGeometry.items) {
    expect(row.gap, `菜单项「${row.label}」左右文案不应重叠`).toBeGreaterThanOrEqual(8)
    expect(row.mainOverflow, `菜单项「${row.label}」主标题不应被挤出`).toBeLessThanOrEqual(1)
    expect(row.itemOverflow, `菜单项「${row.label}」不应横向溢出`).toBeLessThanOrEqual(1)
    expect(row.smallInsideMenu, `菜单项「${row.label}」副标题不应超出菜单右边界`).toBe(true)
  }

  // 从右上角「更多工具 → 数据导入 Skill」打开弹窗并验证 Escape 关闭
  await menu.locator('.skill-btn').click()
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
})

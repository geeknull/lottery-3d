import type { Page } from '@playwright/test'
import { isCardScene, SCENES } from '../../src/views/lottery/stage/catalog'
import { drawOneRound, closeBanner, waitStageReady } from '../helpers'
import { test, expect } from './fixtures'

const config = {
  version: 1,
  headerTitle: '离线现场验证',
  prizes: [{ name: '现场奖', count: 2, everyTimeGet: 1 }],
  roster: ['离线张三', '离线李四', '离线王五'],
}

async function waitForServiceWorker(page: Page) {
  await expect.poll(() => page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration()
    return registration?.active?.state
  })).toBe('activated')
  // prompt 模式首次安装不 claim 当前页面，通过正常导航进入受控页面。
  if (!await page.evaluate(() => Boolean(navigator.serviceWorker.controller))) {
    await page.reload()
  }
  // 只有注册成功不足以证明当前页面已由缓存版本接管。
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
}

async function savedData(page: Page) {
  return page.evaluate(() => ({
    config: JSON.parse(localStorage.getItem('___lottery_config___') ?? 'null'),
    progress: JSON.parse(localStorage.getItem('___lottery___') ?? 'null'),
  }))
}

async function expectRestored(page: Page, winners: string[]) {
  await expect(page.locator('.lottery-header')).toHaveText(config.headerTitle)
  await expect(page.locator('.element .symbol')).toHaveText(config.roster)
  await expect(page.locator('.prize-item-count-text')).toHaveText('已抽 1/2')
  await expect(page.locator('.element.prize .symbol')).toHaveText(winners)
}

async function expectOfflineMusic(page: Page) {
  const bankUrl = /\/stage-instruments-[\w-]+\.mp3$/
  const requests: string[] = []
  page.on('request', r => { if (bankUrl.test(r.url())) requests.push(r.url()) })
  // 保留原生播放，分别记录合成音和 45.6 秒的乐器采样，排除短噪声。
  const probe = await page.evaluateHandle(() => {
    const synth = OscillatorNode.prototype.start
    const start = AudioBufferSourceNode.prototype.start
    const notes = {
      firstSynth: null as { context: BaseAudioContext; at: number } | null,
      count: 0,
      firstAt: 0,
      context: null as BaseAudioContext | null,
      restore() {
        OscillatorNode.prototype.start = synth
        AudioBufferSourceNode.prototype.start = start
      },
    }
    OscillatorNode.prototype.start = function (...args) {
      synth.apply(this, args)
      notes.firstSynth ??= { context: this.context, at: args[0] ?? 0 }
    }
    AudioBufferSourceNode.prototype.start = function (...args) {
      start.apply(this, args)
      if (!this.buffer || Math.abs(this.buffer.duration - 45.6) > 0.1) return
      if (notes.count === 0) notes.firstAt = args[0] ?? 0
      notes.context = this.context
      notes.count++
    }
    return notes
  })
  await page.getByRole('button', { name: '播放背景音乐', exact: true }).click()
  await expect.poll(() => probe.evaluate(({ firstSynth }) =>
    firstSynth?.context.state === 'running' && firstSynth.context.currentTime > firstSynth.at,
  )).toBe(true)
  await page.locator('.config-btn').click()
  await expect(page.locator('.music-preset-option', { hasText: '跟随舞台' })).toHaveAttribute('aria-pressed', 'true')
  expect(requests).toEqual([])

  // 断网播放中切换曲风，首次使用实录乐器时才从离线缓存读取。
  const [bank] = await Promise.all([
    page.waitForResponse(bankUrl),
    page.locator('.music-preset-option', { hasText: '山河鼓鸣' }).click(),
  ])
  expect(bank.fromServiceWorker()).toBe(true)
  expect(bank.status()).toBe(200)
  await expect.poll(() => probe.evaluate(({ firstSynth, context, firstAt }) =>
    firstSynth?.context.state === 'closed' && context?.state === 'running' && context.currentTime > firstAt,
  )).toBe(true)

  await page.locator('.close-btn').click()
  await page.getByRole('button', { name: '暂停背景音乐', exact: true }).click()
  const paused = await probe.evaluate(notes => notes.count)
  await expect.poll(() => probe.evaluate(notes => notes.context?.state)).toBe('closed')
  expect(await probe.evaluate(notes => notes.count)).toBe(paused)
  await probe.evaluate(notes => notes.restore())
  await probe.dispose()
}

test.beforeEach(async ({ page, productionSite }) => {
  await productionSite.deploy('first')
  await page.goto(productionSite.url)
  await waitForServiceWorker(page)
  await page.evaluate(value => {
    localStorage.setItem('___lottery_config___', JSON.stringify(value))
    localStorage.setItem('___lottery_appearance___', JSON.stringify({ autoShowcase: false }))
    localStorage.setItem('___lottery_countdown___', 'off')
  }, config)
  await page.reload()
  await expect(page.locator('.lottery-header')).toHaveText(config.headerTitle)
  await expect(page.locator('.element')).toHaveCount(config.roster.length)
  // 等待初始卡片飞入动画结束、舞台进入 idle 后再接受抽奖操作
  await waitStageReady(page)
})

test('断网刷新后能播放临界心跳、切换采样配乐并抽奖，再次刷新保留名单和进度', async ({ page, context }) => {
  await context.setOffline(true)
  const response = await page.reload()
  expect(response?.fromServiceWorker()).toBe(true)
  // 图标地址带 ?v=<内容 hash>，断网时仍要从离线缓存读出（Service Worker 查缓存时忽略 v 参数）
  const icons = await page.evaluate(async () => {
    const links = [...document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"], link[rel="apple-touch-icon"]')].map(link => link.href)
    const manifestLink = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')!
    const manifest = await (await fetch(manifestLink.href)).json() as { icons: { src: string }[] }
    const urls = [...links, ...manifest.icons.map(icon => new URL(icon.src, manifestLink.href).href)]
    return Promise.all(urls.map(async url => ({ url, status: (await fetch(url)).status })))
  })
  expect(icons).toHaveLength(6)
  for (const icon of icons) {
    expect(icon.url).toMatch(/\?v=[0-9a-f]{8}$/)
    expect(icon.status).toBe(200)
  }
  await waitStageReady(page)
  await expectOfflineMusic(page)
  await drawOneRound(page)
  await expect(page.locator('.banner-winner')).toHaveCount(1)
  await closeBanner(page)
  await expect(page.locator('.element.prize')).toHaveCount(1)
  const winners = await page.locator('.element.prize .symbol').allTextContents()
  const saved = await savedData(page)
  expect(saved.progress).not.toBeNull()

  const restored = await page.reload()
  expect(restored?.fromServiceWorker()).toBe(true)
  await expectRestored(page, winners)
  expect(await savedData(page)).toEqual(saved)
})

test('普通更新（非 breaking）默认后台静默激活、不弹窗不打断，下次刷新及断网重开自动生效', async ({ page, context, productionSite }) => {
  await drawOneRound(page)
  await closeBanner(page)
  await expect(page.locator('.element.prize')).toHaveCount(1)
  const winners = await page.locator('.element.prize .symbol').allTextContents()
  const saved = await savedData(page)
  await expect(page.locator('meta[name="pwa-e2e-release"]')).toHaveAttribute('content', 'first')

  // 记录旧 controller 身份，验证后台静默激活切换到新 SW 时未强刷当前页。
  await page.evaluate(() => {
    const w = window as unknown as { __prevSw?: ServiceWorker | null; __swChanged?: boolean }
    w.__prevSw = navigator.serviceWorker.controller
    w.__swChanged = false
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      w.__swChanged = true
    })
  })

  await productionSite.deploy('second')
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready
    await registration.update()
  })

  // 普通更新由 pwa-update 静默触发 skipWaiting，新 SW 接管但当前页不被强制刷新、不弹横幅。
  await expect.poll(() => page.evaluate(() => (window as unknown as { __swChanged?: boolean }).__swChanged)).toBe(true)
  await expect(page.locator('.lottery-update-banner')).toHaveCount(0)
  await expect(page.locator('meta[name="pwa-e2e-release"]')).toHaveAttribute('content', 'first')
  expect(await savedData(page)).toEqual(saved)

  // 下次手动刷新或离线重开即直接进入新版，名单与中奖进度完整保留。
  await context.setOffline(true)
  const response = await page.reload()
  expect(response?.fromServiceWorker()).toBe(true)
  await expect(page.locator('meta[name="pwa-e2e-release"]')).toHaveAttribute('content', 'second')
  await expectRestored(page, winners)
  expect(await savedData(page)).toEqual(saved)
})

test('破坏性更新（breaking: true）不自动升级，弹出横幅等待确认后升级并保留进度', async ({ page, context, productionSite }) => {
  await drawOneRound(page)
  await closeBanner(page)
  await expect(page.locator('.element.prize')).toHaveCount(1)
  const winners = await page.locator('.element.prize .symbol').allTextContents()
  const saved = await savedData(page)
  await expect(page.locator('meta[name="pwa-e2e-release"]')).toHaveAttribute('content', 'first')

  await productionSite.deploy('breaking')
  // 执行浏览器真实更新检查，不等待应用的五分钟定时器。
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready
    await registration.update()
  })
  await expect.poll(() => page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration()
    return registration?.waiting?.state
  })).toBe('installed')
  await expect(page.locator('.lottery-update-banner')).toBeVisible()
  await page.locator('.update-detail-toggle').click()
  await expect(page.locator('.update-notes')).toContainText('不兼容数据结构升级')
  await expect(page.locator('meta[name="pwa-e2e-release"]')).toHaveAttribute('content', 'first')
  expect(await savedData(page)).toEqual(saved)

  await Promise.all([
    page.waitForEvent('framenavigated', frame => frame === page.mainFrame()),
    page.locator('.update-apply').click(),
  ])
  await expect(page.locator('meta[name="pwa-e2e-release"]')).toHaveAttribute('content', 'breaking')
  await waitForServiceWorker(page)
  await expectRestored(page, winners)
  expect(await savedData(page)).toEqual(saved)

  await context.setOffline(true)
  const response = await page.reload()
  expect(response?.fromServiceWorker()).toBe(true)
  await expect(page.locator('meta[name="pwa-e2e-release"]')).toHaveAttribute('content', 'breaking')
  await expectRestored(page, winners)
  expect(await savedData(page)).toEqual(saved)
})

test('断网首次切换所有舞台，绘制场景与星光名片均能开抽并重开', async ({ page, context }) => {
  await context.setOffline(true)
  await page.locator('.appearance-btn').click()
  await expect(page.locator('[data-scene-id]')).toHaveCount(SCENES.length)
  for (const { id } of SCENES) {
    if (isCardScene(id)) continue
    await page.locator('[data-scene-id="' + id + '"]').click()
    await expect(page.locator('#container')).toHaveAttribute('data-scene', id)
    await expect(page.locator('.scene-art')).toBeVisible()
    await expect(page.locator('#primaryCta')).toBeEnabled()
  }
  await page.locator('.drawer-close').click()
  await drawOneRound(page)
  await expect(page.locator('.scene-results li')).toHaveCount(1)
  const data = await savedData(page)
  expect((await page.reload())?.fromServiceWorker()).toBe(true)
  await waitStageReady(page)
  await expect(page.locator('#container')).toHaveAttribute('data-scene', SCENES.filter(({ id }) => !isCardScene(id)).at(-1)!.id)
  expect(await savedData(page)).toEqual(data)

  await page.locator('.appearance-btn').click()
  await page.getByRole('button', { name: '星光名片', exact: true }).click()
  await page.locator('.drawer-close').click()
  await waitStageReady(page)
  await expect(page.locator('.evolution-backdrop')).toBeVisible()
  await drawOneRound(page)
  const final = await savedData(page)
  expect(final.progress.drawLog).toHaveLength(2)
  expect((await page.reload())?.fromServiceWorker()).toBe(true)
  await waitStageReady(page)
  await expect(page.locator('#container')).toHaveAttribute('data-scene', 'evolution')
  await expect(page.locator('.evolution-backdrop')).toBeVisible()
  await expect(page.locator('.element.prize')).toHaveCount(2)
  expect(await savedData(page)).toEqual(final)
})

test('断网恢复出厂设置仍能加载默认场景并重新抽奖', async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await context.setOffline(true)
  await drawOneRound(page)
  await closeBanner(page)
  await page.locator('.config-btn').click()
  await page.getByRole('button', { name: '恢复出厂设置' }).click()
  await page.getByRole('button', { name: '继续', exact: true }).click()
  const [response] = await Promise.all([
    page.waitForResponse(r => r.request().isNavigationRequest()),
    page.getByRole('button', { name: '确认清空' }).click(),
  ])
  expect(response.fromServiceWorker()).toBe(true)
  await waitStageReady(page)
  await expect(page.locator('#container')).toHaveAttribute('data-scene', 'corona')
  await expect(page.locator('.lottery-header')).toHaveText('幸运大抽奖')
  expect(await savedData(page)).toEqual({ config: null, progress: null })
  await drawOneRound(page)
  expect((await savedData(page)).progress.drawLog).toHaveLength(1)
})

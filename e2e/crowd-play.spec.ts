import { expect, test, type Page } from '@playwright/test'
import { gotoFresh } from './helpers'

const storage = {
  ___lottery_appearance___: JSON.stringify({ sceneId: 'capsule', autoShowcase: false }),
  ___lottery_countdown___: 'off',
}
const phase = (page: Page, state: string) => expect(page.locator('.lottery-wrap')).toHaveAttribute('data-stage-phase', state, { timeout: 15_000 })
const rounds = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('___lottery___') ?? '{}').drawLog?.length ?? 0)

async function openTool(page: Page, name: string) {
  await page.getByRole('button', { name: '更多工具' }).click()
  await page.getByRole('menuitem', { name }).click()
}

// 用可调音量的信号代替真实话筒，测试时自行决定什么时候喊。
async function fakeMic(page: Page) {
  await page.addInitScript(() => {
    const state = window as unknown as { shoutAs(volume: number): void; micTrack?: MediaStreamTrack }
    let gain: GainNode
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new AudioContext()
      await ctx.resume()
      const source = ctx.createOscillator()
      gain = ctx.createGain()
      gain.gain.value = 0.002
      const out = ctx.createMediaStreamDestination()
      source.connect(gain).connect(out)
      source.start()
      state.micTrack = out.stream.getAudioTracks()[0]
      return out.stream
    }
    state.shoutAs = volume => { gain.gain.value = volume }
  })
}

test.describe('全场呐喊', () => {
  test('安静时不停，喊满自动停止且只抽一轮，关闭后释放话筒', async ({ page }) => {
    await fakeMic(page)
    await gotoFresh(page, { storage })
    await openTool(page, '全场呐喊')
    await expect(page.getByText('全场呐喊已就绪')).toBeVisible()
    await page.locator('#primaryCta').click()
    await phase(page, 'spinning')
    await page.waitForTimeout(1500)
    await expect(page.locator('.shout-call span')).toHaveText('0%')
    await phase(page, 'spinning')

    await page.evaluate(() => (window as unknown as { shoutAs(v: number): void }).shoutAs(0.7))
    await phase(page, 'presenting')
    expect(await rounds(page)).toBe(1)

    // 声音没停也不能自己开始或再抽一轮。
    await page.waitForTimeout(600)
    await phase(page, 'presenting')
    expect(await rounds(page)).toBe(1)

    await page.getByRole('button', { name: '关闭全场呐喊' }).click()
    await expect(page.locator('.lottery-shout')).toHaveCount(0)
    expect(await page.evaluate(() => (window as unknown as { micTrack: MediaStreamTrack }).micTrack.readyState)).toBe('ended')
  })

  test('没有话筒时说明原因并自动关闭，手动抽奖不受影响', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'mediaDevices', { value: undefined }))
    await gotoFresh(page, { storage })
    await openTool(page, '全场呐喊')
    await expect(page.getByText('当前网址不能使用话筒')).toBeVisible()
    await expect(page.locator('.lottery-shout')).toHaveCount(0)
    await page.locator('#primaryCta').click()
    await phase(page, 'spinning')
    await page.locator('#primaryCta').click()
    await phase(page, 'presenting')
  })
})

test('鼠标点过顶栏按钮后，空格仍然开始抽奖', async ({ page }) => {
  await gotoFresh(page, { storage })
  const sound = page.locator('.stage-topbar-right button').nth(1)
  await sound.click()
  const label = await sound.getAttribute('aria-label')
  await page.keyboard.press('Space')
  await phase(page, 'spinning')
  expect(await sound.getAttribute('aria-label')).toBe(label)
})

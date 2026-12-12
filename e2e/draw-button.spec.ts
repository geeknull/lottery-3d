import { expect, test, type Locator, type Page } from '@playwright/test'
import { contrastRatio } from '../src/views/lottery/core/custom-colors'
import { gotoFresh, REDUCED_MOTION } from './helpers'

test.use(REDUCED_MOTION)

type Rgb = [number, number, number]

// 浏览器把色标解析为 rgb / rgba。霓虹按钮有透明度，先与控制栏底色合成。
function rgb(css: string, backdrop: Rgb = [0, 0, 0]): Rgb {
  const [r, g, b, alpha = 1] = css.slice(css.indexOf('(') + 1, -1).split(',').map(Number)
  return [r, g, b].map((channel, i) => channel * alpha + backdrop[i] * (1 - alpha)) as Rgb
}

// 在按钮内部解析主题变量，涵盖实际继承的纯色、渐变和半透明配色。
async function checkButton(button: Locator, mode: 'start' | 'hover' | 'stop') {
  const colors = await button.evaluate((el, mode) => {
    const probe = document.createElement('span')
    const spinning = mode === 'stop'
    probe.style.background = spinning ? 'var(--cta-spin-bg)' : mode === 'hover' ? 'var(--cta-bg-hover)' : 'var(--cta-bg)'
    probe.style.color = spinning ? 'var(--cta-spin-text)' : 'var(--cta-text)'
    probe.style.borderColor = 'var(--cta-border)'
    el.append(probe)
    const palette = (node: Element) => {
      const style = getComputedStyle(node)
      return [style.color, style.backgroundColor, style.backgroundImage, style.borderColor]
    }
    const actual = palette(el)
    const expected = palette(probe)
    probe.remove()
    const dock = getComputedStyle(el).getPropertyValue('--surface-strong').trim()
    return { actual, expected, dock, theme: document.documentElement.dataset.theme }
  }, mode)
  const label = `${colors.theme} ${mode}`
  expect(colors.actual, label).toEqual(colors.expected)
  const [text, base, gradient] = colors.actual
  const stops = gradient === 'none' ? [base] : gradient.match(/rgba?\([^)]+\)/g) ?? []
  expect(stops.length, label).toBeGreaterThan(0)
  for (const stop of stops) {
    expect(contrastRatio(rgb(text), rgb(stop, rgb(colors.dock))), label).toBeGreaterThanOrEqual(4.5)
  }
}

async function cycleThemes(page: Page, button: Locator, mode: 'start' | 'hover' | 'stop') {
  const themes: string[] = await page.evaluate(async () => {
    const path = '/src/views/lottery/core/lottery-theme.ts'
    return (await import(path)).THEMES.map((t: { id: string }) => t.id)
  })
  for (const id of themes) {
    await page.evaluate(async id => {
      const path = '/src/views/lottery/core/lottery-theme.ts'
      const theme = await import(path)
      theme.applyTheme(id)
    }, id)
    if (mode === 'start') await page.mouse.move(1, 1)
    else await button.hover()
    await checkButton(button, mode)
  }
}

test('展示窗所有配色在悬停、按下及停留开抽时均保留对应的文字和底色', async ({ page }) => {
  await gotoFresh(page, { autoShowcase: true })
  await expect(page.locator('#container')).toHaveAttribute('data-scene', 'corona')
  const button = page.locator('#primaryCta')
  await cycleThemes(page, button, 'start')
  await cycleThemes(page, button, 'hover')
  await button.click()
  await expect(button).toHaveClass(/is-spinning/)
  await cycleThemes(page, button, 'stop')
  await page.mouse.down()
  await checkButton(button, 'stop')
  await page.mouse.up()
  await expect(page.locator('.lottery-wrap')).toHaveAttribute('data-stage-phase', 'presenting')
  await page.mouse.move(1, 1)
  await page.keyboard.press('Tab')
  await page.keyboard.press('Shift+Tab')
  await expect(button).toBeFocused()
  await expect(button).toHaveCSS('outline-style', 'solid')
})

test('双屏控制窗悬停开抽不串色，停止后恢复开始配色', async ({ page }) => {
  await gotoFresh(page, { autoShowcase: true, storage: { ___lottery_theme___: 'obsidian' } })
  const opened = page.waitForEvent('popup')
  await page.locator('.dual-screen-btn').click()
  const control = await opened
  const button = control.locator('.control-cta')
  await expect(button).toBeEnabled()
  await button.hover()
  await checkButton(button, 'hover')
  await button.click()
  await expect(button).toHaveClass(/is-spinning/)
  await checkButton(button, 'stop')
  await control.mouse.move(1, 1)
  await checkButton(button, 'stop')
  await button.click()
  await expect(page.locator('.lottery-wrap')).toHaveAttribute('data-stage-phase', 'presenting')
  await expect(button).toBeEnabled()
  await button.hover()
  await checkButton(button, 'hover')
})

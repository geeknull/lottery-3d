import { chromium } from '@playwright/test'
import { parseArgs } from 'node:util'

const baseURL = process.env.BENCH_URL || 'http://127.0.0.1:18182'
const scenes = [
  'corona', 'mobius', 'lantern', 'landscape', 'corridor',
  'newspaper', 'fireworks', 'double-helix',
  'departures', 'neon-street', 'capsule',
  'original', 'evolution',
]

function cases() {
  const { values } = parseArgs({ options: {
    scene: { type: 'string' }, count: { type: 'string' }, help: { type: 'boolean' },
  } })
  if (values.help) {
    console.log('node scripts/benchmark-scenes.mjs [--scene corona] [--count 500]')
    console.log('可选场景', scenes.join(', '))
    return []
  }
  if (values.scene !== undefined && !scenes.includes(values.scene)) {
    throw new Error('未知场景，可选 ' + scenes.join(', '))
  }
  const count = Number(values.count ?? 500)
  if (!Number.isSafeInteger(count) || count < 1) throw new Error('人数必须为正整数')
  const selected = values.scene ? [values.scene] : scenes
  const runs = selected.map(sceneId => ({ sceneId, count }))
  if (values.scene === undefined && values.count === undefined) {
    // 经典舞台 3000 人可能没有足够帧用于统计，保留显式选项单独诊断。
    runs.push({ sceneId: 'original', count: 1000 })
    for (const sceneId of ['corona', 'neon-street', 'evolution']) {
      for (const n of [1000, 3000]) runs.push({ sceneId, count: n })
    }
  }
  return runs
}

function seed({ sceneId, count }) {
  localStorage.setItem('___lottery_appearance___', JSON.stringify({ sceneId, autoShowcase: false }))
  localStorage.setItem('___lottery_config___', JSON.stringify({
    version: 1, headerTitle: '舞台性能采样',
    prizes: [{ name: '测试奖', count: Math.min(30, count), everyTimeGet: Math.min(10, count) }],
    roster: Array.from({ length: count }, (_, i) => '参会者 ' + (i + 1)),
    avatarStyle: 'letter-rich', avatarAutoDowngrade: true,
  }))
  localStorage.setItem('___lottery_countdown___', 'off')
  localStorage.setItem('___lottery_sound___', 'off')
}

// Canvas 统计主画布绘制，CSS3D 统计整组卡片的相机变换。
// 同一帧的多次更新只计一次，跳过空跑的 rAF，不代表 GPU 上屏次数。
async function sample(stage, duration) {
  const canvas = stage.querySelector('canvas.scene-art')
  const stamps = []
  let pending = false
  function mark() {
    pending = false
    const now = document.timeline.currentTime
    if (now !== null && now !== stamps.at(-1)) stamps.push(now)
  }
  let release
  if (canvas) {
    const context = canvas.getContext('2d')
    const restore = context.restore
    context.restore = function () {
      restore.call(this)
      if (!pending) {
        pending = true
        queueMicrotask(mark)
      }
    }
    release = () => { context.restore = restore }
  } else {
    const camera = stage.querySelector('.element')?.parentElement
    if (!camera) throw new Error('未找到 CSS3D 相机容器')
    const observer = new MutationObserver(mark)
    observer.observe(camera, { attributeFilter: ['style'] })
    release = () => observer.disconnect()
  }
  const start = performance.now()
  try {
    await new Promise(resolve => setTimeout(resolve, duration))
  } finally {
    release()
  }
  const elapsed = performance.now() - start
  if (!stage.isConnected || stamps.length < 2) throw new Error('舞台已切换或没有足够的绘制帧')
  const intervals = stamps.slice(1).map((stamp, i) => stamp - stamps[i]).sort((a, b) => a - b)
  const p95 = intervals[Math.floor(intervals.length * .95)]
  return {
    width: canvas?.width ?? stage.clientWidth,
    timing: (1000 * stamps.length / elapsed).toFixed(1) + ' / ' + p95.toFixed(1),
  }
}

async function measure(browser, run) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' })
  try {
    await context.addInitScript(seed, run)
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(baseURL)
    if (await page.locator('script[src*="/@vite/client"]').count()) throw new Error('请使用生产构建预览')
    const phase = name => page.locator('.lottery-wrap[data-stage-phase="' + name + '"]').waitFor()
    const stage = page.locator('#container[data-scene="' + run.sceneId + '"]')
    const button = page.locator('#primaryCta')
    await phase('idle')
    await stage.waitFor()
    if (run.sceneId === 'evolution') await stage.locator('.evolution-backdrop').waitFor()
    await page.waitForTimeout(2000)
    const idle = await stage.evaluate(sample, 2000)
    await button.click()
    await phase('spinning')
    const spinning = await stage.evaluate(sample, 3000)
    await button.click()
    await phase('presenting')
    if (errors.length) throw new Error(errors.join('\n'))
    if (!await stage.isVisible()) throw new Error('揭晓时舞台不可见')
    if (run.sceneId === 'evolution' || run.sceneId === 'original') {
      if (await stage.locator('.winner-current:visible').count() !== Math.min(10, run.count)) throw new Error('中奖卡片数量不符')
    } else if (!await stage.locator('canvas.scene-art').isVisible()) throw new Error('揭晓时舞台画布不可见')
    const valid = await page.evaluate(count => {
      const log = JSON.parse(localStorage.getItem('___lottery___') ?? 'null')?.drawLog
      return log?.length === 1 && log[0].type === 'draw' && log[0].poolIds?.length === count
        && log[0].winnerIds?.length === Math.min(10, count)
    }, run.count)
    if (!valid) throw new Error('抽奖流水中的奖池人数或中奖人数不符')
    const width = idle.width === spinning.width ? String(idle.width) : idle.width + '→' + spinning.width
    console.log(run.sceneId.padEnd(13), String(run.count).padStart(5), '   ',
      idle.timing.padStart(13), '   ', spinning.timing.padStart(13), '   ', width)
  } finally {
    await context.close()
  }
}

const runs = cases()
if (runs.length) {
  const browser = await chromium.launch()
  try {
    console.log(baseURL, 'Chromium', browser.version(), '1440×900，绘制 FPS / p95 间隔 (ms)')
    console.log('场景           人数        待机 (2s)         转动 (3s)      画布或舞台宽 (px)')
    for (const run of runs) {
      try {
        await measure(browser, run)
      } catch (error) {
        throw new Error(run.sceneId + ' ' + run.count + ' 人采样失败', { cause: error })
      }
    }
  } finally {
    await browser.close()
  }
}

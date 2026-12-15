import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { GO_MS, HEARTBEAT_BEATS, PREPARE_MS, STEP_MS } from '../core/heartbeat-timing'
import corona from '../scenes/corona'
import { heartbeatMotion } from '../scenes/corona-heartbeat'
import type { Frame } from './art'
import { createCanvasStage } from './canvas'
import { stageData } from './data'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function mount(supportsHeartbeat = corona.supportsHeartbeat) {
  const host = document.createElement('div')
  Object.defineProperties(host, { clientWidth: { value: 390 }, clientHeight: { value: 540 } })
  const context = { save() {}, restore() {}, setTransform() {} }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => context as unknown as CanvasRenderingContext2D)
  let draw: FrameRequestCallback
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { draw = callback; return 1 })
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  const paint = vi.fn<(frame: Frame) => void>()
  const data = stageData([])
  const stage = createCanvasStage(host, Object.assign(() => paint, { supportsHeartbeat }), {
    event: '年度盛典', person: data.person, candidates: () => data.candidates(undefined, []),
  })
  onTestFinished(stage.dispose)
  return { ...stage, paint, frame: () => paint.mock.lastCall?.[0], next: () => draw(performance.now() + 100) }
}

it('仅支持心跳的舞台同步接收拍点，GO 交给滚动，下一轮关倒数不继承', async () => {
  expect(mount(false).driver.heartbeat).toBeUndefined()
  const { driver, frame } = mount()
  for (const cue of ['prepare', 3, 2, 1, 0] as const) {
    expect(driver.heartbeat?.(cue)).toBe(true)
    expect(frame()?.heartbeat).toMatchObject({ cue, ageMs: 0 })
  }
  driver.heartbeat?.(null)
  expect(frame()?.heartbeat?.cue).toBe(0)
  await driver.spin(new AbortController().signal)
  expect(frame()).toMatchObject({ phase: 'spinning', compact: true, heartbeat: { cue: null } })
  await driver.stop()
  await driver.spin(new AbortController().signal)
  expect(frame()?.heartbeat).toBeUndefined()
})

it('取消和销毁不留倒数，绘制故障和减少动态时不接管字幕', () => {
  const { driver, frame, next, paint, dispose } = mount()
  driver.heartbeat?.(3)
  driver.heartbeat?.(null)
  next()
  expect(frame()?.heartbeat).toBeUndefined()
  paint.mockImplementationOnce(() => { throw new Error('模拟绘制失败') })
  expect(driver.heartbeat?.(2)).toBe(false)
  dispose()
  expect(driver.heartbeat?.(1)).toBe(false)
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  expect(mount().driver.heartbeat?.('prepare')).toBe(false)
})

it('日冕光圈跟随共用心跳时点，最后 150 毫秒收光，GO 后回到正常大小', () => {
  expect(heartbeatMotion({ cue: 'prepare', ageMs: PREPARE_MS, totalMs: PREPARE_MS }).gather).toBe(1)
  for (const cue of [3, 2, 1] as const) {
    for (const onset of HEARTBEAT_BEATS[cue]) {
      expect(heartbeatMotion({ cue, ageMs: onset * 1000 + 32, totalMs: 0 }).kick).toBeGreaterThan(.3)
    }
  }
  expect(heartbeatMotion({ cue: 1, ageMs: STEP_MS - 150, totalMs: 0 }).silence).toBe(1)
  expect(heartbeatMotion({ cue: 0, ageMs: GO_MS, totalMs: 0 }).scale).toBeCloseTo(1, 2)
})

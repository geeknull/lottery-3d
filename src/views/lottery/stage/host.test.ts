import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import lotteryConfig from '../core/lottery-config'
import { getStageAppearance, updateStageAppearance } from '../core/stage-appearance'
import { loadSelectedStage, original } from './driver'
import { mountStage } from './host'

const { cards, disposeCards, lighting, disposeLighting } = vi.hoisted(() => {
  const disposeCards = vi.fn()
  const disposeLighting = vi.fn()
  return {
    cards: vi.fn(() => ({ dispose: disposeCards })),
    disposeCards,
    lighting: vi.fn(() => disposeLighting),
    disposeLighting,
  }
})
vi.mock('../3d/3d', () => ({ createLotteryScene: cards }))
vi.mock('../3d/evolution-lighting', () => ({ mountEvolutionLighting: lighting }))
vi.mock('../components/feedback', () => ({ toast: vi.fn() }))

let host: HTMLElement
let dispose: () => void

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(original, 'idle').mockResolvedValue()
  updateStageAppearance({ sceneId: 'original', autoShowcase: false })
  host = document.createElement('div')
  dispose = mountStage(host, lotteryConfig, vi.fn())
})

afterEach(() => {
  dispose()
  vi.restoreAllMocks()
})

it('经典与星光名片共用同一组卡片，离开和卸载各回收一次光效', async () => {
  updateStageAppearance({ sceneId: 'evolution' })
  await loadSelectedStage()
  expect(lighting).toHaveBeenCalledWith(host)
  updateStageAppearance({ sceneId: 'original' })
  await loadSelectedStage()
  expect(disposeLighting).toHaveBeenCalledOnce()
  expect(disposeCards).not.toHaveBeenCalled()
  updateStageAppearance({ sceneId: 'evolution' })
  await loadSelectedStage()
  expect(cards).toHaveBeenCalledOnce()
  expect(host.dataset.scene).toBe('evolution')
  dispose()
  expect(disposeCards).toHaveBeenCalledOnce()
  expect(disposeLighting).toHaveBeenCalledTimes(2)
})

it('异步光效返回前切回经典舞台时，旧请求不能再挂载', async () => {
  updateStageAppearance({ sceneId: 'evolution' })
  const pending = loadSelectedStage()
  updateStageAppearance({ sceneId: 'original' })
  await loadSelectedStage()
  await pending
  expect(lighting).not.toHaveBeenCalled()
  expect(host.dataset.scene).toBe('original')
})

it('光效初始化失败时保留经典舞台和卡片清理回调', async () => {
  lighting.mockImplementationOnce(() => { throw new Error('模拟光效初始化失败') })
  updateStageAppearance({ sceneId: 'evolution' })
  await loadSelectedStage()
  expect(getStageAppearance().sceneId).toBe('original')
  expect(host.dataset.scene).toBe('original')
  expect(cards).toHaveBeenCalledOnce()
  dispose()
  expect(disposeCards).toHaveBeenCalledOnce()
})

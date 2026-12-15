import { describe, it, expect, vi } from 'vitest'
import { beat, signal, type Layer } from './lottery-audio-core'
import { countIn, rollUnit } from './lottery-roll'

vi.mock('./lottery-audio-core', () => ({
  beat: vi.fn(), signal: vi.fn(), note: vi.fn(), swell: vi.fn(),
}))

describe.each(['game-show', 'neo-chinese', 'neon-party'] as const)('%s 抽奖节奏', preset => {
  it('每个数字开头给出提示音，鼓点从两拍加密到四拍、八拍，不挤入下一格', () => {
    const track = {} as Layer
    for (const [count, hits] of [[3, 2], [2, 4], [1, 8]]) {
      vi.clearAllMocks()
      countIn(track, 1, preset, count, 0.8)
      expect(signal).toHaveBeenCalledOnce()
      expect(vi.mocked(signal).mock.calls[0][1]).toBe(1)
      const times = new Set(vi.mocked(beat).mock.calls.map(call => call[2]))
      expect([...times]).toEqual(Array.from({ length: hits }, (_, i) => 1 + i * 0.8 / hits))
    }
  })

  it('滚动起步迅速提速，长时间滚动保持上限', () => {
    const unit = (step: number) => rollUnit(step, preset)
    const first = Array.from({ length: 7 }, (_, i) => unit(i)).reduce((a, b) => a + b)
    expect(first).toBeCloseTo(0.82, 1)
    expect(unit(7)).toBeLessThan(unit(0) * 0.85)
    expect(unit(48)).toBeLessThan(unit(7))
    expect(unit(4800)).toBe(unit(48))
  })
})

import { describe, it, expect, vi } from 'vitest'
import * as heartbeat from './lottery-heartbeat-player'
import { createDynamicSynth, scores, stepSeconds } from './lottery-music-synth'
import { SCENES } from '../stage/catalog'
import { sceneMusic } from './music-presets'

it('每个舞台都匹配有效的配乐，每套曲目都有默认舞台', () => {
  expect(Object.keys(sceneMusic).sort()).toEqual(SCENES.map(scene => scene.id).sort())
  expect(new Set(Object.values(sceneMusic))).toEqual(new Set(['game-show', ...Object.keys(scores)]))
})

it('仅开启音效时连续收到倒数拍点，不重复清空心跳的延音', () => {
  const player = { hit: vi.fn(), rest: vi.fn(), countdown: vi.fn(), brake: vi.fn(), stop: vi.fn() }
  const spy = vi.spyOn(heartbeat, 'createHeartbeatPlayer').mockReturnValue(player)
  try {
    const synth = createDynamicSynth('game-show', 'countdown')!
    for (const beat of ['prepare', 3, 2, 1, 0] as const) {
      synth.setPhase('countdown')
      synth.countdown(beat, .8)
    }
    expect(player.rest).toHaveBeenCalledTimes(1)
    expect(player.countdown).toHaveBeenCalledTimes(5)
    synth.setPhase('spinning')
    synth.setPhase('suspense')
    expect(player.rest).toHaveBeenCalledTimes(2)
  } finally {
    spy.mockRestore()
  }
})

describe.each(Object.entries(scores))('%s 的滚动节奏', (_, score) => {
  it('第一小节快速加速，随后平缓提升，长时间等待仍有上限', () => {
    const unit = (step: number) => stepSeconds(score, step)
    expect(unit(0)).toBeCloseTo(15 / score.spinBpm[0], 6)
    expect(unit(8)).toBeLessThan(unit(0))
    expect(unit(64)).toBeLessThan(unit(8))
    expect(unit(6400)).toBe(unit(64))
    expect(unit(6400)).toBeCloseTo(15 / score.spinBpm[1], 6)
  })
})

import { describe, expect, it } from 'vitest'
import { advanceShout, quietShout, samplesToDb, type ShoutState } from './shout-meter'

function run(state: ShoutState, db: number, seconds: number, charging: boolean) {
  for (let t = 0; t < seconds; t += 0.05) state = advanceShout(state, db, 0.05, charging)
  return state
}

describe('全场呐喊蓄力', () => {
  it('安静时不蓄力，全力喊约三秒满格', () => {
    const ready = run(quietShout(), -50, 3, false)
    expect(run(ready, -50, 5, true).energy).toBe(0)
    expect(run(ready, -18, 1.5, true).energy).toBeLessThan(0.7)
    expect(run(ready, -18, 3.5, true).energy).toBe(1)
  })

  it('持续的背景音乐计入底噪，不会自己喊满', () => {
    const ready = run(quietShout(), -32, 12, false)
    expect(ready.floor).toBeGreaterThan(-36)
    expect(run(ready, -31, 30, true).energy).toBe(0)
  })

  it('停下来会慢慢回落，离开转动阶段清零', () => {
    const half = run(run(quietShout(), -50, 3, false), -18, 1.5, true)
    const rest = run(half, -50, 2, true)
    expect(rest.energy).toBeLessThan(half.energy)
    expect(rest.energy).toBeGreaterThan(0)
    expect(advanceShout(rest, -18, 0.05, false).energy).toBe(0)
  })

  it('无声和空采样得到有限的分贝值', () => {
    expect(samplesToDb(new Float32Array(64))).toBe(-100)
    expect(samplesToDb(new Float32Array())).toBe(-100)
    expect(samplesToDb(new Float32Array(64).fill(1))).toBeCloseTo(0)
  })
})

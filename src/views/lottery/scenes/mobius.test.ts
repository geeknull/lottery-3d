import { describe, expect, it } from 'vitest'
import { mobiusSection } from './mobius'

describe('莫比乌斯环', () => {
  it('转过一周，带子两边互换且中心线连续', () => {
    for (const sway of [-1, 0, 1]) {
      for (let i = 0; i < 12; i++) {
        const t = i * Math.PI / 6
        const a = mobiusSection(t, sway)
        const b = mobiusSection(t + 2 * Math.PI, sway)
        expect(a.x).toBeCloseTo(b.x)
        expect(a.y).toBeCloseTo(b.y)
        expect(a.z).toBeCloseTo(b.z)
        expect(a.vx).toBeCloseTo(-b.vx)
        expect(a.vy).toBeCloseTo(-b.vy)
      }
    }
  })

  it('正面和背面在中央交叉，前后有足够间隔，带面不侧对镜头', () => {
    const front = mobiusSection(0, 0)
    const back = mobiusSection(Math.PI, 0)
    expect(front.x).toBeCloseTo(back.x)
    expect(front.y).toBeCloseTo(back.y)
    expect(front.dx * back.dx).toBeLessThan(0)
    expect(front.dy * back.dy).toBeGreaterThan(0)
    expect(front.z - back.z).toBeGreaterThan(2 * Math.hypot(front.vx, front.vy))
    expect(Math.abs(front.normal)).toBeGreaterThan(.8)
    expect(Math.abs(back.normal)).toBeGreaterThan(.8)
  })
})

import { describe, it, expect, beforeEach, vi } from 'vitest'
import { runCountdown, playCountdown, isCountdownEnabled, setCountdownEnabled } from './lottery-countdown'
import { bus } from './event-bus'

beforeEach(() => localStorage.clear())

describe('开关', () => {
  it('默认开启', () => {
    expect(isCountdownEnabled()).toBe(true)
  })
  it('存储被禁止时默认开启，切换不抛错', () => {
    const denied = () => { throw new DOMException('denied', 'SecurityError') }
    try {
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(denied)
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(denied)
      expect(isCountdownEnabled()).toBe(true)
      expect(() => setCountdownEnabled(false)).not.toThrow()
    } finally {
      vi.restoreAllMocks()
    }
  })
  it('关闭后持久化', () => {
    setCountdownEnabled(false)
    expect(isCountdownEnabled()).toBe(false)
    expect(localStorage.getItem('___lottery_countdown___')).toBe('off')
  })
})

describe('runCountdown', () => {
  it('从 3 依次播报 3→2→1→0(GO)→-1(隐藏)', async () => {
    const ticks: number[] = []
    await runCountdown(3, { onTick: n => ticks.push(n), wait: async () => {} })
    expect(ticks).toEqual([3, 2, 1, 0, -1])
  })

  it('每个数字和 GO 都在字幕更新时起拍，隐藏字幕不发声', async () => {
    const events: string[] = []
    await runCountdown(3, {
      onTick: n => events.push('字幕' + n),
      beep: (n, seconds) => events.push('起拍' + n + '/' + seconds),
      wait: async ms => { events.push('等待' + ms) },
    })
    expect(events).toEqual([
      '字幕3', '起拍3/0.8', '等待800', '字幕2', '起拍2/0.8', '等待800',
      '字幕1', '起拍1/0.8', '等待800', '字幕0', '起拍0/0.5', '等待500', '字幕-1',
    ])
  })

  it('每步之间等待（数字之间 + GO 停留）', async () => {
    const waits: number[] = []
    await runCountdown(3, { onTick: () => {}, wait: async ms => { waits.push(ms) } })
    expect(waits.length).toBe(4) // 3、2、1 各一次 + GO 停留一次
    expect(waits.every(ms => ms > 0)).toBe(true)
  })

  it('支持自定义起始秒数', async () => {
    const ticks: number[] = []
    await runCountdown(5, { onTick: n => ticks.push(n), wait: async () => {} })
    expect(ticks).toEqual([5, 4, 3, 2, 1, 0, -1])
  })

  it('取消后隐藏字幕，不继续播报后续数字或 GO', async () => {
    const abort = new AbortController()
    const ticks: number[] = []
    await runCountdown(3, { onTick: n => ticks.push(n), wait: async () => abort.abort() }, abort.signal)
    expect(ticks).toEqual([3, -1])
  })

  it('真实等待在取消时立即清理定时器并结束 Promise', async () => {
    vi.useFakeTimers()
    const abort = new AbortController()
    const onTick = vi.fn()
    bus.on('countdown', onTick)
    try {
      const running = playCountdown(3, abort.signal)
      abort.abort()
      await running
      expect(onTick.mock.calls).toEqual([[{ prepareMs: 1200 }], [-1]])
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      bus.off('countdown', onTick)
      vi.useRealTimers()
    }
  })
})

describe('临界心跳与舞台联动', () => {
  it('日冕接管数字后不叠加通用字幕，4.1 秒后移交滚动', async () => {
    vi.useFakeTimers()
    const onTick = vi.fn()
    const draw = vi.fn(() => true)
    bus.on('countdown', onTick)
    try {
      const running = playCountdown(3, undefined, draw)
      expect(draw.mock.calls).toEqual([['prepare']])
      await vi.advanceTimersByTimeAsync(1199)
      expect(draw).toHaveBeenCalledOnce()
      for (const n of [3, 2, 1, 0]) {
        await vi.advanceTimersByTimeAsync(n === 3 ? 1 : 800)
        expect(draw).toHaveBeenLastCalledWith(n)
      }
      await vi.advanceTimersByTimeAsync(500)
      await running
      expect(draw).toHaveBeenLastCalledWith(null)
      expect(onTick.mock.calls).toEqual([[-1]])
    } finally {
      bus.off('countdown', onTick)
      vi.useRealTimers()
    }
  })

  it('画布中途失效只回退一次，不再把两层字幕叠起来', async () => {
    vi.useFakeTimers()
    const onTick = vi.fn()
    const draw = vi.fn((step: unknown) => step !== 2)
    bus.on('countdown', onTick)
    try {
      const running = playCountdown(3, undefined, draw)
      await vi.advanceTimersByTimeAsync(4100)
      await running
      expect(draw.mock.calls).toEqual([['prepare'], [3], [2], [null]])
      expect(onTick.mock.calls).toEqual([[2], [1], [0], [-1]])
    } finally {
      bus.off('countdown', onTick)
      vi.useRealTimers()
    }
  })

  it('蓄势中取消时当拍退出并清理光圈', async () => {
    vi.useFakeTimers()
    try {
      const draw = vi.fn(() => true)
      const abort = new AbortController()
      const running = playCountdown(3, abort.signal, draw)
      abort.abort()
      await running
      expect(draw.mock.calls).toEqual([['prepare'], [null]])
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })
})

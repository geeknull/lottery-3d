import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const synthState = vi.hoisted(() => ({
  handles: [] as Array<{
    preset: string
    phase: string
    setPhase: ReturnType<typeof vi.fn>
    setPreset: ReturnType<typeof vi.fn>
    stop: ReturnType<typeof vi.fn>
  }>,
  shouldFail: false,
}))

const musicStore = vi.hoisted(() => ({
  custom: false,
  data: null as string | null,
}))

vi.mock('./lottery-music-store', () => ({
  hasCustomMusic: () => musicStore.custom,
  getMusic: vi.fn(async () => musicStore.data),
}))

vi.mock('./lottery-music-synth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./lottery-music-synth')>()
  return {
    ...actual,
    createDynamicSynth: vi.fn((preset: string, phase: string) => {
      if (synthState.shouldFail) return null
      const handle = {
        preset,
        phase,
        setPhase: vi.fn((next: string) => { handle.phase = next }),
        setPreset: vi.fn((next: string) => { handle.preset = next }),
        stop: vi.fn(),
      }
      synthState.handles.push(handle)
      return handle
    }),
  }
})

import STATUS from './lottery-status'
import {
  DEFAULT_MUSIC_PRESET,
  getMusicPreset,
  isMusicPlaying,
  mapLotteryPhaseToMusic,
  MUSIC_PRESET_KEY,
  MUSIC_PRESETS,
  refreshMusicSource,
  setMusicPreset,
  startMusic,
  stopMusic,
  subscribeMusic,
  toggleMusic,
  type MusicPresetId,
} from './lottery-music'

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  synthState.handles = []
  synthState.shouldFail = false
  musicStore.custom = false
  musicStore.data = null
  STATUS.setPhase('idle')
  stopMusic()
})

afterEach(() => {
  stopMusic()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('内置音乐曲风持久化', () => {
  it('默认返回综艺心跳（game-show）且暴露 3 套有效曲风', () => {
    expect(MUSIC_PRESETS.map(p => p.id)).toEqual(['game-show', 'neon-party', 'neo-chinese'])
    expect(getMusicPreset()).toBe(DEFAULT_MUSIC_PRESET)
  })

  it('切换曲风写入 localStorage 并通知订阅者', () => {
    const spy = vi.fn()
    const unsub = subscribeMusic(spy)

    setMusicPreset('neo-chinese')
    expect(getMusicPreset()).toBe('neo-chinese')
    expect(localStorage.getItem(MUSIC_PRESET_KEY)).toBe('neo-chinese')
    expect(spy).toHaveBeenCalledTimes(1)

    unsub()
  })

  it('非法曲风值回退为默认且写入非法值不生效', () => {
    localStorage.setItem(MUSIC_PRESET_KEY, 'removed-or-invalid')
    expect(getMusicPreset()).toBe(DEFAULT_MUSIC_PRESET)

    setMusicPreset('not-a-preset' as MusicPresetId)
    expect(localStorage.getItem(MUSIC_PRESET_KEY)).toBe('removed-or-invalid')
  })
})

describe('抽奖阶段到音乐阶段映射', () => {
  it('准确映射全部运行阶段', () => {
    expect(mapLotteryPhaseToMusic('init')).toBe('idle')
    expect(mapLotteryPhaseToMusic('idle')).toBe('idle')
    expect(mapLotteryPhaseToMusic('transitioning')).toBe('idle')
    expect(mapLotteryPhaseToMusic('preparing')).toBe('spinning')
    expect(mapLotteryPhaseToMusic('spinning')).toBe('spinning')
    expect(mapLotteryPhaseToMusic('revealing')).toBe('reveal')
    expect(mapLotteryPhaseToMusic('presenting')).toBe('reveal')
  })
})

describe('内置动态合成播放与阶段联动', () => {
  it('启动后订阅 STATUS 自动变奏，revealing -> presenting 不重复触发爆发，5.5 秒后平滑回落', async () => {
    setMusicPreset('neon-party')
    await startMusic()
    expect(isMusicPlaying()).toBe(true)
    expect(synthState.handles).toHaveLength(1)
    const handle = synthState.handles[0]
    expect(handle.preset).toBe('neon-party')
    expect(handle.phase).toBe('idle')

    STATUS.setPhase('preparing')
    expect(handle.setPhase).toHaveBeenCalledWith('spinning')

    STATUS.setPhase('spinning')
    expect(handle.setPhase).toHaveBeenCalledTimes(1)

    STATUS.setPhase('revealing')
    expect(handle.setPhase).toHaveBeenLastCalledWith('reveal')
    expect(handle.setPhase).toHaveBeenCalledTimes(2)

    // 紧接进入 presenting 同属 reveal 阶段，不二次触发开奖爆发
    STATUS.setPhase('presenting')
    expect(handle.setPhase).toHaveBeenCalledTimes(2)

    // 5.5 秒后自动回落暖场，避免长时间高能轰炸
    vi.advanceTimersByTime(5600)
    expect(handle.setPhase).toHaveBeenLastCalledWith('idle')
    expect(handle.setPhase).toHaveBeenCalledTimes(3)
  })

  it('播放中切换内置曲风无缝调用 setPreset，无需重启合成器', async () => {
    await startMusic()
    const handle = synthState.handles[0]

    setMusicPreset('neo-chinese')
    expect(handle.setPreset).toHaveBeenCalledWith('neo-chinese')
    expect(synthState.handles).toHaveLength(1)
  })

  it('停止音乐彻底清理 STATUS 订阅、定时器并释放合成器', async () => {
    await startMusic()
    const handle = synthState.handles[0]

    STATUS.setPhase('revealing')
    stopMusic()
    expect(isMusicPlaying()).toBe(false)
    expect(handle.stop).toHaveBeenCalledTimes(1)

    // 停止后再变阶段或超时都不再调用旧合成器
    handle.setPhase.mockClear()
    STATUS.setPhase('spinning')
    vi.advanceTimersByTime(6000)
    expect(handle.setPhase).not.toHaveBeenCalled()
  })

  it('Web Audio 不可用时静默降级且播放状态为 false', async () => {
    synthState.shouldFail = true
    const playing = await toggleMusic()
    expect(playing).toBe(false)
    expect(isMusicPlaying()).toBe(false)
  })
})

describe('自定义音乐优先级与降级', () => {
  it('存在自定义音乐时优先使用 HTMLAudioElement，不启动合成器', async () => {
    const playSpy = vi.fn(async () => {})
    const pauseSpy = vi.fn()
    vi.stubGlobal('Audio', vi.fn(function FakeAudio() {
      return { loop: false, src: '', play: playSpy, pause: pauseSpy }
    }))

    musicStore.custom = true
    musicStore.data = 'data:audio/mp3;base64,AAA='

    await startMusic()
    expect(isMusicPlaying()).toBe(true)
    expect(playSpy).toHaveBeenCalledTimes(1)
    expect(synthState.handles).toHaveLength(0)

    // 清除自定义音乐并刷新音源时切回内置动态合成
    musicStore.custom = false
    musicStore.data = null
    await refreshMusicSource()
    expect(pauseSpy).toHaveBeenCalled()
    expect(synthState.handles).toHaveLength(1)
    expect(isMusicPlaying()).toBe(true)
  })

  it('自定义音乐播放失败时自动退回内置动态合成音乐', async () => {
    vi.stubGlobal('Audio', vi.fn(function FailingAudio() {
      return {
        loop: false,
        src: '',
        play: vi.fn(async () => { throw new Error('blocked') }),
        pause: vi.fn(),
      }
    }))

    musicStore.custom = true
    musicStore.data = 'data:audio/mp3;base64,BAD='

    await startMusic()
    expect(isMusicPlaying()).toBe(true)
    expect(synthState.handles).toHaveLength(1)
  })
})

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const synthState = vi.hoisted(() => ({
  handles: [] as Array<{
    preset: string
    phase: string
    countdown: ReturnType<typeof vi.fn>
    brake: ReturnType<typeof vi.fn>
    setPhase: ReturnType<typeof vi.fn>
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
        countdown: vi.fn(),
        brake: vi.fn(),
        setPhase: vi.fn((next: string) => { handle.phase = next }),
        stop: vi.fn(),
      }
      synthState.handles.push(handle)
      return handle
    }),
  }
})

import { playCountdown } from './lottery-countdown'
import { playBrake, playReveal, playTick, resetSoundEngine, setSoundEnabled, startSpinTicks, stopSpinTicks } from './lottery-sound'
import STATUS from './lottery-status'
import {
  DEFAULT_MUSIC_PRESET,
  getMusicPreset,
  getActiveMusicPreset,
  syncSceneMusic,
  getMusicPreview,
  startMusicPreview,
  stopMusicPreview,
  isBuiltinMusicPlaying,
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
  stopMusic()
  syncSceneMusic('corona')
  STATUS.setPhase('idle')
})

afterEach(() => {
  resetSoundEngine()
  stopMusic()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('内置音乐曲风持久化', () => {
  it('默认跟随舞台，日冕使用临界心跳，并提供五套独立曲风', () => {
    expect(MUSIC_PRESETS.map(p => p.id)).toEqual(['auto', 'game-show', 'neon-party', 'neo-chinese', 'gala', 'film'])
    expect(getMusicPreset()).toBe(DEFAULT_MUSIC_PRESET)
    expect(DEFAULT_MUSIC_PRESET).toBe('auto')
    expect(getActiveMusicPreset()).toBe('game-show')
    expect(MUSIC_PRESETS[1].name).toBe('临界心跳')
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
    expect(mapLotteryPhaseToMusic('preparing')).toBe('countdown')
    expect(mapLotteryPhaseToMusic('spinning')).toBe('spinning')
    expect(mapLotteryPhaseToMusic('revealing')).toBe('suspense')
    expect(mapLotteryPhaseToMusic('presenting')).toBe('idle')
    expect(mapLotteryPhaseToMusic('presenting', 'transitioning')).toBe('idle')
    expect(mapLotteryPhaseToMusic('presenting', 'revealing')).toBe('reveal')
  })
})

describe('内置动态合成播放与阶段联动', () => {
  it('倒数和滚动分别起拍，揭晓时留悬念，名单定格才庆祝 5.5 秒', async () => {
    setMusicPreset('neon-party')
    await startMusic()
    expect(isMusicPlaying()).toBe(true)
    expect(isBuiltinMusicPlaying()).toBe(true)
    expect(synthState.handles).toHaveLength(1)
    const handle = synthState.handles[0]
    expect(handle.preset).toBe('neon-party')
    expect(handle.phase).toBe('idle')

    STATUS.setPhase('preparing')
    expect(handle.setPhase).toHaveBeenCalledWith('countdown')
    expect(handle.countdown).not.toHaveBeenCalled()

    STATUS.setPhase('spinning')
    expect(handle.setPhase).toHaveBeenCalledTimes(2)

    STATUS.setPhase('revealing')
    vi.advanceTimersByTime(6000)
    expect(handle.setPhase.mock.calls).toEqual([['countdown'], ['spinning'], ['suspense']])

    STATUS.setPhase('presenting')
    vi.advanceTimersByTime(5499)
    expect(handle.phase).toBe('reveal')
    vi.advanceTimersByTime(1)
    expect(handle.setPhase.mock.calls).toEqual([['countdown'], ['spinning'], ['suspense'], ['reveal'], ['idle']])
  })

  it('关闭独立音效后内置配乐仍与真实字幕同步，切入滚动前不偷跑', async () => {
    setSoundEnabled(false)
    await startMusic()
    STATUS.setPhase('preparing')
    const handle = synthState.handles[0]
    await vi.advanceTimersByTimeAsync(900)
    expect(handle.countdown).not.toHaveBeenCalled()
    const running = playCountdown()
    await vi.advanceTimersByTimeAsync(4100)
    await running
    expect(handle.countdown.mock.calls).toEqual([['prepare', 1.2], [3, 0.8], [2, 0.8], [1, 0.8], [0, 0.5]])
    expect(handle.phase).toBe('countdown')
    STATUS.setPhase('spinning')
    expect(handle.phase).toBe('spinning')
  })

  it('仅临界心跳由日冕接管字幕，其他曲风自带 0.8 秒蓄势', async () => {
    const draw = vi.fn(() => true)
    await startMusic()
    STATUS.setPhase('preparing')
    const full = playCountdown(3, undefined, draw)
    const handle = synthState.handles[0]
    expect(handle.countdown.mock.calls).toEqual([['prepare', 1.2]])
    await vi.advanceTimersByTimeAsync(4100)
    await full
    expect(handle.countdown.mock.calls.slice(1)).toEqual([[3, 0.8], [2, 0.8], [1, 0.8], [0, 0.5]])

    setMusicPreset('neon-party')
    draw.mockClear()
    const regular = playCountdown(3, undefined, draw)
    await vi.advanceTimersByTimeAsync(3700)
    await regular
    expect(draw).not.toHaveBeenCalled()
    expect(synthState.handles[1].countdown.mock.calls).toEqual([['prepare', .8], ...handle.countdown.mock.calls.slice(1)])
  })

  it('停抽校验失败或演出被卸载时不会庆祝', async () => {
    await startMusic()
    const handle = synthState.handles[0]
    STATUS.setPhase('spinning')
    STATUS.setPhase('revealing')
    STATUS.setPhase('idle')
    STATUS.setPhase('revealing')
    STATUS.setPhase('init')
    expect(handle.setPhase.mock.calls).toEqual([['spinning'], ['suspense'], ['idle'], ['suspense'], ['idle']])
  })

  it('定格时打开音乐、换场和切组都不庆祝，主动重放仍可庆祝', async () => {
    STATUS.setPhase('presenting')
    await startMusic()
    const handle = synthState.handles[0]
    expect(handle.phase).toBe('idle')
    STATUS.setPhase('transitioning')
    STATUS.setPhase('presenting')
    expect(handle.setPhase).not.toHaveBeenCalled()
    STATUS.setPhase('revealing')
    STATUS.setPhase('presenting')
    STATUS.setPhase('transitioning')
    STATUS.setPhase('presenting')
    vi.advanceTimersByTime(6000)
    expect(handle.setPhase.mock.calls).toEqual([['suspense'], ['reveal'], ['idle']])
  })

  it('演出时开启音乐并跳过，立即重放时从本次定格重新计时', async () => {
    STATUS.setPhase('revealing')
    await startMusic()
    const handle = synthState.handles[0]
    expect(handle.phase).toBe('suspense')
    STATUS.setPhase('presenting')
    vi.advanceTimersByTime(1000)
    STATUS.setPhase('revealing')
    STATUS.setPhase('presenting')
    vi.advanceTimersByTime(4500)
    expect(handle.phase).toBe('reveal')
    vi.advanceTimersByTime(1000)
    expect(handle.setPhase.mock.calls).toEqual([['reveal'], ['suspense'], ['reveal'], ['idle']])
  })

  it('下一轮开抽会取消上一轮的回落计时', async () => {
    await startMusic()
    const handle = synthState.handles[0]
    STATUS.setPhase('revealing')
    STATUS.setPhase('presenting')
    STATUS.setPhase('preparing')
    STATUS.setPhase('spinning')
    vi.advanceTimersByTime(6000)
    expect(handle.phase).toBe('spinning')
  })

  it('播放中切换曲风时释放旧音源，已经定格的名单不会再次庆祝', async () => {
    await startMusic()
    const handle = synthState.handles[0]

    STATUS.setPhase('revealing')
    STATUS.setPhase('presenting')
    setMusicPreset('neo-chinese')
    expect(handle.stop).toHaveBeenCalledOnce()
    expect(synthState.handles[1]).toMatchObject({ preset: 'neo-chinese', phase: 'idle' })
    STATUS.setPhase('spinning')
    expect(handle.phase).toBe('reveal')
    expect(synthState.handles[1].phase).toBe('spinning')
    setMusicPreset('game-show')
    expect(synthState.handles[2]).toMatchObject({ preset: 'game-show', phase: 'spinning' })
  })

  it('停止音乐彻底清理 STATUS 订阅、定时器并释放合成器', async () => {
    await startMusic()
    const handle = synthState.handles[0]

    STATUS.setPhase('revealing')
    STATUS.setPhase('presenting')
    stopMusic()
    expect(isMusicPlaying()).toBe(false)
    expect(isBuiltinMusicPlaying()).toBe(false)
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
    expect(isBuiltinMusicPlaying()).toBe(false)
    expect(synthState.handles).toHaveLength(0)

    // 清除自定义音乐并刷新音源时切回内置动态合成
    musicStore.custom = false
    musicStore.data = null
    await refreshMusicSource()
    expect(pauseSpy).toHaveBeenCalled()
    expect(isBuiltinMusicPlaying()).toBe(true)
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
    expect(isBuiltinMusicPlaying()).toBe(true)
    expect(isMusicPlaying()).toBe(true)
    expect(synthState.handles).toHaveLength(1)
  })
})

describe('跟随舞台与试听', () => {
  it.each([false, true])('音效开启，倒数、滚动和慢揭晓中切换背景音乐不断拍（初始播放 %s）', async (playing) => {
    setMusicPreset('gala')
    STATUS.setPhase('preparing')
    if (playing) await startMusic()
    playTick('prepare')
    const player = synthState.handles[0]
    if (playing) stopMusic()
    else await startMusic()
    playTick(3)
    if (playing) await startMusic()
    else stopMusic()
    expect(player.countdown).toHaveBeenCalledTimes(2)
    startSpinTicks()
    STATUS.setPhase('spinning')
    if (playing) stopMusic()
    else await startMusic()
    STATUS.setPhase('revealing')
    stopSpinTicks()
    playBrake('ceremonial')
    await vi.advanceTimersByTimeAsync(500)
    if (playing) await startMusic()
    else stopMusic()
    await vi.advanceTimersByTimeAsync(2100)
    expect(synthState.handles).toHaveLength(1)
    expect(player.brake).toHaveBeenCalledExactlyOnceWith(3)
    expect(player.stop).not.toHaveBeenCalled()
    STATUS.setPhase('presenting')
    playReveal()
    expect(player.setPhase.mock.calls.filter(([phase]) => phase === 'reveal')).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(5500)
    if (playing) expect(player.phase).toBe('idle')
    else expect(player.stop).toHaveBeenCalledOnce()
  })

  it('按实际挂载的场景选曲，同曲不重启，固定后跨场保留', async () => {
    await startMusic()
    syncSceneMusic('landscape')
    syncSceneMusic('lantern')
    expect(synthState.handles.map(h => h.preset)).toEqual(['game-show', 'neo-chinese'])
    expect(synthState.handles[0].stop).toHaveBeenCalledOnce()
    expect(localStorage.getItem(MUSIC_PRESET_KEY)).toBeNull()
    setMusicPreset('film')
    syncSceneMusic('mobius')
    expect(getActiveMusicPreset()).toBe('film')
    setMusicPreset('auto')
    expect(getActiveMusicPreset()).toBe('gala')
    expect(synthState.handles.map(h => h.preset)).toEqual(['game-show', 'neo-chinese', 'film', 'gala'])
  })

  it('试听完整一轮只安排音频，保留原有播放状态和抽奖阶段', async () => {
    setMusicPreset('film')
    expect(startMusicPreview()).toBe(true)
    expect(getMusicPreview()).toBe('暖场')
    expect(startMusicPreview()).toBe(false)
    const handle = synthState.handles[0]
    await vi.advanceTimersByTimeAsync(5800)
    expect(getMusicPreview()).toBe('倒数 3')
    await vi.advanceTimersByTimeAsync(15000)
    expect(handle.countdown.mock.calls).toEqual([['prepare', .8], [3, .8], [2, .8], [1, .8], [0, .5]])
    expect(handle.setPhase.mock.calls).toEqual([['countdown'], ['spinning'], ['suspense'], ['reveal']])
    expect(handle.brake).toHaveBeenCalledExactlyOnceWith(1.6)
    expect(handle.stop).toHaveBeenCalledOnce()
    expect(getMusicPreview()).toBe('')
    expect(isMusicPlaying()).toBe(false)
    expect(STATUS.getPhase()).toBe('idle')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('停止试听恢复暖场，开抽立即中止试听，旧计时器不能再庆祝', async () => {
    await startMusic()
    startMusicPreview()
    const old = synthState.handles.at(-1)!
    stopMusicPreview()
    expect(isMusicPlaying()).toBe(true)
    expect(old.stop).toHaveBeenCalledOnce()
    startMusicPreview()
    const interrupted = synthState.handles.at(-1)!
    await vi.advanceTimersByTimeAsync(8300)
    STATUS.setPhase('preparing')
    await vi.advanceTimersByTimeAsync(20000)
    expect(interrupted.stop).toHaveBeenCalledOnce()
    expect(interrupted.setPhase).not.toHaveBeenCalledWith('reveal')
    expect(getMusicPreview()).toBe('')
    expect(synthState.handles.at(-1)!.phase).toBe('countdown')
    expect(startMusicPreview()).toBe(false)
  })
})

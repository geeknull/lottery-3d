import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  isSoundEnabled, setSoundEnabled, toggleSound, subscribeSound,
  playTick, playReveal, startSpinTicks, stopSpinTicks, resetSoundEngine,
} from './lottery-sound'
import { setMusicPreset, type MusicPresetId } from './lottery-music'
import STATUS from './lottery-status'

function createFakeAudioContext() {
  const param = () => ({
    value: 0,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  })
  const node = () => ({ connect: vi.fn(), disconnect: vi.fn() })
  const oscCalls = { started: 0, stopped: 0 }
  const bufCalls = { started: 0, stopped: 0 }

  class FakeAudioContext {
    state = 'running'
    sampleRate = 44100
    get currentTime() { return 1 + performance.now() / 1000 }
    destination = node()
    resume = vi.fn(async () => {})
    close = vi.fn(async () => { this.state = 'closed' })
    createGain = vi.fn(() => ({ ...node(), gain: param() }))
    createDynamicsCompressor = vi.fn(() => ({
      ...node(),
      threshold: param(),
      knee: param(),
      ratio: param(),
      attack: param(),
      release: param(),
    }))
    createBiquadFilter = vi.fn(() => ({ ...node(), type: 'lowpass', frequency: param(), Q: param(), gain: param() }))
    createStereoPanner = vi.fn(() => ({ ...node(), pan: param() }))
    createConvolver = vi.fn(() => ({ ...node(), buffer: null }))
    createOscillator = vi.fn(() => ({
      ...node(),
      type: 'sine',
      frequency: param(),
      detune: param(),
      start: vi.fn(() => { oscCalls.started++ }),
      stop: vi.fn(() => { oscCalls.stopped++ }),
    }))
    createBuffer = vi.fn((ch: number, len: number) => ({
      getChannelData: () => new Float32Array(len),
      numberOfChannels: ch,
      length: len,
      duration: len / this.sampleRate,
    }))
    createBufferSource = vi.fn(() => ({
      ...node(),
      buffer: null,
      playbackRate: param(),
      start: vi.fn(() => { bufCalls.started++ }),
      stop: vi.fn(() => { bufCalls.stopped++ }),
    }))
  }

  return { FakeAudioContext, oscCalls, bufCalls }
}

beforeEach(() => {
  localStorage.clear()
  resetSoundEngine()
})

afterEach(() => {
  resetSoundEngine()
  STATUS.setPhase('init')
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('音效开关', () => {
  it('默认开启', () => {
    expect(isSoundEnabled()).toBe(true)
  })

  it('关闭后持久化为关', () => {
    setSoundEnabled(false)
    expect(isSoundEnabled()).toBe(false)
    expect(localStorage.getItem('___lottery_sound___')).toBe('off')
  })

  it('重新开启与 toggleSound 会通知订阅者', () => {
    const spy = vi.fn()
    const unsub = subscribeSound(spy)
    setSoundEnabled(false)
    expect(toggleSound()).toBe(true)
    expect(isSoundEnabled()).toBe(true)
    expect(toggleSound()).toBe(false)
    expect(isSoundEnabled()).toBe(false)
    expect(spy).toHaveBeenCalledTimes(3)
    unsub()
  })
})

describe('音频函数在无 Web Audio 环境下静默不抛', () => {
  // jsdom 没有 AudioContext，音效非关键功能，失败应静默
  it('playTick 不抛', () => {
    expect(() => playTick()).not.toThrow()
  })
  it('playReveal 不抛', () => {
    expect(() => playReveal()).not.toThrow()
  })
  it('startSpinTicks / stopSpinTicks 不抛', () => {
    expect(() => { startSpinTicks(); stopSpinTicks() }).not.toThrow()
  })
  it('关闭音效后调用也不抛', () => {
    setSoundEnabled(false)
    expect(() => { playTick(); playReveal(); startSpinTicks(); stopSpinTicks() }).not.toThrow()
  })
})

describe('按曲风自动搭配的抽奖音效', () => {
  const presets: MusicPresetId[] = ['game-show', 'neon-party', 'neo-chinese', 'gala', 'film']

  it('滚动中静音立即停止，重新打开时续响，停止抽奖后不再续响', () => {
    vi.useFakeTimers()
    const { FakeAudioContext, oscCalls } = createFakeAudioContext()
    vi.stubGlobal('AudioContext', FakeAudioContext)
    STATUS.setPhase('spinning')
    startSpinTicks()
    const started = oscCalls.started
    expect(started).toBeGreaterThan(0)
    setSoundEnabled(false)
    vi.advanceTimersByTime(600)
    expect(oscCalls.started).toBe(started)
    setSoundEnabled(true)
    expect(oscCalls.started).toBeGreaterThan(started)
    STATUS.setPhase('revealing')
    stopSpinTicks()
    const stopped = oscCalls.started
    setSoundEnabled(false)
    setSoundEnabled(true)
    vi.advanceTimersByTime(600)
    expect(oscCalls.started).toBe(stopped)
  })

  it.each(presets)('曲风 %s 的滴答、滚动与开奖音效均可正常发声', (preset) => {
    vi.useFakeTimers()
    const { FakeAudioContext, oscCalls, bufCalls } = createFakeAudioContext()
    vi.stubGlobal('AudioContext', FakeAudioContext)

    setMusicPreset(preset)
    playTick()
    expect(oscCalls.started).toBeGreaterThan(0)

    const beforeRevealOsc = oscCalls.started
    playReveal()
    expect(oscCalls.started).toBeGreaterThan(beforeRevealOsc)

    // 持续滚动多次触发，且关闭后彻底停止定时器
    startSpinTicks()
    const afterStart = oscCalls.started
    vi.advanceTimersByTime(500)
    expect(oscCalls.started).toBeGreaterThan(afterStart)

    stopSpinTicks()
    const afterStopOsc = oscCalls.started
    const afterStopBuf = bufCalls.started
    vi.advanceTimersByTime(1000)
    expect(oscCalls.started).toBe(afterStopOsc)
    expect(bufCalls.started).toBe(afterStopBuf)
  })

  it('AudioContext 构造抛错时静默降级不阻断抽奖', () => {
    vi.stubGlobal('AudioContext', vi.fn(function FailingAudioContext() { throw new Error('AudioContext denied') }))
    expect(() => {
      playTick()
      playReveal()
      startSpinTicks()
      stopSpinTicks()
    }).not.toThrow()
  })
})

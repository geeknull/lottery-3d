// 抽奖音效：全部用 Web Audio API 实时合成，零外部音频文件。
// 音色随当前内置音乐曲风自动匹配（综艺心跳 / 霓虹派对 / 国风新潮），失败一律静默（音效非关键功能）。
// 母线带柔和低通 + 动态压限器防止破音与响度突跳，背景音乐播放时自动适度闪避，与背景音乐独立开关。

import {
  createAudioContext,
  createNoiseBank,
  createStereoReverbIR,
  midiToFreq,
  playBrass,
  playDrum,
  playFMPluck,
  playGuzheng,
  type AudioBusSends,
  type NoiseBank,
} from './lottery-audio-core'
import { getMusicPreset, isMusicPlaying, type MusicPresetId } from './lottery-music'

export const SOUND_KEY = '___lottery_sound___'
const listeners = new Set<() => void>()

function notifySoundChange(): void {
  listeners.forEach(fn => fn())
}

// 订阅音效开关状态（供顶栏快捷按钮与配置面板通过 useSyncExternalStore 实时同步）
export function subscribeSound(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function isSoundEnabled(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) !== 'off' // 默认开启
  } catch {
    return true
  }
}

export function setSoundEnabled(on: boolean): void {
  try {
    localStorage.setItem(SOUND_KEY, on ? 'on' : 'off')
  } catch { /* 静默 */ }
  if (!on) {
    stopSpinTicks()
  }
  notifySoundChange()
}

export function toggleSound(): boolean {
  const next = !isSoundEnabled()
  setSoundEnabled(next)
  return next
}

interface SfxRig {
  ctx: AudioContext
  bus: GainNode
  sends: AudioBusSends
  noise: NoiseBank
}

let rig: SfxRig | null = null

// 懒创建音效合成管线（须在用户手势后；抽奖由点击/按键触发，满足）
// 总线链：各声部 → 柔化低通（5.2kHz 去高频毛刺）→ 压限器（平抑峰值防惊吓/削波）→ 保守总增益（0.32）→ 输出
function getRig(): SfxRig | null {
  try {
    if (!rig || rig.ctx.state === 'closed') {
      const ctx = createAudioContext()
      if (!ctx) return null

      const master = ctx.createGain()
      master.gain.value = 0.32
      master.connect(ctx.destination)

      let outputTarget: AudioNode = master
      if (typeof ctx.createDynamicsCompressor === 'function') {
        const limiter = ctx.createDynamicsCompressor()
        limiter.threshold.value = -18
        limiter.knee.value = 12
        limiter.ratio.value = 8
        limiter.attack.value = 0.003
        limiter.release.value = 0.14
        limiter.connect(master)
        outputTarget = limiter
      }
      if (typeof ctx.createBiquadFilter === 'function') {
        const soften = ctx.createBiquadFilter()
        soften.type = 'lowpass'
        soften.frequency.value = 5200
        soften.Q.value = 0.7
        soften.connect(outputTarget)
        outputTarget = soften
      }

      const bus = ctx.createGain()
      bus.gain.value = 1.0
      bus.connect(outputTarget)

      let reverbSend: GainNode | null = null
      if (typeof ctx.createConvolver === 'function') {
        const rv = ctx.createConvolver()
        rv.buffer = createStereoReverbIR(ctx, 1.5, 3.2)
        const lp = ctx.createBiquadFilter()
        lp.type = 'lowpass'
        lp.frequency.value = 3800
        const rvRet = ctx.createGain()
        rvRet.gain.value = 0.16
        reverbSend = ctx.createGain()
        reverbSend.connect(rv)
        rv.connect(lp)
        lp.connect(rvRet)
        rvRet.connect(outputTarget)
      }

      rig = {
        ctx,
        bus,
        sends: { reverb: reverbSend },
        noise: createNoiseBank(ctx, 1.2),
      }
    }
    if (rig.ctx.state === 'suspended') {
      void rig.ctx.resume().catch(() => { /* 静默 */ })
    }
    return rig
  } catch {
    return null
  }
}

// 仅用于单元测试或场景销毁时释放缓存上下文
export function resetSoundEngine(): void {
  stopSpinTicks()
  if (rig) {
    try { void rig.ctx.close() } catch { /* 忽略 */ }
    rig = null
  }
}

let tickStep = 0
let tickTimer: number | null = null

function triggerTickVoice(r: SfxRig, preset: MusicPresetId, step: number): void {
  const { ctx, bus, sends, noise } = r
  const t = ctx.currentTime + 0.005
  // 背景音乐播放时主动降低滴答占比，避免与背景鼓组叠加过吵
  const scale = isMusicPlaying() ? 0.55 : 1.0

  if (preset === 'game-show') {
    // 温和木鱼轻点 + 每 4 拍轻柔心跳低鼓（避免尖锐高频连击）
    const pitch = step % 4 === 0 ? 1.08 : (step % 2 === 0 ? 0.98 : 0.90)
    playDrum(ctx, bus, sends, noise, t, 'woodblock', 0.18 * scale, { pitch })
    if (step % 4 === 0) {
      playDrum(ctx, bus, sends, noise, t, 'heartbeat', 0.20 * scale, { pitch: 0.92 + (step % 16) * 0.01 })
    }
    return
  }

  if (preset === 'neon-party') {
    // 霓虹派对：中音区温暖圆润气泡拨弦（降八度消除高频刺耳感）
    const notes = [60, 62, 63, 67, 68, 70, 72, 74]
    const midi = notes[step % notes.length]
    const f = midiToFreq(midi)
    const osc = ctx.createOscillator()
    const env = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(f * 0.94, t)
    osc.frequency.exponentialRampToValueAtTime(f, t + 0.03)
    env.gain.setValueAtTime(0.0001, t)
    env.gain.linearRampToValueAtTime(0.14 * scale, t + 0.006)
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.095)
    osc.connect(env)
    env.connect(bus)
    osc.start(t)
    osc.stop(t + 0.11)

    playFMPluck(ctx, bus, sends, t, midi, 0.11, {
      gain: 0.07 * scale,
      modRatio: 2.0,
      modIndex: 1.1,
      pan: Math.sin(step * 0.8) * 0.32,
      delayAmt: 0,
      reverbAmt: 0.20,
    })
    return
  }

  // 国风新潮：克制木鱼与轻堂鼓点缀
  const pitch = step % 4 === 0 ? 1.10 : (step % 2 === 0 ? 0.98 : 0.90)
  playDrum(ctx, bus, sends, noise, t, 'woodblock', 0.17 * scale, { pitch })
  if (step % 4 === 0) {
    playDrum(ctx, bus, sends, noise, t, 'taiko', 0.18 * scale, { pitch: 0.86 })
  } else if (step % 4 === 2) {
    playDrum(ctx, bus, sends, noise, t, 'rim', 0.11 * scale, { pitch: 1.0 })
  }
}

function triggerRevealVoice(r: SfxRig, preset: MusicPresetId): void {
  const { ctx, bus, sends, noise } = r
  const t = ctx.currentTime + 0.008
  // 背景音乐自身也会同步过渡至开奖段落，此时音效收轻为清亮提示，不再双重轰炸
  const scale = isMusicPlaying() ? 0.62 : 1.0

  if (preset === 'game-show') {
    // 温润号角开奖提示：控制峰值在舒适响度，温暖不刺耳
    playDrum(ctx, bus, sends, noise, t, 'taiko', 0.26 * scale, { pitch: 0.86 })
    playBrass(ctx, bus, sends, t, [57, 61, 64, 69], 0.22, { gain: 0.15 * scale, brightness: 2300, attack: 0.025, reverbAmt: 0.30 })
    playDrum(ctx, bus, sends, noise, t + 0.17, 'taiko', 0.28 * scale, { pitch: 1.0 })
    playDrum(ctx, bus, sends, noise, t + 0.17, 'crash', 0.15 * scale)
    playBrass(ctx, bus, sends, t + 0.17, [50, 62, 66, 69, 74], 1.25, { gain: 0.18 * scale, brightness: 2600, attack: 0.035, reverbAmt: 0.34 })
    ;[0.34, 0.46, 0.58, 0.72].forEach((off, idx) => {
      playFMPluck(ctx, bus, sends, t + off, [74, 78, 81, 86][idx], 0.48, {
        gain: 0.08 * scale,
        modRatio: 2.0,
        modIndex: 1.1,
        pan: idx % 2 === 0 ? -0.42 : 0.42,
        delayAmt: 0,
        reverbAmt: 0.32,
      })
    })
    return
  }

  if (preset === 'neon-party') {
    // 霓虹派对开奖：柔和温暖上升琶音 + 轻拍手 + 柔和电钢和弦
    const cascade = [63, 67, 70, 74, 75, 79, 82]
    cascade.forEach((n, i) => {
      playFMPluck(ctx, bus, sends, t + i * 0.048, n, 0.62, {
        gain: 0.12 * scale,
        modRatio: 2.0,
        modIndex: 1.15,
        pan: -0.45 + (i / (cascade.length - 1)) * 0.9,
        delayAmt: 0,
        reverbAmt: 0.30,
      })
    })
    playDrum(ctx, bus, sends, noise, t + 0.30, 'clap', 0.18 * scale)
    ;[63, 67, 70, 74, 79].forEach((n, idx) => {
      playFMPluck(ctx, bus, sends, t + 0.30 + idx * 0.016, n, 1.0, {
        gain: 0.10 * scale,
        modRatio: 2.0,
        modIndex: 0.95,
        pan: -0.24 + idx * 0.12,
        delayAmt: 0,
        reverbAmt: 0.36,
      })
    })
    return
  }

  // 国风新潮开奖：沉稳双鼓 + 温润五声古筝轻刮 + 柔雅编钟余韵
  playDrum(ctx, bus, sends, noise, t, 'taiko', 0.27 * scale, { pitch: 0.86 })
  playDrum(ctx, bus, sends, noise, t + 0.16, 'taiko', 0.29 * scale, { pitch: 1.0 })
  playDrum(ctx, bus, sends, noise, t + 0.16, 'crash', 0.14 * scale)
  const gliss = [62, 64, 66, 69, 71, 74, 76, 78, 81]
  gliss.forEach((n, i) => {
    playGuzheng(ctx, bus, sends, noise, t + i * 0.038, n, 0.82, {
      gain: 0.11 * scale,
      pan: -0.45 + (i / (gliss.length - 1)) * 0.9,
      delayAmt: 0,
      reverbAmt: 0.32,
      bright: 0.92,
    })
  })
  ;[62, 69, 74, 78, 81].forEach((n, idx) => {
    playFMPluck(ctx, bus, sends, t + 0.34 + idx * 0.022, n, 1.15, {
      gain: 0.095 * scale,
      modRatio: 2.0,
      modIndex: 1.1,
      pan: -0.30 + idx * 0.15,
      delayAmt: 0,
      reverbAmt: 0.38,
    })
  })
}

// 单次滴答（亦供开抽前 3-2-1 倒计时调用）
export function playTick(): void {
  if (!isSoundEnabled()) return
  const r = getRig()
  if (!r) return
  try {
    triggerTickVoice(r, getMusicPreset(), tickStep++)
  } catch { /* 静默 */ }
}

// 开奖揭晓音效（随当前音乐曲风自动搭配）
export function playReveal(): void {
  if (!isSoundEnabled()) return
  const r = getRig()
  if (!r) return
  try {
    triggerRevealVoice(r, getMusicPreset())
  } catch { /* 静默 */ }
}

// 旋转期间舒缓加速的脉冲滚动音效
export function startSpinTicks(): void {
  if (!isSoundEnabled()) return
  stopSpinTicks()
  tickStep = 0
  const scheduleNext = () => {
    playTick()
    const nextMs = Math.max(116, Math.round(168 - tickStep * 1.8))
    tickTimer = window.setTimeout(scheduleNext, nextMs)
  }
  try {
    scheduleNext()
  } catch { /* 静默 */ }
}

export function stopSpinTicks(): void {
  if (tickTimer !== null) {
    clearTimeout(tickTimer)
    tickTimer = null
  }
}

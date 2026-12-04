// 抽奖音效：全部用 Web Audio API 实时合成，零外部音频文件。
// 音色随当前内置音乐曲风自动匹配（综艺心跳 / 霓虹派对 / 国风新潮），失败一律静默（音效非关键功能）。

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
import { getMusicPreset, type MusicPresetId } from './lottery-music'

const SOUND_KEY = '___lottery_sound___'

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
}

interface SfxRig {
  ctx: AudioContext
  bus: GainNode
  sends: AudioBusSends
  noise: NoiseBank
}

let rig: SfxRig | null = null

// 懒创建音效合成管线（须在用户手势后；抽奖由点击/按键触发，满足）
function getRig(): SfxRig | null {
  try {
    if (!rig || rig.ctx.state === 'closed') {
      const ctx = createAudioContext()
      if (!ctx) return null
      const bus = ctx.createGain()
      bus.gain.value = 0.72
      bus.connect(ctx.destination)

      let reverbSend: GainNode | null = null
      if (typeof ctx.createConvolver === 'function') {
        const rv = ctx.createConvolver()
        rv.buffer = createStereoReverbIR(ctx, 1.8, 3.0)
        const lp = ctx.createBiquadFilter()
        lp.type = 'lowpass'
        lp.frequency.value = 4800
        const rvRet = ctx.createGain()
        rvRet.gain.value = 0.28
        reverbSend = ctx.createGain()
        reverbSend.connect(rv)
        rv.connect(lp)
        lp.connect(rvRet)
        rvRet.connect(bus)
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

  if (preset === 'game-show') {
    // 盛典铜管与定音鼓：清亮木鱼梆子 + 每 4 拍定音鼓心跳重音
    const pitch = step % 4 === 0 ? 1.22 : (step % 2 === 0 ? 1.05 : 0.94)
    playDrum(ctx, bus, sends, noise, t, 'woodblock', 0.36, { pitch })
    if (step % 4 === 0) {
      playDrum(ctx, bus, sends, noise, t, 'taiko', 0.32, { pitch: 0.86 + (step % 16) * 0.014 })
    }
    return
  }

  if (preset === 'neon-party') {
    // 霓虹派对：弹性晶体/气泡拨弦，沿 Eb 大调五声音阶轻快爬升
    const scale = [75, 77, 79, 82, 84, 87, 89, 91]
    const midi = scale[step % scale.length]
    const f = midiToFreq(midi)
    const osc = ctx.createOscillator()
    const env = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(f * 0.90, t)
    osc.frequency.exponentialRampToValueAtTime(f * 1.03, t + 0.022)
    osc.frequency.exponentialRampToValueAtTime(f, t + 0.055)
    env.gain.setValueAtTime(0.0001, t)
    env.gain.linearRampToValueAtTime(0.24, t + 0.005)
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.11)
    osc.connect(env)
    env.connect(bus)
    osc.start(t)
    osc.stop(t + 0.13)

    playFMPluck(ctx, bus, sends, t, midi, 0.14, {
      gain: 0.14,
      modRatio: 3.0,
      modIndex: 1.9,
      pan: Math.sin(step * 0.9) * 0.4,
      delayAmt: 0,
      reverbAmt: 0.28,
    })
    return
  }

  // 国风新潮：清脆木鱼梆子/鼓边 + 堂鼓心跳 + 轻巧古筝五声点缀
  const pitch = step % 4 === 0 ? 1.26 : (step % 2 === 0 ? 1.06 : 0.95)
  playDrum(ctx, bus, sends, noise, t, 'woodblock', 0.34, { pitch })
  if (step % 4 === 0) {
    playDrum(ctx, bus, sends, noise, t, 'taiko', 0.34, { pitch: 0.88 })
  } else if (step % 4 === 2) {
    playDrum(ctx, bus, sends, noise, t, 'rim', 0.24, { pitch: 1.1 })
  }
}

function triggerRevealVoice(r: SfxRig, preset: MusicPresetId): void {
  const { ctx, bus, sends, noise } = r
  const t = ctx.currentTime + 0.008

  if (preset === 'game-show') {
    // 盛典铜管与礼花号角开奖：定音鼓连击 + D 大调辉煌号角齐鸣 + 礼花星光
    playDrum(ctx, bus, sends, noise, t, 'taiko', 0.54, { pitch: 0.85 })
    playBrass(ctx, bus, sends, t, [57, 61, 64, 69], 0.24, { gain: 0.26, brightness: 3400, attack: 0.02 })
    playDrum(ctx, bus, sends, noise, t + 0.18, 'taiko', 0.60, { pitch: 1.0 })
    playDrum(ctx, bus, sends, noise, t + 0.18, 'crash', 0.40)
    playBrass(ctx, bus, sends, t + 0.18, [50, 62, 66, 69, 74, 78], 1.5, { gain: 0.30, brightness: 4300, attack: 0.03 })
    ;[0.35, 0.48, 0.62, 0.78].forEach((off, idx) => {
      playFMPluck(ctx, bus, sends, t + off, [86, 90, 93, 98][idx], 0.55, {
        gain: 0.12,
        modRatio: 4,
        modIndex: 1.6,
        pan: idx % 2 === 0 ? -0.55 : 0.55,
        delayAmt: 0,
        reverbAmt: 0.40,
      })
    })
    return
  }

  if (preset === 'neon-party') {
    // 霓虹派对开奖：欢快上升彩带级联 + 脆爽拍手 + 璀璨 EbMaj9 钟声和弦
    const cascade = [75, 79, 82, 86, 87, 91, 94, 99]
    cascade.forEach((n, i) => {
      playFMPluck(ctx, bus, sends, t + i * 0.046, n, 0.75, {
        gain: 0.20,
        modRatio: 2.0,
        modIndex: 1.7,
        pan: -0.55 + (i / (cascade.length - 1)) * 1.1,
        delayAmt: 0,
        reverbAmt: 0.36,
      })
    })
    playDrum(ctx, bus, sends, noise, t + 0.32, 'clap', 0.34)
    ;[63, 67, 70, 74, 79].forEach((n, idx) => {
      playFMPluck(ctx, bus, sends, t + 0.32 + idx * 0.015, n, 1.2, {
        gain: 0.16,
        modRatio: 2.0,
        modIndex: 1.2,
        pan: -0.3 + idx * 0.15,
        delayAmt: 0,
        reverbAmt: 0.46,
      })
    })
    return
  }

  // 国风新潮开奖：双响中国大鼓 + 立体声 D 宫古筝辉煌刮奏 + 编钟/钟磬五声和弦！
  playDrum(ctx, bus, sends, noise, t, 'taiko', 0.58, { pitch: 0.86 })
  playDrum(ctx, bus, sends, noise, t + 0.16, 'taiko', 0.62, { pitch: 1.0 })
  playDrum(ctx, bus, sends, noise, t + 0.16, 'crash', 0.36)
  const gliss = [62, 64, 66, 69, 71, 74, 76, 78, 81, 86]
  gliss.forEach((n, i) => {
    playGuzheng(ctx, bus, sends, noise, t + i * 0.036, n, 0.95, {
      gain: 0.18,
      pan: -0.55 + (i / (gliss.length - 1)) * 1.1,
      delayAmt: 0,
      reverbAmt: 0.42,
      bright: 1.18,
    })
  })
  // 钟磬五声和弦余韵
  ;[62, 69, 74, 78, 81].forEach((n, idx) => {
    playFMPluck(ctx, bus, sends, t + 0.34 + idx * 0.022, n, 1.4, {
      gain: 0.16,
      modRatio: 3.0,
      modIndex: 1.6,
      pan: -0.36 + idx * 0.18,
      delayAmt: 0,
      reverbAmt: 0.50,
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

// 旋转期间自然加速的脉冲滚动音效
export function startSpinTicks(): void {
  if (!isSoundEnabled()) return
  stopSpinTicks()
  tickStep = 0
  const scheduleNext = () => {
    playTick()
    const nextMs = Math.max(86, Math.round(134 - tickStep * 2.0))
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

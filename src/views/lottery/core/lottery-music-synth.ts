// 内置动态背景音乐合成引擎（纯 Web Audio API，零外部音频文件）
// 3 套风格鲜明的动态编曲，均支持按抽奖阶段实时变奏：待机暖场（idle）→ 滚动加速（spinning）→ 开奖爆发（reveal）。

import {
  createAudioContext,
  createNoiseBank,
  createStereoReverbIR,
  playBass,
  playBrass,
  playDizi,
  playDrum,
  playEPianoChord,
  playFMPluck,
  playGuzheng,
  playLead,
  playPad,
  playRiser,
  type AudioBusSends,
  type NoiseBank,
} from './lottery-audio-core'

export const MUSIC_PRESETS = [
  { id: 'game-show', name: '综艺心跳', desc: '悬念心跳律动，开奖瞬转大调号角' },
  { id: 'neon-party', name: '霓虹派对', desc: '轻快电钢与弹跳贝斯，现代派对感' },
  { id: 'neo-chinese', name: '国风新潮', desc: '古筝竹笛配堂鼓电音，喜庆大气' },
] as const

export type MusicPresetId = typeof MUSIC_PRESETS[number]['id']
export const DEFAULT_MUSIC_PRESET: MusicPresetId = 'game-show'
export type MusicPhase = 'idle' | 'spinning' | 'reveal'

export function isMusicPresetId(value: string | null | undefined): value is MusicPresetId {
  return MUSIC_PRESETS.some(p => p.id === value)
}

export interface DynamicSynthHandle {
  setPhase(phase: MusicPhase): void
  setPreset(preset: MusicPresetId): void
  stop(): void
}

const PRESET_BPM: Record<MusicPresetId, Record<MusicPhase, number>> = {
  'game-show': { idle: 108, spinning: 128, reveal: 122 },
  'neon-party': { idle: 116, spinning: 126, reveal: 122 },
  'neo-chinese': { idle: 112, spinning: 126, reveal: 118 },
}

const PRESET_LOOP_STEPS: Record<MusicPresetId, number> = {
  'game-show': 128, // 8 小节
  'neon-party': 128, // 8 小节
  'neo-chinese': 256, // 16 小节完整 A/B 双段结构
}

interface SynthRenderEnv {
  ctx: BaseAudioContext
  dest: AudioNode
  sends: AudioBusSends
  noise: NoiseBank
}

// ---- 曲风 1：综艺心跳（D Minor 待机/滚动悬念 → 开奖瞬转 D Major 铜管号角）----
const GAME_SHOW_MAJOR = [
  { bass: 38, ch: [62, 66, 69, 74], mel: [[0, 74, 4], [4, 78, 4], [8, 81, 8]] },
  { bass: 43, ch: [59, 62, 67, 71], mel: [[0, 83, 6], [6, 81, 4], [10, 79, 6]] },
  { bass: 47, ch: [59, 62, 66, 71], mel: [[0, 78, 6], [6, 74, 4], [10, 78, 6]] },
  { bass: 45, ch: [61, 64, 69, 73], mel: [[0, 81, 10], [10, 76, 6]] },
  { bass: 43, ch: [59, 62, 67, 74], mel: [[0, 83, 4], [4, 81, 4], [8, 79, 4], [12, 83, 4]] },
  { bass: 42, ch: [62, 66, 69, 74], mel: [[0, 81, 8], [8, 78, 8]] },
  { bass: 40, ch: [59, 62, 64, 67], mel: [[0, 79, 6], [6, 81, 4], [10, 83, 6]] },
  { bass: 45, ch: [61, 64, 67, 69], mel: [[0, 81, 8], [8, 85, 4], [12, 81, 4]] },
] as const

const GAME_SHOW_MINOR = [
  { bass: 38, pad: [50, 57, 62, 65], pulse: [62, 65, 69, 65] },
  { bass: 38, pad: [50, 57, 62, 64], pulse: [62, 65, 69, 72] },
  { bass: 34, pad: [46, 53, 58, 62], pulse: [58, 62, 65, 62] },
  { bass: 34, pad: [46, 53, 58, 60], pulse: [58, 62, 65, 69] },
  { bass: 43, pad: [50, 55, 58, 62], pulse: [62, 67, 70, 67] },
  { bass: 43, pad: [50, 55, 58, 60], pulse: [62, 65, 67, 70] },
  { bass: 45, pad: [50, 52, 57, 62], pulse: [64, 69, 74, 69] },
  { bass: 45, pad: [49, 55, 57, 64], pulse: [64, 67, 73, 76] },
] as const

function stepGameShow(env: SynthRenderEnv, bar: number, s: number, t: number, sec16: number, phase: MusicPhase, spinBars: number): void {
  const { ctx, dest, sends, noise } = env
  const barIdx = bar % 8

  if (phase === 'reveal') {
    const b = GAME_SHOW_MAJOR[barIdx]
    if (s === 0) {
      playPad(ctx, dest, sends, t, b.ch, sec16 * 15.5, { gain: 0.14, cutoff: 3000 })
      playBrass(ctx, dest, sends, t, b.ch, sec16 * 5.5, { gain: 0.22, brightness: 3900 })
    }
    if (s === 6 || s === 10) {
      playBrass(ctx, dest, sends, t, b.ch, sec16 * 2.5, { gain: 0.18, brightness: 3600, attack: 0.03 })
    }
    if (s % 2 === 0) {
      playBass(ctx, dest, t, b.bass + (s % 4 === 2 ? 12 : 0), sec16 * 1.6, { gain: 0.28, cutoff: 1400 })
    }
    for (const [pos, note, len] of b.mel) {
      if (s === pos) playLead(ctx, dest, sends, t, note, sec16 * len, { gain: 0.16, cutoff: 4200, vibrato: 3 })
    }
    if (s % 4 === 0) playDrum(ctx, dest, sends, noise, t, 'kick', 0.44)
    if (s === 4 || s === 12) {
      playDrum(ctx, dest, sends, noise, t, 'snare', 0.30)
      playDrum(ctx, dest, sends, noise, t, 'clap', 0.34)
    }
    if (s % 2 === 0) playDrum(ctx, dest, sends, noise, t, s === 14 ? 'hatOpen' : 'hatClosed', 0.22)
    if (barIdx % 4 === 0 && s === 0) playDrum(ctx, dest, sends, noise, t, 'crash', 0.34)
    return
  }

  const ch = GAME_SHOW_MINOR[barIdx]
  const tension = phase === 'spinning' ? spinBars : 0

  if (s === 0) {
    playPad(ctx, dest, sends, t, ch.pad, sec16 * 15.8, {
      gain: phase === 'spinning' ? 0.15 : 0.11,
      cutoff: phase === 'spinning' ? 1200 + tension * 260 : 880,
      detune: 12,
    })
  }

  if (phase === 'idle') {
    if (s === 0) playDrum(ctx, dest, sends, noise, t, 'heartbeat', 0.46)
    if (s === 3) playDrum(ctx, dest, sends, noise, t, 'heartbeat', 0.33, { pitch: 1.15 })
    if (s === 8) playDrum(ctx, dest, sends, noise, t, 'heartbeat', 0.42)
    if (s === 11) playDrum(ctx, dest, sends, noise, t, 'heartbeat', 0.29, { pitch: 1.15 })
  } else {
    if (s % 4 === 0) playDrum(ctx, dest, sends, noise, t, 'kick', 0.45)
    if (s % 4 === 2) playDrum(ctx, dest, sends, noise, t, 'heartbeat', 0.29, { pitch: 1.1 })
    if (s % 2 === 1 || barIdx === 7) {
      playDrum(ctx, dest, sends, noise, t, 'snare', 0.14 + Math.min(0.20, tension * 0.025))
    }
  }

  const pulseHit = phase === 'spinning' || s === 0 || s === 3 || s === 6 || s === 8 || s === 10 || s === 14
  if (pulseHit) {
    playBass(ctx, dest, t, ch.bass, sec16 * (phase === 'spinning' ? 0.75 : 1.1), {
      gain: 0.24,
      cutoff: phase === 'spinning' ? 1050 + tension * 220 : 680,
      reso: 4.5,
    })
  }
  if (s % 2 === 0 || phase === 'spinning') {
    const pNote = ch.pulse[s % 4] + (phase === 'spinning' && tension >= 3 ? 12 : 0)
    playFMPluck(ctx, dest, sends, t, pNote, sec16 * 1.1, {
      gain: phase === 'spinning' ? 0.12 : 0.085,
      modRatio: 1.5,
      modIndex: 2.0,
      pan: s % 2 === 0 ? -0.35 : 0.35,
      delayAmt: 0.32,
    })
  }

  if (s % 2 === 0) playDrum(ctx, dest, sends, noise, t, 'hatClosed', s % 4 === 0 ? 0.22 : 0.12)
  if (barIdx === 7 && s === 0) {
    playBrass(ctx, dest, sends, t, [57, 61, 64, 69], sec16 * 14, { gain: 0.14, brightness: 1800, attack: 0.25 })
  }
}

// ---- 曲风 2：霓虹派对（Eb Major Nu-Disco / Future-Pop）----
const NEON_PARTY_PROG = [
  { bass: 41, ep: [53, 56, 60, 63, 67], hook: [[0, 75, 3], [3, 72, 3], [6, 75, 4], [10, 79, 4]] },
  { bass: 46, ep: [58, 62, 65, 68, 72], hook: [[0, 77, 4], [6, 74, 4], [10, 77, 6]] },
  { bass: 39, ep: [55, 58, 62, 63, 67], hook: [[0, 79, 3], [3, 75, 3], [6, 74, 4], [10, 75, 6]] },
  { bass: 48, ep: [55, 58, 60, 63, 67], hook: [[0, 79, 4], [4, 75, 4], [8, 72, 4], [12, 74, 4]] },
  { bass: 44, ep: [56, 60, 63, 67, 72], hook: [[0, 80, 4], [6, 79, 4], [10, 75, 6]] },
  { bass: 43, ep: [55, 58, 62, 65, 69], hook: [[0, 79, 4], [6, 77, 4], [10, 74, 6]] },
  { bass: 41, ep: [53, 56, 60, 63, 67], hook: [[0, 75, 3], [3, 77, 3], [6, 79, 4], [10, 82, 6]] },
  { bass: 46, ep: [58, 60, 63, 65, 68], hook: [[0, 80, 6], [6, 77, 4], [10, 79, 6]] },
] as const

const NEON_BASS_MAP: Record<number, readonly [number, number]> = {
  0: [0, 2.2],
  3: [12, 1.5],
  6: [7, 1.8],
  8: [0, 1.8],
  10: [12, 1.5],
  12: [10, 1.6],
  14: [7, 1.5],
}

function stepNeonParty(env: SynthRenderEnv, bar: number, s: number, t: number, sec16: number, phase: MusicPhase, spinBars: number): void {
  const { ctx, dest, sends, noise } = env
  const barIdx = bar % 8
  const ch = NEON_PARTY_PROG[barIdx]
  const sweep = phase === 'spinning' ? spinBars * 280 : 0

  const epHit = phase === 'spinning'
    ? (s === 0 || s === 3 || s === 6 || s === 8 || s === 11 || s === 14)
    : (s === 0 || s === 6 || s === 10)
  if (epHit) {
    playEPianoChord(ctx, dest, sends, t, ch.ep, sec16 * (phase === 'spinning' ? 2.2 : 4.2), {
      gain: phase === 'reveal' ? 0.21 : 0.17,
      pan: -0.18,
    })
  }

  if (s === 0 && phase !== 'idle') {
    playPad(ctx, dest, sends, t, ch.ep, sec16 * 15, {
      gain: 0.10,
      cutoff: phase === 'spinning' ? 1400 + sweep : 2800,
      wave: 'triangle',
    })
  }

  const bassSpec = NEON_BASS_MAP[s]
  if (bassSpec) {
    const [off, dur] = bassSpec
    playBass(ctx, dest, t, ch.bass + off, sec16 * dur, {
      gain: 0.27,
      cutoff: phase === 'idle' ? 980 : (phase === 'spinning' ? 1350 + sweep * 0.6 : 1650),
      reso: 3.6,
    })
  }

  for (const [pos, note, len] of ch.hook) {
    if (s === pos) {
      if (phase === 'reveal') {
        playLead(ctx, dest, sends, t, note, sec16 * len, { gain: 0.15, wave: 'sawtooth', cutoff: 3600, pan: 0.22, vibrato: 2.0 })
        playFMPluck(ctx, dest, sends, t, note + 12, sec16 * len, { gain: 0.08, modRatio: 3, modIndex: 1.8, pan: -0.3 })
      } else {
        playFMPluck(ctx, dest, sends, t, note, sec16 * len * 1.1, {
          gain: phase === 'spinning' ? 0.13 : 0.11,
          modRatio: 2,
          modIndex: 1.9,
          pan: 0.28,
        })
      }
    }
  }

  if (s % 4 === 0) playDrum(ctx, dest, sends, noise, t, 'kick', phase === 'idle' ? 0.34 : 0.44)
  if (s === 4 || s === 12) {
    playDrum(ctx, dest, sends, noise, t, 'clap', phase === 'idle' ? 0.22 : 0.34)
    if (phase !== 'idle') playDrum(ctx, dest, sends, noise, t, 'snare', 0.22)
  }
  if (s % 4 === 2) {
    playDrum(ctx, dest, sends, noise, t, phase === 'idle' ? 'hatClosed' : 'hatOpen', 0.26)
  } else if (s % 2 === 0 || phase === 'spinning') {
    playDrum(ctx, dest, sends, noise, t, 'hatClosed', 0.13)
  }
  if (phase === 'reveal' && barIdx % 4 === 0 && s === 0) playDrum(ctx, dest, sends, noise, t, 'crash', 0.32)
}

// ---- 曲风 3：国风新潮（D 宫五声 16 小节 A/B 双段现代国风电音）----
// 音符项：[步位 0..15, MIDI音高, 16分音符时值, 可选滑入/倚音起始音]
type OrientalNote = readonly [number, number, number, number?]

interface OrientalBar {
  readonly bass: number
  readonly pad: readonly number[]
  readonly comp: readonly number[] // 古筝低音织体和弦音
  readonly lead: readonly OrientalNote[] // 主奏动机
  readonly echo?: readonly OrientalNote[] // 竹笛/古筝呼应对答
  readonly gliss?: readonly number[] // 小节尾声刮奏过渡
}

// A 段（0–7 小节）：vi - IV - V - I | IV - V - iii - vi（雅致灵动、强记忆点切分动机）
// B 段（8–15 小节）：IV - V - iii - vi | ii - I/3 - IV - V（竹笛昂扬副歌 + 古筝八度齐奏）
const NEO_CHINESE_BARS: readonly OrientalBar[] = [
  // ---- Section A：起 · 承 ----
  {
    // Bar 0: Bm7 (vi) — 标志性五声切分起句
    bass: 47, pad: [47, 54, 59, 62, 66], comp: [59, 62, 66, 69],
    lead: [[0, 78, 3], [3, 81, 3], [6, 83, 2], [8, 81, 2], [10, 78, 2], [12, 76, 2], [14, 78, 2]],
  },
  {
    // Bar 1: Gmaj7 (IV) — 长音呼吸与左手按音滑音
    bass: 43, pad: [43, 50, 59, 62, 66], comp: [55, 59, 62, 66],
    lead: [[0, 74, 6, 76], [6, 76, 2], [8, 78, 3], [11, 81, 5]],
  },
  {
    // Bar 2: A7sus4 (V) — 承接上扬
    bass: 45, pad: [45, 52, 57, 62, 64], comp: [57, 62, 64, 69],
    lead: [[0, 83, 3, 81], [3, 81, 3], [6, 78, 2], [8, 76, 4], [12, 78, 2], [14, 81, 2]],
  },
  {
    // Bar 3: Dadd9 (I) — 主音落地 + 竹笛高八度清亮对答
    bass: 38, pad: [50, 57, 62, 64, 66], comp: [50, 57, 62, 66],
    lead: [[0, 74, 8]],
    echo: [[8, 86, 3, 83], [11, 83, 3], [14, 81, 2]],
  },
  {
    // Bar 4: Gmaj7 (IV) — 经典 IV-V-iii-vi 升华乐句
    bass: 43, pad: [43, 50, 59, 62, 66], comp: [55, 59, 62, 66],
    lead: [[0, 83, 3], [3, 86, 3, 83], [6, 83, 2], [8, 81, 4], [12, 78, 2], [14, 81, 2]],
  },
  {
    // Bar 5: A (V) — 舒展推进
    bass: 45, pad: [45, 52, 57, 61, 64], comp: [57, 61, 64, 69],
    lead: [[0, 83, 6], [6, 81, 2], [8, 78, 3], [11, 76, 5]],
  },
  {
    // Bar 6: F#m7 (iii) — 婉转回旋
    bass: 42, pad: [42, 49, 54, 57, 64], comp: [54, 57, 61, 66],
    lead: [[0, 78, 3], [3, 81, 3], [6, 83, 2], [8, 81, 3], [11, 78, 5]],
  },
  {
    // Bar 7: Bm7 (vi) — 收束 + 古筝五声上行刮奏引出 B 段副歌
    bass: 47, pad: [47, 54, 59, 62, 66], comp: [59, 62, 66, 69],
    lead: [[0, 76, 4], [4, 78, 4], [8, 74, 4]],
    gliss: [69, 71, 74, 76, 78, 81, 83],
  },
  // ---- Section B：转 · 合（盛世副歌高潮）----
  {
    // Bar 8: Gmaj7 (IV) — 竹笛领奏跃上高音 D6
    bass: 43, pad: [43, 55, 59, 62, 66], comp: [55, 59, 62, 69],
    lead: [[0, 86, 3, 83], [3, 83, 3], [6, 81, 2], [8, 83, 3], [11, 86, 5]],
  },
  {
    // Bar 9: A (V) — 欢腾回应
    bass: 45, pad: [45, 52, 57, 61, 64], comp: [57, 61, 64, 69],
    lead: [[0, 83, 3], [3, 86, 3], [6, 83, 2], [8, 81, 6], [14, 78, 2]],
  },
  {
    // Bar 10: F#m7 (iii) — 灵动流转
    bass: 42, pad: [42, 54, 57, 61, 64], comp: [54, 57, 61, 66],
    lead: [[0, 81, 3, 78], [3, 83, 3], [6, 81, 2], [8, 78, 4], [12, 76, 2], [14, 78, 2]],
  },
  {
    // Bar 11: Bm7 (vi) — 沉稳蓄力再扬
    bass: 47, pad: [47, 54, 59, 62, 66], comp: [59, 62, 66, 71],
    lead: [[0, 74, 6], [6, 78, 2], [8, 81, 4], [12, 83, 4]],
  },
  {
    // Bar 12: Em7 (ii) — 二次昂扬推升
    bass: 40, pad: [40, 52, 59, 62, 64], comp: [52, 59, 62, 67],
    lead: [[0, 83, 3], [3, 81, 3], [6, 83, 2], [8, 86, 6, 83], [14, 83, 2]],
  },
  {
    // Bar 13: D/F# (I/3) — 璀璨明朗下行
    bass: 42, pad: [42, 50, 57, 62, 66], comp: [54, 57, 62, 66],
    lead: [[0, 81, 4], [4, 78, 4], [8, 74, 4], [12, 78, 2], [14, 81, 2]],
  },
  {
    // Bar 14: Gmaj7 (IV) — 欢庆高点
    bass: 43, pad: [43, 55, 59, 62, 66], comp: [55, 59, 62, 69],
    lead: [[0, 83, 3], [3, 86, 3], [6, 83, 2], [8, 81, 3], [11, 83, 5]],
  },
  {
    // Bar 15: A7sus4 (V) — 大鼓渐强滚奏 + 华丽刮奏衔接循环
    bass: 45, pad: [45, 52, 57, 62, 64], comp: [57, 62, 64, 69],
    lead: [[0, 81, 8]],
    gliss: [62, 64, 66, 69, 71, 74, 76, 78],
  },
] as const

// 开奖爆发阶段：以主和弦 Dadd9 开篇的 8 小节欢腾庆典副歌
const NEO_CHINESE_REVEAL_BARS: readonly OrientalBar[] = [
  {
    bass: 38, pad: [50, 57, 62, 64, 66], comp: [50, 57, 62, 66],
    lead: [[0, 86, 3, 83], [3, 83, 3], [6, 81, 2], [8, 83, 3], [11, 86, 5]],
  },
  {
    bass: 49, pad: [49, 57, 61, 64, 69], comp: [57, 61, 64, 69],
    lead: [[0, 81, 4], [4, 83, 4], [8, 86, 4], [12, 83, 4]],
  },
  {
    bass: 47, pad: [47, 54, 59, 62, 66], comp: [59, 62, 66, 71],
    lead: [[0, 81, 3], [3, 78, 3], [6, 81, 2], [8, 83, 6, 81], [14, 81, 2]],
  },
  {
    bass: 43, pad: [43, 55, 59, 62, 66], comp: [55, 59, 62, 69],
    lead: [[0, 78, 4], [4, 81, 4], [8, 83, 4], [12, 86, 4]],
  },
  {
    bass: 43, pad: [43, 55, 59, 62, 66], comp: [55, 59, 62, 69],
    lead: [[0, 86, 3], [3, 83, 3], [6, 81, 2], [8, 78, 3], [11, 81, 5]],
  },
  {
    bass: 45, pad: [45, 52, 57, 61, 64], comp: [57, 61, 64, 69],
    lead: [[0, 83, 3], [3, 86, 3], [6, 83, 2], [8, 81, 6], [14, 78, 2]],
  },
  {
    bass: 42, pad: [42, 50, 57, 62, 66], comp: [54, 57, 62, 66],
    lead: [[0, 78, 3], [3, 81, 3], [6, 83, 2], [8, 86, 6, 83], [14, 83, 2]],
  },
  {
    bass: 45, pad: [45, 52, 57, 62, 64], comp: [57, 62, 64, 69],
    lead: [[0, 81, 8]],
    gliss: [62, 64, 66, 69, 71, 74, 76, 78, 81, 83],
  },
] as const

const D_PENTATONIC_SPIN = [62, 64, 66, 69, 71, 74, 76, 78, 81, 83, 86] as const

function stepNeoChinese(env: SynthRenderEnv, bar: number, s: number, t: number, sec16: number, phase: MusicPhase, spinBars: number): void {
  const { ctx, dest, sends, noise } = env

  // 1. 滚动阶段：急鼓加密 + 古筝上行轮指推高张力！
  if (phase === 'spinning') {
    const ch = NEO_CHINESE_BARS[bar % 8]
    const lift = spinBars * 240
    if (s === 0) {
      playPad(ctx, dest, sends, t, ch.pad, sec16 * 15.8, {
        gain: 0.14,
        cutoff: 1650 + lift,
        detune: 10,
      })
    }
    // 紧迫驱动现代低音（16 分切分推进）
    if (s % 2 === 0 || s === 15) {
      const oct = s % 4 === 2 ? 12 : 0
      playBass(ctx, dest, t, ch.bass + oct, sec16 * 1.1, {
        gain: 0.26,
        cutoff: 1150 + lift * 0.65,
        reso: 3.8,
      })
    }
    // 古筝急促上行轮指（随着滚动小节不断向高音区攀升）
    const baseIdx = Math.min(4, Math.floor(spinBars / 2))
    const patternIdx = [0, 1, 2, 1, 2, 3, 4, 3, 2, 3, 4, 5, 4, 5, 6, 7][s]
    const note = D_PENTATONIC_SPIN[Math.min(D_PENTATONIC_SPIN.length - 1, baseIdx + patternIdx)]
    playGuzheng(ctx, dest, sends, noise, t, note, sec16 * 1.8, {
      gain: s % 4 === 0 ? 0.19 : 0.13,
      pan: -0.45 + (s % 8) * 0.13,
      bright: 1.15,
    })

    // 急促堂鼓 + 鼓边 + 木鱼梆子 + 偶数小节尾密鼓滚奏
    if (s % 4 === 0) playDrum(ctx, dest, sends, noise, t, 'taiko', 0.44, { pitch: 0.90 })
    if (s === 6 || s === 14) playDrum(ctx, dest, sends, noise, t, 'taiko', 0.32, { pitch: 1.12 })
    if (s % 2 === 0) playDrum(ctx, dest, sends, noise, t, 'woodblock', 0.25, { pitch: s % 4 === 0 ? 1.0 : 1.32 })
    if (s === 4 || s === 12) {
      playDrum(ctx, dest, sends, noise, t, 'snare', 0.26)
      playDrum(ctx, dest, sends, noise, t, 'rim', 0.30, { pitch: 1.1 })
    }
    if (bar % 2 === 1 && s >= 8) {
      const stepInRoll = s - 8
      playDrum(ctx, dest, sends, noise, t, 'taiko', 0.28 + stepInRoll * 0.03, { pitch: 0.96 + stepInRoll * 0.035 })
    }
    return
  }

  // 2. 待机（A/B 16 小节完整结构）与开奖爆发（8 小节庆典副歌）
  const isReveal = phase === 'reveal'
  const barIdx = isReveal ? bar % 8 : bar % 16
  const isSectionB = isReveal || barIdx >= 8
  const ch = isReveal ? NEO_CHINESE_REVEAL_BARS[barIdx] : NEO_CHINESE_BARS[barIdx]

  // 宽广现代立体声和声铺底
  if (s === 0) {
    playPad(ctx, dest, sends, t, ch.pad, sec16 * 15.8, {
      gain: isReveal ? 0.15 : (isSectionB ? 0.13 : 0.10),
      cutoff: isReveal ? 2900 : (isSectionB ? 1850 : 1350),
      detune: 9,
    })
    if (isReveal && barIdx % 2 === 0) {
      playBrass(ctx, dest, sends, t, ch.pad.slice(1), sec16 * 5.2, { gain: 0.16, brightness: 3200, attack: 0.05 })
    }
  }

  // 扎实温暖现代低音（Sub + 切分律动，有呼吸感）
  if (s === 0 || s === 6 || s === 8 || (isSectionB && s === 14)) {
    const bassDur = s === 0 || s === 8 ? sec16 * 4.5 : sec16 * 1.8
    const bassNote = s === 14 ? ch.bass + 12 : ch.bass
    playBass(ctx, dest, t, bassNote, bassDur, {
      gain: isReveal ? 0.29 : 0.25,
      cutoff: isReveal ? 1400 : (isSectionB ? 1050 : 780),
      sub: 0.65,
    })
  }

  // 古筝织体伴奏（克制的切分琶音，烘托而非抢戏）
  const compSlot = s === 0 ? 0 : s === 4 ? 1 : s === 8 ? 2 : s === 12 ? 3 : -1
  if (compSlot >= 0) {
    const cNote = ch.comp[compSlot % ch.comp.length]
    playGuzheng(ctx, dest, sends, noise, t, cNote, sec16 * 4.2, {
      gain: isSectionB ? 0.11 : 0.10,
      pan: compSlot % 2 === 0 ? -0.42 : 0.42,
      bright: 0.85,
    })
  }

  // 主旋律动机：A 段清亮古筝独奏 + 笛声应答；B 段与开奖段竹笛昂扬领奏 + 古筝花指齐鸣！
  for (const [pos, note, len, slideFrom] of ch.lead) {
    if (s === pos) {
      if (isSectionB) {
        playDizi(ctx, dest, sends, noise, t, note, sec16 * len * 1.02, {
          gain: isReveal ? 0.17 : 0.15,
          pan: 0.14,
          graceFromMidi: slideFrom,
        })
        playGuzheng(ctx, dest, sends, noise, t, note, sec16 * Math.max(2.5, len * 0.9), {
          gain: isReveal ? 0.17 : 0.14,
          pan: -0.24,
          slideFromMidi: slideFrom,
          bright: 1.1,
        })
      } else {
        playGuzheng(ctx, dest, sends, noise, t, note, sec16 * Math.max(3.2, len * 1.15), {
          gain: 0.20,
          pan: -0.15,
          slideFromMidi: slideFrom,
          bright: 1.05,
        })
      }
    }
  }

  // 竹笛对答乐句（A 段第 4 小节空拍处清亮回响）
  if (ch.echo) {
    for (const [pos, note, len, graceFrom] of ch.echo) {
      if (s === pos) {
        playDizi(ctx, dest, sends, noise, t, note, sec16 * len * 1.05, {
          gain: 0.13,
          pan: 0.30,
          graceFromMidi: graceFrom,
        })
      }
    }
  }

  // 段落衔接古筝刮奏（在拍 4 均匀铺开五声华彩）
  if (ch.gliss && s === 12) {
    const span = sec16 * 3.6
    const stepDur = ch.gliss.length > 1 ? span / (ch.gliss.length - 1) : 0
    ch.gliss.forEach((n, idx) => {
      playGuzheng(ctx, dest, sends, noise, t + idx * stepDur, n, sec16 * 3.8, {
        gain: 0.12 + idx * 0.008,
        pan: -0.45 + (idx / Math.max(1, ch.gliss!.length - 1)) * 0.9,
        bright: 1.15,
      })
    })
  }

  // 打击乐层次：A 段雅致堂鼓+木鱼/鼓边切分；B 段与开奖段加入现代电音底鼓/军鼓/拍手与堂鼓滚奏
  const isTurnaroundBar = (!isReveal && (barIdx === 7 || barIdx === 15)) || (isReveal && barIdx === 7)
  if (isTurnaroundBar && s >= 10) {
    const k = s - 10
    playDrum(ctx, dest, sends, noise, t, 'taiko', 0.26 + k * 0.036, { pitch: 0.90 + k * 0.035 })
  } else {
    if (s === 0 || s === 8) playDrum(ctx, dest, sends, noise, t, 'taiko', isSectionB ? 0.42 : 0.34, { pitch: 0.88 })
    if (s === 6 || (isSectionB && s === 10)) playDrum(ctx, dest, sends, noise, t, 'taiko', 0.28, { pitch: 1.14 })
  }

  // 清脆木鱼与鼓边切分律动（国风节奏魂！）
  if (s === 4 || s === 12) playDrum(ctx, dest, sends, noise, t, 'woodblock', 0.26, { pitch: s === 4 ? 1.0 : 1.24 })
  if (s === 3 || s === 14) playDrum(ctx, dest, sends, noise, t, 'rim', isSectionB ? 0.26 : 0.20, { pitch: s === 3 ? 1.0 : 1.18 })

  if (isSectionB) {
    if (s % 4 === 0) playDrum(ctx, dest, sends, noise, t, 'kick', isReveal ? 0.40 : 0.32)
    if (s === 4 || s === 12) {
      playDrum(ctx, dest, sends, noise, t, 'snare', isReveal ? 0.28 : 0.21)
      if (isReveal) playDrum(ctx, dest, sends, noise, t, 'clap', 0.30)
    }
    if (s % 2 === 0) playDrum(ctx, dest, sends, noise, t, s === 14 && isReveal ? 'hatOpen' : 'hatClosed', isReveal ? 0.18 : 0.12)
  }

  if ((isReveal && barIdx % 4 === 0 && s === 0) || (!isReveal && (barIdx === 0 || barIdx === 8) && s === 0)) {
    playDrum(ctx, dest, sends, noise, t, 'crash', isReveal ? 0.36 : 0.24)
  }
}

// 切入开奖瞬间的平稳过渡声效（克制动态范围，避免与开奖音效叠加产生响度突跳）
function triggerRevealDrop(env: SynthRenderEnv, preset: MusicPresetId): void {
  const { ctx, dest, sends, noise } = env
  const t = ctx.currentTime + 0.01
  playDrum(ctx, dest, sends, noise, t, 'crash', 0.20)
  playDrum(ctx, dest, sends, noise, t, 'kick', 0.28)

  if (preset === 'game-show') {
    playBrass(ctx, dest, sends, t, [50, 62, 66, 69, 74], 1.35, { gain: 0.16, brightness: 2700, attack: 0.04 })
    playBrass(ctx, dest, sends, t + 0.22, [62, 66, 69, 74, 78], 1.2, { gain: 0.14, brightness: 2800, attack: 0.04 })
  } else if (preset === 'neon-party') {
    playEPianoChord(ctx, dest, sends, t, [63, 67, 70, 74, 77], 1.1, { gain: 0.16 })
    ;[63, 67, 70, 74, 75].forEach((n, i) => {
      playFMPluck(ctx, dest, sends, t + i * 0.05, n, 0.65, { gain: 0.11, modRatio: 2, modIndex: 1.3, pan: -0.35 + i * 0.175 })
    })
  } else {
    // 国风新潮：温和堂鼓 + D 大调和声 + 柔润古筝刮奏
    playDrum(ctx, dest, sends, noise, t, 'taiko', 0.30, { pitch: 0.85 })
    playBrass(ctx, dest, sends, t, [50, 57, 62, 66, 69], 1.25, { gain: 0.14, brightness: 2400, attack: 0.045 })
    const gliss = [62, 64, 66, 69, 71, 74, 76, 78, 81]
    gliss.forEach((n, i) => {
      playGuzheng(ctx, dest, sends, noise, t + i * 0.036, n, 0.85, {
        gain: 0.11 + i * 0.004,
        pan: -0.45 + (i / (gliss.length - 1)) * 0.9,
        bright: 0.96,
      })
    })
  }
}

export function schedulePresetStep(
  env: SynthRenderEnv,
  preset: MusicPresetId,
  step: number,
  time: number,
  sec16: number,
  phase: MusicPhase,
  spinBars: number,
): void {
  const bar = Math.floor(step / 16)
  const s = step % 16
  if (preset === 'game-show') {
    stepGameShow(env, bar, s, time, sec16, phase, spinBars)
  } else if (preset === 'neon-party') {
    stepNeonParty(env, bar, s, time, sec16, phase, spinBars)
  } else {
    stepNeoChinese(env, bar, s, time, sec16, phase, spinBars)
  }
}

// 创建并启动实时动态背景音乐引擎（背景音整体音量适度控制，不喧宾夺主）
export function createDynamicSynth(initialPreset: MusicPresetId, initialPhase: MusicPhase): DynamicSynthHandle | null {
  const created = createAudioContext()
  if (!created) return null
  const ctx: AudioContext = created
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => { /* 静默降级 */ })
  }

  let masterGain: GainNode
  let trackGain: GainNode
  let delayL: DelayNode | null = null
  let delayR: DelayNode | null = null
  let sends: AudioBusSends
  let noise: NoiseBank

  try {
    // 总线链：低频暖色搁架 → 柔化高频低通 → 紧密压限器（拉平三阶段响度差）→ 适中总增益 → 输出
    masterGain = ctx.createGain()
    masterGain.gain.setValueAtTime(0.0001, ctx.currentTime)
    masterGain.gain.linearRampToValueAtTime(0.32, ctx.currentTime + 0.14)

    let outputTarget: AudioNode = masterGain
    if (typeof ctx.createDynamicsCompressor === 'function') {
      const comp = ctx.createDynamicsCompressor()
      comp.threshold.value = -16
      comp.knee.value = 14
      comp.ratio.value = 6.0
      comp.attack.value = 0.004
      comp.release.value = 0.15
      comp.connect(masterGain)
      outputTarget = comp
    }
    if (typeof ctx.createBiquadFilter === 'function') {
      const hiSoft = ctx.createBiquadFilter()
      hiSoft.type = 'lowpass'
      hiSoft.frequency.value = 6800
      hiSoft.Q.value = 0.7
      hiSoft.connect(outputTarget)
      outputTarget = hiSoft

      const warm = ctx.createBiquadFilter()
      warm.type = 'lowshelf'
      warm.frequency.value = 105
      warm.gain.value = 1.6
      warm.connect(outputTarget)
      outputTarget = warm
    }
    masterGain.connect(ctx.destination)

    // 立体声算法混响与乒乓延迟（缺失高级节点时自动退回直出）
    let reverbSend: GainNode | null = null
    if (typeof ctx.createConvolver === 'function') {
      const reverb = ctx.createConvolver()
      reverb.buffer = createStereoReverbIR(ctx, 2.0, 2.8)
      const rvLp = ctx.createBiquadFilter()
      rvLp.type = 'lowpass'
      rvLp.frequency.value = 4600
      const rvRet = ctx.createGain()
      rvRet.gain.value = 0.32
      reverbSend = ctx.createGain()
      reverbSend.connect(reverb)
      reverb.connect(rvLp)
      rvLp.connect(rvRet)
      rvRet.connect(outputTarget)
    }

    let delaySend: GainNode | null = null
    if (typeof ctx.createDelay === 'function') {
      delayL = ctx.createDelay(1.0)
      delayR = ctx.createDelay(1.0)
      const fbL = ctx.createGain()
      const fbR = ctx.createGain()
      fbL.gain.value = 0.28
      fbR.gain.value = 0.28
      const lpL = ctx.createBiquadFilter()
      const lpR = ctx.createBiquadFilter()
      lpL.type = 'lowpass'
      lpL.frequency.value = 2500
      lpR.type = 'lowpass'
      lpR.frequency.value = 2500
      const dRet = ctx.createGain()
      dRet.gain.value = 0.24
      delaySend = ctx.createGain()

      const panL: AudioNode = typeof ctx.createStereoPanner === 'function'
        ? Object.assign(ctx.createStereoPanner(), {}) : ctx.createGain()
      const panR: AudioNode = typeof ctx.createStereoPanner === 'function'
        ? Object.assign(ctx.createStereoPanner(), {}) : ctx.createGain()
      if ('pan' in panL) (panL as StereoPannerNode).pan.value = -0.66
      if ('pan' in panR) (panR as StereoPannerNode).pan.value = 0.66

      delaySend.connect(delayL)
      delayL.connect(lpL)
      lpL.connect(panL)
      panL.connect(dRet)
      lpL.connect(fbL)
      fbL.connect(delayR)
      delayR.connect(lpR)
      lpR.connect(panR)
      panR.connect(dRet)
      lpR.connect(fbR)
      fbR.connect(delayL)
      dRet.connect(outputTarget)
    }

    sends = { reverb: reverbSend, delay: delaySend }
    noise = createNoiseBank(ctx, 1.6)
    trackGain = ctx.createGain()
    trackGain.gain.value = 1.0
    trackGain.connect(outputTarget)
  } catch {
    try { void ctx.close() } catch { /* 忽略 */ }
    return null
  }

  let preset: MusicPresetId = initialPreset
  let phase: MusicPhase = initialPhase
  let step = 0
  let spinBars = 0
  let stopped = false
  let nextNoteTime = ctx.currentTime + 0.05

  function currentBpm(): number {
    let bpm = PRESET_BPM[preset][phase]
    if (phase === 'spinning') bpm += Math.min(8, spinBars * 1.5)
    return bpm
  }

  function syncDelay(): void {
    if (!delayL || !delayR) return
    const bpm = currentBpm()
    try {
      delayL.delayTime.setTargetAtTime(30 / bpm, ctx.currentTime, 0.05)
      delayR.delayTime.setTargetAtTime(45 / bpm, ctx.currentTime, 0.05)
    } catch { /* 忽略 */ }
  }
  syncDelay()

  const env: SynthRenderEnv = { ctx, dest: trackGain, sends, noise }

  const timer = window.setInterval(() => {
    if (stopped) return
    try {
      const lookahead = 0.11
      // 标签页休眠后 currentTime 可能大幅跳跃，自动对齐防爆音补发
      if (nextNoteTime < ctx.currentTime - 0.25) {
        nextNoteTime = ctx.currentTime + 0.04
      }
      while (nextNoteTime < ctx.currentTime + lookahead) {
        const sec16 = 60 / currentBpm() / 4
        schedulePresetStep(env, preset, step, nextNoteTime, sec16, phase, spinBars)
        nextNoteTime += sec16
        step = (step + 1) % PRESET_LOOP_STEPS[preset]
        if (step % 16 === 0 && phase === 'spinning') {
          spinBars = Math.min(8, spinBars + 1)
        }
      }
    } catch { /* 音频合成异常静默，不打断抽奖 */ }
  }, 25)

  return {
    setPhase(nextPhase: MusicPhase) {
      if (stopped || nextPhase === phase) return
      phase = nextPhase
      syncDelay()
      try {
        if (nextPhase === 'spinning') {
          spinBars = 0
          playRiser(ctx, trackGain, noise, ctx.currentTime + 0.01)
        } else if (nextPhase === 'reveal') {
          step = 0
          triggerRevealDrop(env, preset)
        }
      } catch { /* 静默 */ }
    },
    setPreset(nextPreset: MusicPresetId) {
      if (stopped || nextPreset === preset) return
      preset = nextPreset
      step = 0
      spinBars = 0
      syncDelay()
      // 平滑短淡入淡出切换曲风，避免突兀截断
      try {
        const now = ctx.currentTime
        trackGain.gain.cancelScheduledValues(now)
        trackGain.gain.setValueAtTime(Math.max(0.0001, trackGain.gain.value), now)
        trackGain.gain.exponentialRampToValueAtTime(0.05, now + 0.04)
        trackGain.gain.linearRampToValueAtTime(1.0, now + 0.11)
        nextNoteTime = now + 0.05
      } catch { /* 静默 */ }
    },
    stop() {
      if (stopped) return
      stopped = true
      clearInterval(timer)
      try {
        const now = ctx.currentTime
        masterGain.gain.cancelScheduledValues(now)
        masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), now)
        masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18)
      } catch { /* 忽略 */ }
      window.setTimeout(() => {
        try { void ctx.close() } catch { /* 忽略 */ }
      }, 240)
    },
  }
}

// 以十六分音符为单位编曲。播放速度由声卡时钟控制，切换阶段不等待小节结束。
import { beat, createStudio, layer, note, retire, type Instrument, type Layer, type Studio } from './lottery-audio-core'

export const MUSIC_PRESETS = [
  { id: 'game-show', name: '综艺心跳', desc: '钢琴暖场，弦乐推进，圆号揭晓' },
  { id: 'neon-party', name: '霓虹派对', desc: '电钢琴、切分贝斯和舞曲鼓点' },
  { id: 'neo-chinese', name: '国风新潮', desc: '竖琴与长笛对答，大鼓收尾' },
] as const

export type MusicPresetId = typeof MUSIC_PRESETS[number]['id']
export const DEFAULT_MUSIC_PRESET: MusicPresetId = 'game-show'
export type MusicPhase = 'idle' | 'spinning' | 'suspense' | 'reveal'

export function isMusicPresetId(value: string | null | undefined): value is MusicPresetId {
  return MUSIC_PRESETS.some(p => p.id === value)
}

export interface DynamicSynthHandle {
  setPhase(phase: MusicPhase): void
  setPreset(preset: MusicPresetId): void
  stop(): void
}

type Phrase = readonly (readonly [step: number, pitch: number, length: number, velocity?: number])[]

function chord(track: Layer, voice: Instrument, t: number, notes: readonly number[], duration: number, gain: number, spread = 0) {
  notes.forEach((pitch, i) => {
    const pan = (i / (notes.length - 1) - 0.5) * 0.65
    note(track, voice, t + spread * i, pitch, duration, gain, pan)
  })
}

function phrase(track: Layer, voice: Instrument, t: number, step: number, unit: number, notes: Phrase, gain: number, pan = 0) {
  for (const [onset, pitch, length, velocity = 1] of notes) {
    if (onset === step) note(track, voice, t, pitch, length * unit, gain * velocity, pan)
  }
}

// 暖场钢琴。低声部沿 D、升 C、B、G 下行，第二遍改变答句，句尾给主持人留白。
const PIANO = [
  [38, 57, 62, 66, 69], [37, 57, 61, 64, 71], [35, 54, 59, 62, 69], [31, 55, 59, 62, 69],
  [40, 55, 59, 64, 71], [38, 54, 57, 62, 69], [31, 55, 59, 62, 66], [33, 52, 57, 62, 64],
]
const THEME: Phrase[] = [
  [[0, 74, 6], [6, 76, 1, 0.7], [8, 78, 5], [14, 76, 2, 0.65]],
  [[0, 73, 8], [10, 69, 3, 0.7]],
  [[0, 71, 4], [6, 74, 7, 0.86]],
  [[0, 69, 9], [12, 66, 2, 0.65], [14, 69, 1, 0.55]],
  [[0, 71, 5], [6, 74, 2, 0.78], [8, 76, 6]],
  [[0, 78, 5], [6, 76, 2, 0.66], [8, 74, 5]],
  [[0, 71, 4], [4, 69, 2, 0.68], [8, 66, 5, 0.72]],
  [[0, 64, 6], [8, 69, 4, 0.66]],
]

function overture(track: Layer, t: number, bar: number, s: number, unit: number) {
  const [root, a, b, c, d] = PIANO[bar % 8]
  if (s === 0) {
    note(track, 'piano', t, root + 12, 1.6, 0.49, -0.14)
    note(track, 'bass', t, root, 1.25, 0.13)
    chord(track, 'strings', t, [b, c, d], unit * 15.5, bar % 8 < 2 ? 0.103 : 0.14)
  }
  if (s === 2 || s === 6 || s === 10 || (s === 14 && bar % 2 === 0)) {
    note(track, 'piano', t, [a, c, b, d][(s - 2) / 4], 0.62, s === 2 ? 0.38 : 0.28, -0.24)
  }
  phrase(track, bar < 8 ? 'piano' : 'harp', t, s, unit, THEME[bar % 8], bar < 8 ? 0.51 : 0.38, 0.18)
}

const BUILD = [
  [35, 47, 54, 59, 62, 66], [31, 43, 50, 59, 62, 69],
  [38, 50, 57, 62, 66, 69], [33, 45, 52, 57, 62, 64],
]

function orchestralPulse(track: Layer, t: number, bar: number, s: number, unit: number) {
  const [root, low, fifth, a, b, c] = BUILD[bar % 4]
  if (s === 0) {
    chord(track, 'strings', t, [a, b, c], unit * 15, 0.165)
    note(track, 'piano', t, c + 5, 0.89, 0.38, 0.22)
    note(track, 'drum', t, 60, 0.75, 0.55)
  }
  if (s === 0 || s === 6 || s === 8 || s === 12) {
    note(track, 'bass', t, root, unit * (s === 0 ? 4 : 1.3), 0.29)
    beat(track, 'low', t, s === 0 || s === 8 ? 0.27 : 0.14)
  }
  if (s % 2 === 0) {
    note(track, 'short', t, [low, fifth, a, fifth, low, b, a, fifth][s / 2], unit * 1.26, s % 8 === 0 ? 0.32 : 0.16, -0.18)
  }
  const accent = [0, 3, 6, 8, 11, 14].indexOf(s)
  if (accent >= 0) {
    const upper = [a, b, c, b, a, b][accent]
    note(track, 'harp', t, upper, unit * 2.5, 0.42, 0.29)
    if (bar % 4 >= 2) note(track, 'short', t + 0.007, upper, unit * 1.1, 0.18, 0.12)
  }
  if (bar % 4 === 3 && s === 12) beat(track, 'air', t, 0.065)
}

// 小调九和弦与反拍电钢。低音和底鼓交替，后半拍略向后靠。
const CLUB = [
  [38, 53, 57, 60, 64], [31, 53, 57, 59, 64], [36, 52, 55, 59, 62], [33, 52, 55, 60, 64],
  [38, 53, 57, 60, 64], [31, 53, 57, 59, 62], [36, 52, 55, 59, 64], [33, 52, 55, 61, 64],
]
const HOOK: Phrase[] = [
  [[2, 69, 3], [5, 72, 1, 0.7], [7, 76, 3], [12, 74, 2]],
  [[2, 71, 2], [5, 69, 2], [10, 67, 4]],
  [[2, 67, 1], [4, 71, 2], [7, 74, 4], [13, 76, 2]],
  [[0, 72, 5], [7, 69, 3]],
]

function groove(track: Layer, t: number, bar: number, s: number, unit: number, spin: boolean) {
  const [root, ...tones] = CLUB[bar % 8]
  const off = s % 2 ? t + unit * 0.12 : t
  if (s === 0 || s === 6 || s === 11 || (s === 14 && spin)) {
    chord(track, 'keys', off, tones, unit * (s === 0 ? 3.3 : 1.2), s === 0 ? 0.45 : 0.34, 0.008)
  }
  if (s === 0) chord(track, 'pad', t, tones.slice(1), unit * 15.2, 0.11)
  if ([0, 3, 6, 10, 13, 15].includes(s)) {
    const pitch = s === 3 || s === 13 ? root + 12 : s === 15 ? root + 7 : root
    note(track, 'bass', off, pitch, unit * (s === 6 || s === 0 ? 1.95 : 0.76), s === 15 ? 0.25 : 0.46)
  }
  if (s % 4 === 0 && (spin || s % 8 === 0)) beat(track, 'kick', t, spin ? 0.44 : 0.33)
  if (s === 4 || s === 12) beat(track, spin ? 'snare' : 'rim', t + 0.012, spin ? 0.38 : 0.27, 0.06)
  if (s % 4 === 2 || (spin && s % 2)) beat(track, 'hat', off, s % 4 === 2 ? 0.14 : 0.064, s % 2 ? -0.32 : 0.29)
  if (spin || bar % 16 < 8) phrase(track, spin ? 'keys' : 'mallet', off, s, unit, HOOK[bar % 4], 0.45, 0.19)
  if (spin && s % 4 === 2) note(track, 'piano', t, tones[(s - 2) / 4] + 12, 0.18, 0.34, -0.22)
}

// 五声旋律先拨后吹，后四小节留出长笛换气的位置。
const REEDS: Phrase[] = [
  [[0, 69, 3], [3, 71, 1, 0.55], [4, 74, 6], [12, 76, 3, 0.7]],
  [[0, 78, 6], [6, 76, 2, 0.7], [8, 74, 4]],
  [[0, 71, 5], [6, 69, 2, 0.8], [8, 66, 5]],
  [[0, 64, 3], [4, 66, 2, 0.7], [6, 69, 6]],
  [[0, 74, 5], [7, 71, 1, 0.6], [8, 69, 4]],
  [[0, 66, 4], [4, 69, 4], [8, 71, 5]],
  [[0, 69, 3], [3, 71, 1], [4, 74, 4], [8, 76, 3], [12, 74, 2, 0.7]],
  [[0, 69, 7]],
]

function lanterns(track: Layer, t: number, bar: number, s: number, unit: number, spin: boolean) {
  const [root, a, b, c, d] = PIANO[[0, 5, 3, 7, 2, 4, 3, 7][bar % 8]]
  if (s === 0) {
    chord(track, 'strings', t, [b, c, d], unit * 15, 0.118)
    note(track, 'bass', t, root, unit * 6, 0.21)
    note(track, 'drum', t, 62, 0.7, spin ? 0.58 : 0.32)
  }
  if (s % 4 === 0 || (spin && s % 2 === 0)) {
    note(track, 'harp', t, [a - 12, a, b, d, c, a, b, c][s / 2], unit * 3.4, s % 8 ? 0.34 : 0.46, -0.28)
  }
  if (s === 6 || s === 14 || (s === 11 && spin)) beat(track, 'rim', t, 0.16, 0.25)
  if (spin && [0, 3, 6, 8, 10, 12, 15].includes(s)) {
    beat(track, 'low', t, s % 4 ? 0.14 : 0.27)
    note(track, 'mallet', t, s % 4 ? b : root + 12, 0.23, 0.31, -0.16)
  }
  const flute = (bar % 4 >= (spin ? 1 : 2)) !== (bar >= 8)
  phrase(track, flute ? 'flute' : 'harp', t, s, unit, REEDS[bar % 8], flute ? 0.30 : 0.59, 0.20)
  if (bar % 4 === 3 && s >= 12) note(track, 'harp', t, [57, 62, 64, 69][s - 12], 0.41, 0.25, 0.12)
}

// 两小节终止句。最后一个长音自然消失，在 5.5 秒回暖场前给报幕留空。
function finale(track: Layer, preset: MusicPresetId, t: number, step: number, unit: number) {
  if (step >= 32) return
  const dance = preset === 'neon-party'
  const east = preset === 'neo-chinese'
  const root = dance ? 36 : 38
  if (step === 0 || step === 12 || step === 16) {
    const bass = root + (step === 12 ? 7 : 0)
    const chordNotes = step === 12 ? [19, 26, 31] : [24, 28, 31]
    const hold = step === 12 ? 0.41 : step === 16 ? 1.45 : 1.55
    chord(track, dance ? 'keys' : 'strings', t, chordNotes.map(n => n + root), hold, dance ? 0.47 : 0.25, 0.009)
    note(track, 'bass', t, bass, hold * 0.8, 0.33)
    if (!dance) note(track, 'drum', t, 60, 0.75, step === 0 ? 0.6 : 0.41)
    if (step === 0) note(track, 'cymbal', t, 60, 1.15, 0.14, 0.24)
  }
  if (step < 18 && step % 4 === 0 && dance) beat(track, 'kick', t, 0.37)
  if (step === 4 || step === 12) beat(track, dance ? 'snare' : 'low', t, 0.24)
  if (east) {
    if (step < 7) note(track, 'harp', t, [57, 62, 64, 66, 69, 71, 74][step], 0.85, 0.44, step / 10 - 0.32)
    phrase(track, 'flute', t, step, unit, [[2, 69, 3], [6, 74, 4], [10, 76, 2], [12, 78, 3], [16, 74, 8]], 0.32, 0.15)
  } else if (dance) {
    phrase(track, 'mallet', t, step, unit, [[0, 67, 2], [3, 72, 3], [6, 76, 2], [8, 79, 4], [14, 74, 2], [16, 76, 6]], 0.43, -0.15)
    if (step < 16 && step % 4 === 2) beat(track, 'hat', t, 0.13, -0.2)
  } else {
    if (step < 20 && step % 2 === 0) {
      note(track, 'piano', t, [57, 62, 66, 69, 74, 69, 64, 69, 74, 78][step / 2], 0.86, 0.46, -0.22)
    }
    phrase(track, 'horn', t, step, unit, [[0, 57, 3], [4, 62, 5], [10, 66, 1.8], [12, 64, 3], [16, 62, 8]], 0.38, 0.18)
  }
  if (step === 16) note(track, 'bell', t, root + 43, 1.45, 0.18, 0.26)
}

const TEMPO = {
  'game-show': [84, 112],
  'neon-party': [104, 120],
  'neo-chinese': [86, 108],
}

export function createDynamicSynth(initialPreset: MusicPresetId, initialPhase: MusicPhase): DynamicSynthHandle | null {
  const studio = createStudio(0.60)
  if (!studio) return null
  try {
    return playScore(studio, initialPreset, initialPhase)
  } catch {
    studio.close()
    return null
  }
}

function playScore(studio: Studio, initialPreset: MusicPresetId, initialPhase: MusicPhase): DynamicSynthHandle {
  const { ctx } = studio
  let preset = initialPreset
  let phase = initialPhase

  function startSection() {
    const dance = preset === 'neon-party'
    const group = layer(studio, dance ? 0.32 : 0.53)
    if (dance) group.output.gain.value = phase === 'idle' ? 0.58 : phase === 'spinning' ? 0.71 : 0.91
    return group
  }
  let track = startSection()
  let step = 0
  let next = ctx.currentTime + 0.04
  const deadline = next + 0.24
  let stopped = false

  function schedule() {
    if (stopped) return
    try {
      const now = ctx.currentTime
      if ((phase === 'suspense' && step > 0) || (phase === 'reveal' && step >= 32)) return
      if (!step && phase === 'idle' && studio.pending() && now < deadline) {
        next = now + 0.03
        return
      }
      if (next < now - 0.04) next = now + 0.01
      while (next < now + 0.115) {
        const bar = Math.floor(step / 16) % 16
        const s = step % 16
        const spin = phase === 'spinning'
        const [warm, roll] = TEMPO[preset]
        const bpm = phase === 'reveal' ? 96 : spin ? roll + Math.min(Math.floor(step / 16), 6) * 2 : warm
        const unit = 15 / bpm
        if (phase === 'suspense') {
          if (step === 0) {
            beat(track, 'low', next, 0.28)
            chord(track, 'pad', next, preset === 'neon-party' ? [55, 62] : [57, 64], 0.64, 0.24)
            beat(track, 'air', next, 0.062)
          }
        } else if (phase === 'reveal') finale(track, preset, next, step, unit)
        else if (preset === 'neon-party') groove(track, next, bar, s, unit, spin)
        else if (preset === 'neo-chinese') lanterns(track, next, bar, s, unit, spin)
        else if (spin) orchestralPulse(track, next, bar, s, unit)
        else overture(track, next, bar, s, unit)
        next += unit
        step++
      }
    } catch {
      // 个别设备音频不可用时跳过这一拍，不补发积压的音符。
      next = ctx.currentTime + 0.15
    }
  }

  function change(nextPreset: MusicPresetId, nextPhase: MusicPhase) {
    if (stopped || (phase === nextPhase && preset === nextPreset)) return
    try {
      retire(track, nextPhase === 'suspense' ? 0.075 : 0.18)
      // 定格时切曲风保留终止句进度，防止重新奏响开头。
      if (nextPhase !== 'reveal' || phase !== 'reveal') step = 0
      preset = nextPreset
      phase = nextPhase
      track = startSection()
      next = ctx.currentTime + 0.02
      schedule()
    } catch { /* 切换音频设备不应打断状态通知 */ }
  }

  const timer = window.setInterval(schedule, 30)
  return {
    setPhase: value => change(preset, value),
    setPreset: value => change(value, phase),
    stop() {
      if (stopped) return
      stopped = true
      window.clearInterval(timer)
      studio.close()
    },
  }
}

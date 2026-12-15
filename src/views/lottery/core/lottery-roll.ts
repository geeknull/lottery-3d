// 倒数跟随每个字幕起拍，滚动跟随舞台开始旋转。两种模式共用节奏，只有配乐加和声。
import { beat, note, signal, swell, type Layer } from './lottery-audio-core'
import type { MusicPresetId } from './lottery-music-synth'

export function countIn(track: Layer, t: number, preset: MusicPresetId, count: number, span: number) {
  const dance = preset === 'neon-party'
  const east = preset === 'neo-chinese'
  const degree = Math.max(0, 3 - count)
  const pitch = (east ? [62, 64, 66, 69] : dance ? [60, 62, 63, 67] : [59, 60, 61, 66])[degree]
  const go = count === 0
  const bass = dance ? 'kick' : 'low'
  // 低鼓给出数字边界。短促的上行音型在 GO 处停住，留出滚动第一拍。
  beat(track, bass, t, go ? 0.5 : 0.40)
  note(track, 'drum', t, 60 + degree, 0.42, east ? 0.74 : 0.55)
  note(track, 'bass', t, pitch - 24, 0.25, 0.45)
  signal(track, t, pitch + 12, go ? 0.21 : 0.175)
  note(track, east ? 'harp' : dance ? 'keys' : 'piano', t, pitch, 0.16, 0.35, -0.12)
  note(track, 'strings', t, pitch - 12, 0.42, 0.18, 0.18)
  if (go) {
    beat(track, 'snare', t, 0.38)
    note(track, 'drum', t + span * 0.5, 66, 0.14, 0.39)
    swell(track, t + span * 0.08, span * 0.9, 0.12)
    return
  }
  // 同样长的三格，从一次回应到连击。
  const hits = count > 2 ? 2 : count === 2 ? 4 : 8
  for (let i = 1; i < hits; i++) {
    const at = t + span * i / hits
    const accent = i === hits / 2
    const pan = i % 2 ? 0.21 : -0.21
    if (accent) {
      beat(track, bass, at, 0.24)
      note(track, 'drum', at, 67, 0.125, 0.38)
    }
    beat(track, east ? 'rim' : 'snare', at, 0.11 + 0.14 * i / hits, pan)
    if (count < 3) note(track, 'short', at, pitch - 12, 0.08, 0.19, pan)
  }
}

// 画布启动的前 0.82 秒内加速，随后缓慢抬升封顶，长时间滚动不无限提速。
// 每个 step 是一个十六分音符，不依赖是否开了倒数。
export function rollUnit(step: number, preset: MusicPresetId) {
  const base = preset === 'neon-party' ? 122 : preset === 'neo-chinese' ? 116 : 120
  return 15 / (base + 3 * Math.min(step, 7) + 0.25 * Math.min(step, 48))
}

const PULSE = [0, 3, 6, 8, 11, 14]
const ROOTS = [35, 35, 31, 33, 35, 38, 40, 33]

export function roll(track: Layer, t: number, preset: MusicPresetId, step: number, unit: number, music: boolean) {
  const dance = preset === 'neon-party'
  const east = preset === 'neo-chinese'
  const bar = Math.floor(step / 16) % 8
  const s = step % 16
  const root = dance ? [38, 38, 34, 36][bar % 4] : ROOTS[bar]
  const accent = PULSE.includes(s)
  const strong = s === 0 || s === 8
  const fill = bar % 2 === 1 && s >= 12
  const side = s % 2 ? 0.22 : -0.22
  // 低鼓和小鼓支撑速度，近处的细拍模拟一张张掠过的姓名卡。
  if (s === 0) {
    note(track, 'drum', t, 60, 0.56, east ? 0.72 : 0.5)
    if (step === 0) note(track, 'cymbal', t, 63, 0.34, 0.095, 0.24)
  }
  if (dance ? s % 4 === 0 : accent) {
    beat(track, east ? 'low' : 'kick', t, strong ? 0.45 : dance ? 0.34 : 0.22)
  }
  if (s === 4 || s === 12 || fill || (s === 15 && bar % 2 === 0)) {
    beat(track, east ? 'rim' : 'snare', t, s % 4 === 0 ? 0.34 : 0.18, side * 0.5)
    if (east) note(track, 'drum', t, 68, 0.18, 0.39, -side)
  }
  if (!dance && s >= 8 && s % 2 && !fill) {
    beat(track, 'snare', t, 0.04 + 0.054 * (s - 8) / 8, -side)
  }
  if (s % 4 !== 0) beat(track, 'hat', t, s % 2 ? 0.056 : 0.125, side)
  if (s === 12 && bar % 2) swell(track, t, unit * 4, 0.056)
  if (fill && bar % 4 === 3) beat(track, 'snare', t + unit * 0.5, 0.12, -side)

  if (dance) {
    if (s % 4 === 2 || s === 5 || s === 13 || s === 15) {
      note(track, 'bass', t, root + (s % 2 ? 12 : 0), unit * 0.92, s % 2 ? 0.28 : 0.5)
    }
    if (music && (accent || s === 15)) {
      const pitch = [65, 69, 72, 76, 74, 72, 69, 74][Math.floor(s / 2)]
      note(track, 'keys', t, pitch, unit * 1.3, 0.52, side)
      note(track, 'keys', t, pitch - 12, unit * 1.1, 0.35, -side)
    }
    return
  }
  if (accent) {
    note(track, 'bass', t, root, strong ? unit * 2 : unit, strong ? 0.38 : 0.26)
    if (east) note(track, 'drum', t + 0.014, 64, 0.18, 0.36, side)
  }
  if (east) {
    const pitch = [59, 62, 64, 66, 69, 66, 64, 62, 64, 66, 69, 71, 74, 71, 69, 66][s]
    if (music || accent) note(track, 'harp', t, pitch, unit, accent ? 0.44 : 0.23, side)
    if (music && (s === 0 || s === 6 || s === 11)) note(track, 'short', t, pitch - 12, 0.135, 0.36, -side)
  } else {
    const pitch = root + 12 + [0, 7, 12, 19, 12, 7, 12, 7][s % 8]
    if (music || accent) note(track, 'short', t, pitch, unit * 0.78, accent ? 0.25 : 0.16, side)
    if (strong) note(track, 'piano', t, root + 12, unit * 2, 0.47, -side)
    if (s % 2 === 0) note(track, 'keys', t, root + 12, unit * 0.56, strong ? 0.51 : 0.33, -side)
    if (s % 4 === 2) beat(track, 'rim', t, 0.11, side)
    if (s === 0 || s === 6 || s === 12) {
      const top = [66, 67, 69, 73, 74, 76, 79, 76][bar]
      note(track, 'piano', t, top + (s === 6 ? 7 : 0), unit, 0.245, 0.23)
    }
    if (music && (s === 0 || s === 10)) {
      note(track, 'horn', t, root + 19, unit * (s === 0 ? 6 : 2), s === 0 ? 0.32 : 0.23, -0.22)
    }
    if (music && s === 0) {
      note(track, 'strings', t, root + 24, unit * 14, 0.23, 0.2)
    }
  }
  if (music && s === 0) {
    const high = [66, 69, 71, 76, 74, 76, 79, 81][bar]
    note(track, 'strings', t, high - 12, unit * 15, 0.156, -0.19)
    note(track, east ? 'flute' : 'strings', t, high, unit * 12, east ? 0.115 : 0.265, 0.19)
  }
}

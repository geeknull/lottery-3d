import { beat, glide, note, sweep, type Layer } from '../lottery-audio-core'
import type { Score } from './score'

// 中央大鼓落在 D，左右应鼓高四度。槌头先落，鼓皮稍后松下来。
function drum(v: Layer, t: number, level: number, pan = 0) {
  const pitch = pan ? 98 : 73
  // 槌尖、鼓皮的两个不谐和振型与鼓腔分开衰减。小音箱上也保留敲击的力度。
  sweep(v, t, 1740, 249, .073, level * .39, pan, .045, .91)
  glide(v, t, pitch * 3.64, pitch * 2.38, .087, level * .195, pan, 'triangle', .002)
  glide(v, t + .003, pitch * 1.91, pitch * 1.56, .145, level * .20, pan, 'sine', .004)
  glide(v, t + .008, pitch * 1.09, pitch * .85, pan ? .205 : .36, level * .29, pan)
  note(v, 'drum', t, pan ? 62.5 : 57.5, pan ? 0.15 : 0.42, level, pan)
  glide(v, t + 0.009, pitch * 1.42, pitch, pan ? 0.105 : 0.21, level * 0.23, pan, 'triangle')
}

function wood(v: Layer, t: number, level: number, pan: number) {
  note(v, 'mallet', t, pan < 0 ? 67 : 74, 0.023, level, pan)
  beat(v, 'rim', t, level * 0.62, pan)
}

// 用实录拨弦保留指尖的起音，滑入的二次泛音模拟按弦。右侧只回一声。
function pluck(v: Layer, t: number, pitch: number, hold: number, level: number) {
  const hz = 440 * 2 ** ((pitch - 69) / 12)
  note(v, 'harp', t, pitch, hold, level, -0.27)
  if (hold < 0.5) return
  glide(v, t, hz * 1.84, hz * 2, 0.19, level * 0.11, -0.24, 'sine', 0.11)
  note(v, 'harp', t + 0.39, pitch, hold * 0.6, level * 0.27, 0.54)
}

// 每句十二格。前半句以空弦五度起，后半句留出笛声和山谷回音。
const MELODY = [
  [[0, 55, 4], [3, 62, 2], [5, 67, 6]],
  [[1, 65, 3], [5, 62, 4]],
  [[0, 60, 5], [6, 58, 1], [7, 60, 2], [9, 55, 3]],
  [[0, 62, 6]],
  [[0, 58, 3], [3, 65, 2], [5, 70, 5], [10, 67, 2]],
  [[0, 72, 4], [4, 70, 1], [5, 65, 5]],
  [[0, 62, 3], [3, 60, 2], [6, 58, 4]],
  [[0, 55, 7], [10, 50, 1]],
]

// 数字落下时齐击，此后左右鼓轮替。最后一槌给骤停让出余量。
const ANSWERS = { 3: [0.53], 2: [0.38, 0.69], 1: [0.26, 0.45, 0.6, 0.72] }

export const mountain: Score = {
  level: 0.67,
  room: 0.46,
  warmBpm: 72,
  spinBpm: [108, 155],

  idle(v, t, step, u) {
    const bar = Math.floor(step / 12) % 8
    const s = step % 12
    const root = [43, 41, 48, 43, 46, 41, 48, 43][bar]
    if (!s) {
      note(v, 'harp', t, root, u * 7, 0.42, 0.08)
      note(v, 'strings', t, root + 12, u * 10, 0.2, 0.24)
      if (bar % 4 === 0) drum(v, t, 0.35)
    }
    for (const [at, pitch, length] of MELODY[bar]) {
      if (s === at) pluck(v, t, pitch, length * u, length > 2 ? 0.59 : 0.4)
    }
    if (bar % 2 && s === 2) note(v, 'flute', t, [72, 67, 77, 67][(bar - 1) / 2], u * 6, 0.25, 0.36)
    if (bar % 4 === 3 && s === 6) {
      note(v, 'bell', t, 79, u * 6, 0.28, -0.36)
      sweep(v, t, 440, 1750, u * 6, 0.085, 0.4)
    }
  },

  prepare(v, t, span) {
    drum(v, t, 0.69)
    for (const [i, pitch] of [50, 55, 58, 62, 65, 70, 74].entries()) {
      pluck(v, t + span * (.23 + .66 * Math.sqrt(i / 7)), pitch, .21, .36)
    }
    sweep(v, t, 180, 1800, span, .093, .22, .88)
    wood(v, t + span * 0.56, 0.32, -0.4)
    wood(v, t + span * 0.78, 0.42, 0.4)
  },

  count(v, t, n, span) {
    drum(v, t, 0.8)
    pluck(v, t + .012, [67, 62, 58, 55][n], .33, .62)
    if (n) wood(v, t, .46, .22)
    if (!n) {
      note(v, 'cymbal', t, 58, 0.32, 0.18, 0.27)
      pluck(v, t, 67, 0.38, 0.53)
      return
    }
    const end = n === 1 ? span - 0.13 : span
    glide(v, t, 94 + (3 - n) * 27, 147 + (3 - n) * 49, end, .093, -.18, 'triangle', end * .86)
    ANSWERS[n].forEach((at, i) => {
      const pan = i % 2 ? 0.35 : -0.35
      drum(v, t + at * span, 0.42 + i * 0.07, pan)
      wood(v, t + at * span + 0.009, 0.29, -pan)
    })
  },

  spin(v, t, step, u) {
    // 低鼓三三二，弓弦隔小节换向。八小节内从双鼓应答逐步铺到齐奏。
    const bar = Math.floor(step / 16) % 8
    const s = step % 16
    const root = [43, 43, 46, 48, 43, 41, 48, 50][bar]
    if (s === 0 || s === 6 || s === 12) {
      drum(v, t, s ? 0.56 : 0.76)
      pluck(v, t + .01, s === 6 ? root + 7 : root, u * 1.6, .52)
      if (s === 12) drum(v, t + .6 * u, .34, -.21)
    }
    if (s % 4 === 2) wood(v, t + 0.009, s === 6 ? 0.19 : 0.34, s % 8 === 2 ? -0.42 : 0.42)
    if (s === 3 || s === 9 || (bar % 2 && s >= 14)) drum(v, t, 0.43, s % 4 === 3 ? 0.38 : -0.38)
    if (!s) {
      note(v, 'strings', t, root + 12, u * 14, .19, .18)
      glide(v, t, 98, 147, u * 15, .089, .14, 'triangle', u * 12)
    }
    if (s % 4 === 1 && (bar % 2 || s > 8)) wood(v, t, .21, -.29)
    if (bar >= 2 && s % 4 === 0) {
      const rise = [55, 62, 65, 67]
      pluck(v, t, rise[bar % 2 ? 3 - s / 4 : s / 4], u * 1.4, 0.38)
    }
    if (bar >= 4 && s % 4 === 1) pluck(v, t, root + 12, u, .32)
    if (bar % 2 && s === 8) sweep(v, t, 240, 2900, u * 8, 0.18)
  },

  brake(v, t, span) {
    drum(v, t, 0.82)
    // 槌声越隔越远，弦乐悬在属音。气流在揭晓前收尽。
    note(v, 'strings', t, 50, span * 0.73, 0.39, -0.18)
    for (const at of [0.12, 0.32, 0.61]) drum(v, t + span * at, 0.56 - at * 0.48, at === 0.32 ? -0.38 : 0.38)
    for (const [i, pitch] of [50, 55, 60, 62, 65, 67, 70, 74].entries()) {
      pluck(v, t + span * (.65 + .26 * Math.sqrt(i / 8)), pitch, .13, .32 + .028 * i)
    }
    sweep(v, t, 170, 1450, span * .91, .073, .16, .87)
  },

  win(v, t) {
    drum(v, t, 0.77)
    note(v, 'cymbal', t, 55, 1.3, 0.19, -0.22)
    // 重现开头的五度，向上展开至降 B 大调，末尾只留一声磬。
    for (const [i, pitch] of [43, 50, 55, 62, 67].entries()) pluck(v, t + 0.104 * i, pitch, 0.94, 0.47)
    for (const [i, pitch] of [74, 79, 74, 72, 70].entries()) {
      pluck(v, t + .52 + i * .204, pitch, .31, .46)
    }
    note(v, 'strings', t, 55, 1.45, 0.19, -0.23)
    note(v, 'strings', t, 62, 3.68, 0.25, 0.24)
    note(v, 'flute', t + 0.38, 67, 0.55, 0.35, 0.21)
    note(v, 'flute', t + 1.08, 74, 0.31, 0.32, 0.21)
    drum(v, t + 1.58, 0.48)
    pluck(v, t + 1.58, 46, 1.25, 0.61)
    note(v, 'strings', t + 1.58, 65, 2.05, 0.31, -0.22)
    note(v, 'flute', t + 1.58, 70, 1.51, 0.36, 0.21)
    note(v, 'bell', t + 2.94, 82, 1.25, 0.33, -0.31)
  },
}

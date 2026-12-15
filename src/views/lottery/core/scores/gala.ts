import { beat, glide, note, signal, sweep, type Layer } from '../lottery-audio-core'
import type { Score } from './score'

type Line = readonly (readonly [onset: number, pitch: number, length: number])[]
type Harmony = readonly [low: number, middle: number, high: number]
type Measure = readonly [bass: number, strings: Harmony, melody: Line]

// 降 B 大调，6/8 拍。圆号从 F 上行四度，再抢半拍唱出 D，末尾回落到 C。
// 第二句把动机移到小调，第九小节由长笛接唱，最后回到圆号。
const theme: Line = [[0, 53, 3], [3, 58, 2], [5, 62, 5], [10, 60, 2]]
const overture: readonly Measure[] = [
  [34, [53, 62, 70], theme],
  [33, [53, 60, 69], [[0, 57, 6], [6, 53, 3]]],
  [31, [50, 58, 65], [[0, 62, 3], [3, 67, 3], [6, 65, 3], [9, 62, 3]]],
  [39, [55, 58, 67], [[0, 58, 7], [9, 55, 3]]],
  [36, [55, 63, 70], [[0, 55, 3], [3, 60, 2], [5, 63, 5], [10, 62, 2]]],
  [38, [53, 62, 70], [[0, 62, 4], [4, 58, 5], [9, 53, 3]]],
  [39, [55, 63, 70], [[0, 55, 3], [3, 58, 3], [6, 63, 3], [9, 67, 3]]],
  [41, [57, 60, 65], [[0, 65, 5], [6, 60, 2], [8, 57, 2]]],
  [39, [55, 62, 70], [[0, 58, 3], [3, 63, 2], [5, 67, 5], [10, 65, 2]]],
  [38, [53, 62, 70], [[0, 62, 6], [6, 58, 3], [9, 62, 3]]],
  [36, [55, 63, 67], [[0, 63, 4], [4, 67, 2], [6, 70, 4], [10, 67, 2]]],
  [41, [53, 60, 69], [[0, 69, 5], [6, 65, 3], [9, 60, 3]]],
  [31, [55, 58, 65], [[0, 62, 3], [3, 67, 2], [5, 70, 5], [10, 69, 2]]],
  [39, [55, 63, 70], [[0, 67, 4], [4, 65, 2], [6, 63, 3], [9, 58, 3]]],
  [41, [57, 63, 65], [[0, 60, 3], [3, 63, 3], [6, 60, 3], [9, 57, 3]]],
  [34, [53, 62, 70], [[0, 58, 8]]],
]

function strings(v: Layer, t: number, voices: Harmony, hold: number, level: number) {
  // 大提琴在右，第一小提琴在左，弓头略微错开。
  note(v, 'strings', t, voices[0], hold, level, 0.38)
  note(v, 'strings', t + 0.013, voices[1], hold, level, -0.12)
  note(v, 'strings', t + 0.008, voices[2], hold, level * 0.85, -0.48)
}

function timpani(v: Layer, t: number, pitch: number, level: number) {
  // 实录鼓槌叠上调到和声低音的鼓皮余震。
  const hz = 440 * 2 ** ((pitch - 69) / 12)
  note(v, 'drum', t, 56, 0.42, level, 0.12)
  glide(v, t, hz * 1.065, hz, 0.39, level * 0.31, -0.06)
}

export const gala: Score = {
  level: 0.69,
  room: 0.52,
  warmBpm: 108,
  spinBpm: [116, 158],

  idle(v, t, step, u) {
    const bar = Math.floor(step / 12) % overture.length
    const s = step % 12
    const [root, harmony, melody] = overture[bar]
    const flute = bar >= 8 && bar < 12
    if (s === 0) {
      strings(v, t, harmony, 11.6 * u, flute ? 0.21 : 0.17)
      note(v, 'bass', t, root, 8 * u, 0.17)
      note(v, 'piano', t, root + 12, 6 * u, 0.26, 0.14)
      if (bar === 0 || bar === 8) timpani(v, t, root + 12, 0.25)
    }
    for (const [onset, pitch, length] of melody) {
      if (onset !== s) continue
      if (flute) note(v, 'flute', t, pitch + 12, length * u, 0.25, -0.16)
      else note(v, 'horn', t, pitch, length * u, length >= 4 ? 0.39 : 0.33, 0.09)
    }
    // 竖琴从弱拍进入，每四小节留出一个换气口。
    if (s === 2 || s === 4 || s === 6 || (s === 8 && bar % 4 !== 3)) {
      const pitch = harmony[s === 8 ? 1 : s / 2 - 1]
      note(v, 'harp', t, pitch, 3.6 * u, s === 6 ? 0.22 : 0.16, -0.34)
    }
    if (bar % 4 === 3 && s === 6) note(v, 'bell', t, harmony[2] + 12, 0.72, 0.09, 0.35)
  },

  prepare(v, t, span) {
    // 两侧拉幕，竖琴从低到高掠过，停在属和弦上。
    timpani(v, t, 41, 0.53)
    sweep(v, t, 430, 4200, span, 0.16, -0.56)
    sweep(v, t + span * 0.15, 610, 5700, span * 0.85, 0.14, 0.56)
    for (const [i, pitch] of [41, 48, 53, 57, 60, 63, 65, 69, 72, 77].entries()) {
      note(v, 'harp', t + i * span / 12, pitch, 0.16, 0.23 + 0.009 * i, i * 0.1 - 0.45)
    }
  },

  count(v, t, n, span) {
    if (n === 0) {
      timpani(v, t, 43, 0.71)
      note(v, 'short', t, 55, span * 0.56, 0.46)
      note(v, 'cymbal', t, 64, span * 0.4, 0.19, -0.32)
      return
    }
    // 号角逐级上推。军鼓由两下呼应变成双手交替的滚奏，最后一次只留半拍喘息。
    const lift = 3 - n
    const root = 46 + 2 * lift
    const side = n === 2 ? 0.54 : -0.54
    const end = span - (n === 1 ? 0.13 : 0.02)
    timpani(v, t, root, .62 + .09 * lift)
    note(v, 'bass', t, root - 12, .24, .47)
    signal(v, t, root + 19, 0.086)
    note(v, 'short', t, root, end * 0.38, 0.34, side * 0.5)
    note(v, 'horn', t, root + 12, end * 0.56, 0.36, -side * 0.42)
    note(v, 'strings', t, root + 24, end * .84, .24, side)
    const hits = [2, 5, 10][lift]
    for (let i = 0; i < hits; i++) {
      const at = t + end * (.20 + .76 * i / hits)
      const accent = i === 0 || i % 3 === 2
      const gain = (.21 + .13 * i / hits) * (accent ? 1 : .66)
      beat(v, 'snare', at, gain, i % 2 ? -.23 : .23)
      glide(v, at, 279, 186, .073, gain * .42, side * .22, 'triangle', .002)
      if (accent) note(v, 'drum', at, 66, .068, gain * 1.45)
    }
    if (n === 1) sweep(v, t + .02, 310, 3180, end - .02, .19, -.07, .96)
  },

  spin(v, t, step, u) {
    // 转入 g 小调，4/4 拍。低弦按 3+3+2 分组，D 持续音上方的和声逐步收紧。
    const s = step % 16
    const bar = Math.floor(step / 16) % 4
    const [root, third, fifth] = [[43, 46, 50], [39, 43, 46], [36, 39, 43], [38, 42, 45]][bar]
    const heat = Math.min(1, step / 48)
    if (s % 2 === 0) {
      const accent = s === 0 || s === 6 || s === 12
      const pitch = [root, fifth, third, root, fifth, third + 12, root + 12, fifth][s / 2]
      note(v, 'short', t, pitch, 1.62 * u, accent ? 0.47 : 0.32, accent ? 0.28 : -0.24)
      if (accent) {
        note(v, 'bass', t, 38, 2.4 * u, 0.22)
        timpani(v, t, s === 6 ? root : 38, (s === 0 ? 0.53 : 0.31) + heat * 0.11)
      }
    }
    if (s === 0) strings(v, t, [root + 12, third + 24, fifth + 24], u * 14, .21 + heat * .06)
    if (s % 4 === 3) beat(v, 'snare', t + .38 * u, .12 + heat * .04, -.24)
    if (s === 6 || s === 12) note(v, 'short', t, third + 24, 2 * u, 0.28, -0.43)
    if (s === 4 || s === 10 || s >= 14 || (bar === 3 && s >= 11)) {
      beat(v, 'snare', t, (s % 2 ? 0.08 : 0.15) + 0.06 * heat, s % 2 ? -0.22 : 0.18)
    }
  },

  brake(v, t, span) {
    // 刹车后只余 F7 的三全音和一阵渐紧的滚奏，留空后才让铜管进场。
    const cut = span - Math.min(0.48, span * 0.23)
    timpani(v, t, 41, 0.56)
    sweep(v, t, 3900, 330, 0.46, 0.17, -0.15, 0.08)
    note(v, 'strings', t, 57, cut - 0.31, 0.26, 0.26)
    note(v, 'strings', t, 63, cut - 0.31, 0.26, -0.26)
    const hits = Math.round(cut * 16)
    for (let i = 0; i < hits; i++) {
      const x = i / hits
      beat(v, 'snare', t + (cut - 0.1) * (1.45 * x - 0.45 * x * x), 0.088 + 0.19 * x, i % 2 ? -0.2 : 0.2)
    }
    sweep(v, t, 250, 4200, cut, .13, 0, .94)
  },

  win(v, t) {
    // 定格的第一击带回开头四音。铜管与高弦相隔八度，以 IV–V7–I 收束。
    for (const [at, pitch, length] of theme) {
      note(v, 'horn', t + at * 0.1, pitch, length * 0.1, 0.49, 0.16)
      note(v, 'short', t + at * 0.1, pitch + 12, length * 0.1, 0.32, -0.33)
    }
    const cadence: readonly [number, number, Harmony, number][] = [
      [0, 34, [53, 62, 70], 1.13],
      [1.2, 39, [58, 63, 67], 0.52],
      [1.8, 41, [57, 63, 72], 0.5],
      [2.4, 34, [53, 62, 70], 2.06],
    ]
    for (const [at, root, voices, hold] of cadence) {
      const start = t + at
      const pillar = at === 0 || at === 2.4
      strings(v, start, voices, hold, 0.28)
      timpani(v, start, root + 12, pillar ? 0.74 : 0.38)
      note(v, 'bass', start, root, hold * 0.85, 0.29)
      note(v, 'horn', start, at === 0 ? 50 : voices[1], Math.min(hold, 1.72), 0.32, -0.18)
      if (at > 0) note(v, 'horn', start, voices[2] - 12, hold, 0.36, 0.2)
      if (pillar) {
        note(v, 'cymbal', start, 60, 1.3, 0.29, -0.29)
        note(v, 'bell', start, 82, 1.26, 0.17, 0.32)
      }
    }
    for (const [i, pitch] of [46, 53, 58, 62, 65, 70, 74, 77, 82].entries()) {
      note(v, 'harp', t + 2.41 + i * 0.092, pitch, 0.8, 0.31, i * 0.09 - 0.36)
    }
  },
}

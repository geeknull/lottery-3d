import { beat, glide, note, sweep, type Layer } from '../lottery-audio-core'
import type { Score } from './score'

// 时光快门。先听见快门帘的开合，再听见卷片齿轮和快放时的胶片擦声。
function shutter(v: Layer, t: number, level: number, side: number) {
  for (const [delay, weight, tune] of [[0, 1, 1], [.013, .38, 1.25], [.066, .78, .73], [.087, .32, 1.38]]) {
    const at = t + delay
    sweep(v, at, 6900 * tune, 970, .036, .61 * level * weight, side, .045, .74)
    glide(v, at, 1760 * tune, 521 * tune, .021, .093 * level * weight, side, 'triangle', .001)
    glide(v, at, 297 * tune, 203, .042, .16 * level * weight, side, 'sine', .001)
  }
  glide(v, t + .086, 435, 84, .115, .033 * level, -side, 'triangle', .013)
}

function tooth(v: Layer, t: number, weight: number, pan: number) {
  sweep(v, t, 3800, 1400, .038, .32 * weight, pan, .05, 1.3)
  glide(v, t, 948 + pan * 80, 536, .038, .072 * weight, pan, 'triangle', .001)
  glide(v, t, 372, 249, .055, .051 * weight, pan, 'sine', .002)
}

// 降 B 大调。切分电钢琴与高音琴键互相应答，偶数小节尾音向后靠半拍。
const albums = [
  [34, 53, 57, 60, 62], [38, 53, 57, 60, 65], [39, 55, 58, 62, 65], [41, 55, 58, 60, 63],
  [31, 53, 57, 58, 62], [36, 51, 55, 58, 62], [39, 53, 55, 58, 62], [41, 51, 57, 60, 67],
]
const theme = [
  [74, 77, 81, 79], [0, 77, 72, 0], [70, 74, 77, 79], [72, 0, 0, 69],
  [74, 77, 81, 82], [79, 0, 74, 77], [0, 74, 70, 0], [69, 0, 72, 0],
]

function idle(v: Layer, t: number, step: number, u: number) {
  const bar = Math.floor(step / 16) % albums.length
  const s = step % 16
  const [bass, ...voicing] = albums[bar]
  const now = t + (s % 2 ? .22 * u : 0)
  if (!step) shutter(v, t, .52, -.24)
  if (s === 0 || s === 9) {
    voicing.forEach((pitch, i) => note(v, 'keys', now + .014 * i, pitch, u * (s ? 3 : 6), s ? .24 : .33, -.3 + .13 * i))
  }
  if ([0, 7, 10].includes(s)) note(v, 'bass', now, bass + (s === 7 ? 12 : 0), s === 0 ? .57 : .17, s === 7 ? .19 : .32)
  const key = theme[bar][[2, 5, 8, 14].indexOf(s)]
  if (key) {
    note(v, 'piano', now, key, u * (s === 8 ? 5 : 2), s === 5 ? .36 : .55, .21)
    if (s === 8 || s === 2) note(v, 'mallet', now + .016, key - 12, .51, .18, -.17)
  }
  if (s === 0 || s === 10) beat(v, 'kick', t, .21)
  if (s === 4 || s === 12) beat(v, 'rim', now + .017, .17, .09)
  if (s % 4 === 2) tooth(v, now, s === 14 ? .49 : .25, -.34)
  if (bar === 7 && s === 13) sweep(v, t, 420, 2780, 3 * u, .087, -.3)
}

function prepare(v: Layer, t: number, span: number) {
  shutter(v, t, 1.22, -.22)
  beat(v, 'low', t, .37)
  glide(v, t + .11, 61, 233, span - .12, .167, 0, 'triangle', span * .75)
  sweep(v, t + .08, 540, 4300, span * .87, .17, .24, .87)
  for (let i = 0; i < 8; i++) tooth(v, t + span * (.19 + .76 * Math.sqrt(i / 8)), .32 + .075 * i, i % 2 ? -.3 : .3)
}

function count(v: Layer, t: number, n: 0 | 1 | 2 | 3, span: number) {
  const pitch = [67, 66, 63, 60][n]
  const length = span * (n === 1 ? .78 : .95)
  beat(v, 'kick', t, .57)
  glide(v, t, 111, 46, .28, .27)
  shutter(v, t, 1.12, n % 2 ? -.18 : .18)
  note(v, 'mallet', t, pitch + 12, .18, .56, .1)
  note(v, 'keys', t, pitch, .19, .54, -.1)
  if (!n) {
    sweep(v, t + .031, 5400, 280, .26, .39, 0, .04)
    glide(v, t, 656, 92, .37, .083, .12)
    return
  }
  const clicks = [0, 11, 6, 3][n]
  for (let i = 1; i < clicks; i++) {
    const x = i / clicks
    const at = t + length * (1.3 * x - .3 * x * x)
    tooth(v, at, .66 + .39 * x, (i % 2 ? -.52 : .52) * (1 - x))
    if (i % 3 === 1) {
      note(v, 'bass', at, pitch - 24, .072, .41)
      note(v, 'short', at, pitch - 12, .069, .35, .21)
    }
  }
  glide(v, t, 152 + 32 * (3 - n), 184 + 60 * (3 - n), length, .115, -.19, 'triangle', length * .86)
  sweep(v, t, 370, 2190 + 850 * (3 - n), length, .20, .18, .87)
}

// 齿轮按十六分音符上紧。低音在主拍和切分之间拉扯，每两小节换一次和声。
function spin(v: Layer, t: number, step: number, u: number) {
  const s = step % 16
  const bar = Math.floor(step / 16) % 8
  const root = [36, 36, 32, 32, 38, 38, 31, 31][bar]
  const slot = [0, 3, 6, 8, 11, 14].indexOf(s)
  const accent = slot >= 0
  const side = s % 2 ? -.32 : .32
  if (step === 0) {
    sweep(v, t, 5200, 180, .36, .31, .2, .02)
    glide(v, t, 81, 39, .38, .28)
  }
  tooth(v, t, accent ? .91 : .38, side)
  if (s === 0 || s === 6 || s === 11) beat(v, 'kick', t, s ? .34 : .49)
  if (s === 4 || s === 12) beat(v, 'snare', t, .21, -.18)
  if (accent) {
    note(v, 'bass', t, root + (s === 8 ? 12 : 0), 1.34 * u, .53)
    note(v, 'piano', t, 48 + [0, 3, 7, 12, 7, 3][slot], u * .68, .39, side)
  }
  if (s % 4 === 2) {
    const pitch = [72, 75, 72, 74, 75, 74, 71, 74][bar]
    note(v, 'keys', t, pitch - (s === 10 ? 12 : 0), .08, .25, -side)
  }
  if (s === 0) {
    for (const pitch of [55, 62 + (bar < 4 ? 1 : 0)]) note(v, 'strings', t, pitch, u * 14, .18, .18)
  }
  if (bar % 2 && s >= 12) tooth(v, t + u * .5, .42 + .08 * (s - 12), -side)
  if (bar % 2 && s === 12) sweep(v, t, 380, 2840, 3.75 * u, .13)
}

function brake(v: Layer, t: number, span: number) {
  const lock = t + span * .4
  glide(v, t, 617, 74, .31, .17, 0, 'triangle')
  beat(v, 'low', t, .37)
  for (const [i, offset] of [0, .028, .072, .139, .237, .38].entries()) tooth(v, t + offset, 1 - .082 * i, .24 - i * .085)
  shutter(v, lock, 1.44, 0)
  note(v, 'piano', lock + .072, 79, .87, .37, .12)
  sweep(v, t + span - .52, 230, 3900, .46, .145, 0, .86)
}

function win(v: Layer, t: number) {
  beat(v, 'low', t, .42)
  shutter(v, t, .75, .26)
  sweep(v, t, 3700, 720, .75, .26, -.15, .075)
  note(v, 'bass', t, 34, 1.58, .43)
  for (const [i, pitch] of [46, 53, 57, 60, 62, 65].entries()) {
    note(v, 'keys', t + i * .026, pitch, 1.54, .39, -.32 + .105 * i)
    if (i > 1) note(v, 'strings', t + .036, pitch, 2.62, .21, .32 - .11 * i)
  }
  for (const [i, pitch] of [74, 77, 81, 79, 82, 89].entries()) {
    const at = t + [0, .142, .286, .429, .72, 1.19][i]
    note(v, 'piano', at, pitch, i < 4 ? .38 : 1.3, .69 - i * .045, i * .08 - .21)
    note(v, 'mallet', at + .019, pitch - 12, .62, .28, .19)
  }
}

export const film: Score = { level: .56, room: .45, warmBpm: 88, spinBpm: [111, 152], idle, prepare, count, spin, brake, win }

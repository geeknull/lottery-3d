import { beat, glide, note, sweep, type Layer } from '../lottery-audio-core'
import type { Score } from './score'

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

// 全场沸腾。舞台两侧交替打出三个短音，领奖时才把它们接成完整的副歌。
const WARMUP = [
  // 低音、左右两侧的和声、领奏的三个切片（MIDI 音高）。
  [37, 56, 64, 68, 71, 73], // C♯m7
  [33, 57, 64, 76, 73, 71], // Aadd9
  [40, 56, 63, 68, 71, 78], // Emaj9
  [35, 54, 61, 75, 73, 66], // Badd9
] as const

// 锯齿波随着滤波器闭合变暗。轻微失谐的三角波撑住尾音，切短时也有音高。
function slice(v: Layer, t: number, midi: number, duration: number, level: number, pan: number) {
  const { ctx } = v
  const f = hz(midi)
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.Q.value = 1
  filter.frequency.setValueAtTime(Math.min(3900, f * 7), t)
  filter.frequency.exponentialRampToValueAtTime(f * 1.35, t + duration * 0.86)
  const amp = ctx.createGain()
  amp.gain.setValueAtTime(0, t)
  amp.gain.linearRampToValueAtTime(level, t + 0.006)
  amp.gain.linearRampToValueAtTime(level * 0.57, t + duration * 0.66)
  amp.gain.linearRampToValueAtTime(0, t + duration)
  filter.connect(amp)
  let bus: AudioNode = amp
  if (ctx.createStereoPanner) {
    const stereo = ctx.createStereoPanner()
    stereo.pan.value = pan
    amp.connect(stereo)
    bus = stereo
  }
  bus.connect(v.output)
  if (v.room) bus.connect(v.room)
  const wave = ctx.createOscillator()
  wave.type = 'sawtooth'
  wave.frequency.setValueAtTime(f * 0.96, t)
  wave.frequency.exponentialRampToValueAtTime(f, t + 0.018)
  wave.connect(filter)
  wave.start(t)
  wave.stop(t + duration)
  glide(v, t, f * 1.008, f * 1.003, duration, level * 0.76, -pan, 'triangle')
}

// 底鼓先落，低音随后抬起并在下个鼓点前收掉。加八度让小音箱也能听到节拍。
function kick(v: Layer, t: number, level: number) {
  beat(v, 'kick', t, level)
  glide(v, t + 0.021, 72, 48, 0.215, level * 0.58, 0, 'sine', 0.045)
  sweep(v, t, 3300, 620, 0.032, level * 0.46, 0, 0.08)
}

function pump(v: Layer, t: number, root: number, pulse: number, level: number) {
  const bass = hz(root)
  const at = t + pulse * 0.19
  glide(v, at, bass * 1.01, bass, pulse * 0.8, level, 0, 'sine', pulse * 0.23)
  glide(v, at, bass * 2, bass * 2, pulse * 0.71, level * 0.45, 0, 'triangle', pulse * 0.24)
}

// 三排掌声相差几十毫秒。远端经看台反射，落在近端之后。
function clap(v: Layer, t: number, level: number) {
  sweep(v, t, 1680, 930, 0.074, level, -0.48, 0.05, 0.82)
  sweep(v, t + 0.014, 2510, 1380, 0.087, level * 0.86, 0.46, 0.07, 0.73)
  beat(v, 'snare', t + 0.025, level * 0.72)
  sweep(v, t + 0.042, 1910, 640, 0.155, level * 0.49, 0.18, 0.11, 0.58)
}

// 两边看台依次起浪。宽频人群底声之上，窄频噪声模拟高低错落的呼喊。
function crowd(v: Layer, t: number, span: number, level: number) {
  for (const side of [-1, 1]) {
    const at = t + (side > 0 ? span * 0.085 : 0)
    sweep(v, at, 920, 510, span * 0.91, level, side * 0.62, 0.18, 0.74)
    sweep(v, at, 1480, 2780, span * 0.72, level * 0.48, side * 0.83, 0.32, 0.83)
    for (const [delay, from, to, length] of [[0, 288, 463, 0.53], [0.16, 404, 631, 0.44], [0.31, 751, 490, 0.58]]) {
      const start = at + delay * span
      const pitch = 1 + side * 0.047
      sweep(v, start, from * pitch, to * pitch, span * length, level * 1.22, side * 0.37, 0.37, 6)
      sweep(v, start, from * pitch * 2, to * pitch * 2, span * length * 0.73, level * 0.77, side * 0.74, 0.29, 11)
    }
  }
}

export const arena: Score = {
  level: 0.46,
  room: 0.24,
  warmBpm: 112,
  spinBpm: [124, 152],

  idle(v, t, step, u) {
    const bar = Math.floor(step / 16) % 8
    const s = step % 16
    const [root, left, right, a, b, c] = WARMUP[bar % 4]
    const side = bar % 2 ? 1 : -1
    if (s === 0 || s === 8 || (s === 11 && bar % 2 === 1)) kick(v, t, 0.41)
    if (s === 4 || s === 12) clap(v, t, 0.31)
    if (s % 4 === 2) beat(v, 'hat', t + 0.008, 0.13, s < 8 ? 0.29 : -0.29)
    if (s % 4 === 0) pump(v, t, root, u * 4, 0.235)
    if (s === 0 || s === 7) {
      slice(v, t, left, u * 3.5, 0.09, -0.5)
      slice(v, t + 0.012, right, u * 3.2, 0.083, 0.5)
    }
    // 前四小节先领唱，后四小节让出声场给主持人和观众。
    if (bar < 4) {
      if (s === 2) slice(v, t, a, u * 1.65, 0.145, side * 0.32)
      if (s === 5) slice(v, t, b, u * 0.87, 0.11, side * 0.22)
      if (s === 7) slice(v, t, c, u * 3.2, 0.139, -side * 0.39)
      if (s === 10) note(v, 'mallet', t, c, u, 0.23, side * 0.55)
    } else if (s === 2 || s === 10) {
      note(v, 'mallet', t, s === 2 ? a : b, u * 1.4, 0.32, side * 0.36)
    }
    if (s === 0 && (bar === 0 || bar === 7)) crowd(v, t, u * 13, 0.15)
    if (bar === 7 && s === 12) sweep(v, t, 320, 3180, u * 4, 0.27, 0, 0.86)
  },

  prepare(v, t, span) {
    // 灯阵从舞台两翼向中心逐排上电。
    glide(v, t, 46, 69, span, 0.31, 0, 'triangle', span * 0.63)
    sweep(v, t, 110, 2320, span, 0.37, 0, 0.9)
    for (let i = 0; i < 4; i++) {
      const pan = (i % 2 ? 1 : -1) * (0.81 - i * 0.21)
      const at = t + span * [0, 0.31, 0.57, 0.78][i]
      slice(v, at, [49, 56, 61, 68][i], span * 0.2, 0.17, pan)
      sweep(v, at, 2950, 580, 0.055, 0.29, pan, 0.06)
    }
  },

  count(v, t, n, span) {
    if (n === 0) {
      kick(v, t, 0.67)
      clap(v, t, 0.43)
      glide(v, t, 830, 104, span * 0.67, 0.145, -0.16, 'triangle')
      sweep(v, t, 2290, 530, span, 0.48, 0.38, 0.11)
      pump(v, t, 37, span, 0.32)
      return
    }
    const stage = 3 - n
    const length = n === 1 ? span - 0.13 : span
    const hits = 2 ** (stage + 1)
    const unit = length / hits
    const pitch = [56, 61, 68][stage]
    kick(v, t, 0.52 + stage * 0.055)
    slice(v, t, pitch, 0.23, 0.21, 0)
    glide(v, t, hz(pitch - 24), hz(pitch - 17), length, 0.19, 0, 'triangle', length * 0.78)
    sweep(v, t, 185 + stage * 250, 890 + stage * 1060, length, 0.27 + stage * 0.045, 0, 0.91)
    for (let i = 0; i < hits; i++) {
      const at = t + i * unit
      const pan = i % 2 ? 0.42 : -0.42
      sweep(v, at, 2280, 720, Math.min(0.125, unit * 0.91), 0.32, pan, 0.06)
      glide(v, at, 264 + stage * 35, 136, unit * 0.72, i % 2 ? 0.087 : 0.129, pan, 'triangle')
    }
  },

  spin(v, t, step, u) {
    const s = step % 16
    const bar = Math.floor(step / 16) % 8
    const side = bar % 2 ? 1 : -1
    const root = [37, 37, 33, 35, 37, 37, 33, 32][bar]
    // 第四小节将低音让给滚奏，第八小节抽走最后一拍，长轮次也有呼吸。
    if (bar === 7 && s >= 12) {
      if (s === 12) sweep(v, t, 270, 3900, u * 4, 0.34, -0.27, 0.91)
      return
    }
    if (s % 4 === 0) {
      kick(v, t, 0.54)
      if (bar !== 3 || s < 8) pump(v, t, root, u * 4, 0.34)
      if (s === 4 || s === 12) clap(v, t, 0.39)
    }
    if (s % 4 === 2) beat(v, 'hat', t, 0.17, side * 0.3)
    if (s === 0 && bar % 4 === 0) crowd(v, t, u * 12, 0.21)
    if (bar === 3 && s >= 8) {
      beat(v, 'snare', t, 0.18 + 0.026 * (s - 8), (s - 12) * 0.1)
      if (s === 8) sweep(v, t, 290, 3600, u * 8, 0.25, 0.16, 0.89)
      return
    }
    // 3+3+2 切分与四拍底鼓错开。下半段升八度，左右看台交换声部。
    const pitch = bar < 4 ? 56 : 68
    if (s === 1 || s === 4 || s === 7) {
      slice(v, t, s === 4 ? 61 : pitch, u * (s === 7 ? 1.8 : 0.84), 0.133, side * 0.36)
    }
    if (s === 9 || s === 13) {
      slice(v, t, bar % 2 ? 63 : 71, u * 0.83, s === 9 ? 0.092 : 0.061, -side * 0.52)
    }
  },

  brake(v, t, span) {
    // 切断舞曲，仅留下急降的转盘、远端回声和向内收束的吸气声。
    glide(v, t, 277, 43, 0.34, 0.31, 0, 'triangle')
    sweep(v, t, 3420, 180, 0.27, 0.41, -0.2, 0.06)
    glide(v, t + 0.017, 104, 40, 0.49, 0.24)
    for (const side of [-1, 1]) {
      const at = t + span * (0.35 + side * 0.064)
      slice(v, at, 68, 0.094, 0.067 - side * 0.015, side * 0.65)
      sweep(v, t + span * 0.45, 240, 1410 + side * 310, span * 0.46, 0.19, side * 0.48, 0.91)
    }
    glide(v, t + span * 0.34, 96, 104, span * 0.58, 0.118, 0, 'sine', span * 0.48)
  },

  win(v, t) {
    // 两小节后落在 E 大调，最后一拍延展到 5.3 秒，让掌声先于下一轮退场。
    const pulse = 60 / 128
    const chords = [
      [33, 57, 64, 68], [35, 54, 63, 66], [37, 56, 64, 71],
      [35, 59, 63, 66], [40, 56, 64, 71],
    ]
    crowd(v, t, 3.17, 0.48)
    crowd(v, t + pulse * 5, 2.87, 0.30)
    sweep(v, t, 5520, 990, 1.3, 0.35, -0.27, 0.06)
    for (let i = 0; i <= 8; i++) {
      const at = t + pulse * i
      const [root, ...voicing] = chords[Math.floor(i / 2)]
      kick(v, at, i === 0 || i === 8 ? 0.62 : 0.48)
      if (i % 2 === 1 || i === 8) clap(v, at, 0.44)
      pump(v, at, root, i === 8 ? 1.34 : pulse, 0.284)
      if (i % 2 === 0) {
        voicing.forEach((midi, j) => slice(v, at + j * 0.009, midi, i === 8 ? 1.52 : pulse * 1.66, 0.103, (j - 1) * 0.54))
      }
    }
    // 把开场的 G♯、B、C♯ 接到高八度的应答，最后由两侧的真实琴槌接走尾音。
    for (const [sixteenth, midi, length] of [
      [0, 68, 2], [3, 71, 1], [5, 73, 3], [8, 75, 4], [14, 78, 2],
      [16, 80, 5], [22, 76, 2], [24, 75, 3], [28, 71, 2], [32, 76, 7],
    ]) {
      slice(v, t + sixteenth * pulse / 4, midi, length * pulse / 4, 0.172, 0.12)
    }
    note(v, 'mallet', t + 4.01, 83, 0.11, 0.32, -0.43)
    note(v, 'mallet', t + 4.24, 88, 0.16, 0.29, 0.43)
  },
}

// 音乐和提示音共用一份解码后的乐器，播放、静音和释放仍各自独立。
import bankUrl from './stage-instruments.mp3?url'

// VSCO 2 Community Edition (CC0)，来源和裁剪方式见 docs/architecture.md。
// 同一乐器的各音等长连续排列。roots 为实测音高（MIDI，可含微调），offset 和 length 单位为秒。
const SAMPLES = {
  piano: { offset: 0, length: 2.5, roots: [42.94, 47.98, 54.96, 59.97, 67, 72] },
  short: { offset: 15, length: 0.7, roots: [43.04, 50.08, 58.82, 68.96] },
  strings: { offset: 17.8, length: 3.6, roots: [62, 68.94] },
  horn: { offset: 25, length: 2.5, roots: [59.97] },
  harp: { offset: 27.5, length: 2.25, roots: [54.91, 61.88, 68.91] },
  flute: { offset: 34.25, length: 2.15, roots: [63.98, 71.98] },
  cymbal: { offset: 38.55, length: 2, roots: [60] },
  drum: { offset: 40.55, length: 1.8, roots: [60] },
  mallet: { offset: 42.35, length: 1.25, roots: [65] },
  bell: { offset: 43.6, length: 2, roots: [79.08] },
} as const

export type Instrument = keyof typeof SAMPLES | 'keys' | 'bass' | 'pad'
let samples: AudioBuffer | undefined
let loading: Promise<void> | undefined

function loadInstruments(ctx: AudioContext) {
  if (samples || loading || !ctx.decodeAudioData || typeof fetch !== 'function') return
  loading = fetch(bankUrl)
    .then(response => {
      if (!response.ok) throw new Error('乐器采样不可用')
      return response.arrayBuffer()
    })
    .then(data => ctx.decodeAudioData(data))
    .then(buffer => {
      if (buffer.duration >= SAMPLES.bell.offset + SAMPLES.bell.length - 0.05) samples = buffer
    })
    .catch(() => { /* 网络或解码不可用时直接合成，下次启动可以重试 */ })
    .finally(() => { loading = undefined })
}

export interface Studio {
  ctx: AudioContext
  input: AudioNode
  room: AudioNode | null
  noise: AudioBuffer
  pending: () => boolean
  close: () => void
}

export interface Layer {
  ctx: AudioContext
  output: GainNode
  room: GainNode | null
  noise: AudioBuffer
}

function noiseBuffer(ctx: AudioContext, channels: number, seconds: number) {
  const buffer = ctx.createBuffer(channels, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate)
  for (let c = 0; c < channels; c++) {
    const data = buffer.getChannelData(c)
    let low = 0
    for (let i = 0; i < data.length; i++) {
      const n = Math.random() * 2 - 1
      if (channels === 1) data[i] = n
      else {
        // 早期反射稍晚于直达声，让钢琴击键和鼓点保持清晰。
        low = low * 0.59 + n * 0.41
        data[i] = low * Math.min(1, i / (ctx.sampleRate * 0.023)) * (1 - i / data.length) ** 3
      }
    }
  }
  return buffer
}

// 两类音源共用设备兼容逻辑。心跳直接接入输出端，无需请求或解码乐器库。
export function openContext(): AudioContext | null {
  let ctx: AudioContext | undefined
  try {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    ctx = new Ctor()
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
    return ctx
  } catch {
    if (ctx) releaseContext(ctx)
    return null
  }
}

export function releaseContext(ctx: AudioContext) {
  try { void ctx.close().catch(() => {}) } catch { /* 音频设备可能已断开 */ }
}

function fade(node: GainNode, now: number, seconds: number) {
  const gain = node.gain
  const current = gain.value
  gain.cancelScheduledValues(now)
  gain.setValueAtTime(current, now)
  gain.linearRampToValueAtTime(0, now + seconds)
}

export function createStudio(level: number): Studio | null {
  const ctx = openContext()
  if (!ctx) return null
  try {
    loadInstruments(ctx)
    const master = ctx.createGain()
    master.gain.value = level
    master.connect(ctx.destination)

    let output: AudioNode = master
    if (ctx.createDynamicsCompressor) {
      const comp = ctx.createDynamicsCompressor()
      comp.threshold.value = -14
      comp.knee.value = 12
      comp.ratio.value = 3.5
      comp.attack.value = 0.006
      comp.release.value = 0.20
      comp.connect(master)
      output = comp
    }
    // 切除场馆低音箱上易堆积的超低频。
    const input = ctx.createBiquadFilter()
    input.type = 'highpass'
    input.frequency.value = 36
    input.Q.value = -2
    input.connect(output)
    let room: AudioNode | null = null
    if (ctx.createConvolver) {
      const tail = ctx.createConvolver()
      tail.buffer = noiseBuffer(ctx, 2, 2.4)
      const air = ctx.createBiquadFilter()
      air.type = 'lowpass'
      air.frequency.value = 5200
      tail.connect(air)
      air.connect(input)
      room = tail
    }

    return {
      ctx, input, room, noise: noiseBuffer(ctx, 1, 0.6),
      pending: () => !samples && !!loading,
      close() {
        try {
          fade(master, ctx.currentTime, 0.045)
          window.setTimeout(() => releaseContext(ctx), 80)
        } catch { releaseContext(ctx) }
      },
    }
  } catch {
    releaseContext(ctx)
    return null
  }
}

// 每一段有自己的干声与混响入口。切换时连同已排程、尚未响起的音符一起淡出。
export function layer(studio: Studio, roomLevel: number): Layer {
  const { ctx, noise } = studio
  const output = ctx.createGain()
  output.connect(studio.input)
  let room: GainNode | null = null
  if (studio.room && roomLevel > 0) {
    room = ctx.createGain()
    room.gain.value = roomLevel
    room.connect(studio.room)
  }
  return { ctx, output, room, noise }
}

export function retire(track: Layer, seconds = 0.12) {
  fade(track.output, track.ctx.currentTime, seconds)
  if (track.room) fade(track.room, track.ctx.currentTime, seconds)
}

function route(track: Layer, env: GainNode, pan: number, wet: boolean) {
  const { ctx, output, room } = track
  let voice: AudioNode = env
  if (pan && ctx.createStereoPanner) {
    const panner = ctx.createStereoPanner()
    panner.pan.value = pan
    env.connect(panner)
    voice = panner
  }
  voice.connect(output)
  if (wet && room) voice.connect(room)
}

function envelope(ctx: AudioContext, time: number, attack: number, gain: number, hold: number, tail: number) {
  const env = ctx.createGain()
  env.gain.setValueAtTime(0, time)
  env.gain.linearRampToValueAtTime(gain, time + attack)
  env.gain.setValueAtTime(gain, time + Math.max(attack, hold))
  env.gain.exponentialRampToValueAtTime(0.0001, time + Math.max(attack, hold) + tail)
  return env
}

function oscillator(ctx: AudioContext, dest: AudioNode, time: number, hz: number, duration: number, wave: OscillatorType = 'sine') {
  const osc = ctx.createOscillator()
  osc.type = wave
  osc.frequency.value = hz
  osc.connect(dest)
  osc.start(time)
  osc.stop(time + duration + 0.01)
  return osc
}

// 声学乐器缺失时也走电钢琴或柔和铺底，截止时间由包络控制，绝不等待下载。
export function note(
  track: Layer, instrument: Instrument, time: number, midi: number, hold: number, gain: number, pan = 0,
) {
  const { ctx } = track
  const t = Math.max(time, ctx.currentTime + 0.002)
  const sustained = instrument === 'strings' || instrument === 'horn' || instrument === 'flute' || instrument === 'pad'
  if (samples && instrument !== 'keys' && instrument !== 'bass' && instrument !== 'pad') {
    const bank = SAMPLES[instrument]
    let index = 0
    for (let i = 1; i < bank.roots.length; i++) {
      if (Math.abs(midi - bank.roots[i]) < Math.abs(midi - bank.roots[index])) index = i
    }
    const rate = 2 ** ((midi - bank.roots[index]) / 12)
    const src = ctx.createBufferSource()
    src.buffer = samples
    src.playbackRate.value = rate
    const attack = instrument === 'strings' ? 0.14 : sustained ? 0.036 : 0.002
    const tail = sustained ? 0.52 : instrument === 'short' ? 0.15 : 0.65
    const env = envelope(ctx, t, attack, gain, hold, tail)
    route(track, env, pan, instrument !== 'drum')
    src.connect(env)
    // 第三个参数按原始录音的秒数截取，移调也不会串入相邻音符。
    src.start(t, bank.offset + index * bank.length, Math.min(bank.length - 0.015, (hold + tail + 0.01) * rate))
    return
  }

  // 未加载到录音时，打击乐仍保持无固定调性；替代声部按实测响度留出余量。
  if (instrument === 'cymbal') return beat(track, 'air', t, gain * 0.32, pan)
  if (instrument === 'drum') return beat(track, 'low', t, gain * 0.36, pan)
  const f = 440 * 2 ** ((midi - 69) / 12)
  const bass = instrument === 'bass'
  if (instrument in SAMPLES) gain *= 0.67
  const release = sustained ? 0.68 : bass ? 0.18 : 0.46
  const env = envelope(ctx, t, sustained ? 0.11 : 0.006, gain * (bass ? 0.42 : 0.27), hold, release)
  route(track, env, pan, !bass)
  const length = hold + release
  const strike = !bass && !sustained ? ctx.createGain() : null
  if (strike) {
    strike.gain.setValueAtTime(1, t)
    strike.gain.exponentialRampToValueAtTime(0.12, t + Math.min(1.4, length))
    strike.connect(env)
  }
  const tone = oscillator(ctx, strike ?? env, t, f, length, sustained ? 'triangle' : 'sine')
  const accent = ctx.createGain()
  // 电钢的敲击泛音先退，保留柔和的基音。低音加一层二次谐波供小音箱辨认。
  accent.gain.setValueAtTime(bass ? 0.48 : sustained ? 0.24 : f * 1.05, t)
  accent.gain.exponentialRampToValueAtTime(bass ? 0.24 : sustained ? 0.16 : 0.05, t + (sustained ? length : 0.28))
  if (strike) accent.connect(tone.frequency)
  else accent.connect(env)
  oscillator(ctx, accent, t, f * (sustained ? 1.004 : 2), length)
}

// 倒数采用固定的短促击音，即使第一拍的乐器还没解码，字幕也有清晰的起音。
export function signal(track: Layer, t: number, midi: number, level: number) {
  const { ctx } = track
  const hz = 440 * 2 ** ((midi - 69) / 12)
  for (const [ratio, gain, tail] of [[1, 1, 0.52], [2, 0.45, 0.29], [3.01, 0.21, 0.14]]) {
    const env = envelope(ctx, t, 0.003, level * gain, 0.055, tail)
    route(track, env, 0, true)
    oscillator(ctx, env, t, hz * ratio, 0.06 + tail)
  }
}

// 把短噪声从低频扫到高频，在下一次重拍前收掉。
export function swell(track: Layer, t: number, duration: number, level: number) {
  const { ctx } = track
  const end = t + duration
  const env = envelope(ctx, t, duration * 0.88, level, duration * 0.88, duration * 0.12)
  route(track, env, 0, false)
  const pass = ctx.createBiquadFilter()
  pass.type = 'bandpass'
  pass.frequency.setValueAtTime(360, t)
  pass.frequency.exponentialRampToValueAtTime(4600, end)
  pass.Q.value = 0.8
  pass.connect(env)
  const source = ctx.createBufferSource()
  source.buffer = track.noise
  source.connect(pass)
  source.start(t)
  source.stop(end)
}

export function beat(track: Layer, kind: 'kick' | 'low' | 'rim' | 'snare' | 'hat' | 'air', time: number, level: number, pan = 0) {
  const { ctx } = track
  const t = Math.max(ctx.currentTime + 0.002, time)
  if (kind === 'kick' || kind === 'low') {
    const kick = kind === 'kick'
    const env = envelope(ctx, t, 0.003, level, 0.034, kick ? 0.34 : 0.54)
    route(track, env, pan, false)
    const osc = oscillator(ctx, env, t, 110, kick ? 0.39 : 0.59, kick ? 'sine' : 'triangle')
    osc.frequency.setValueAtTime(kick ? 163 : 108, t)
    osc.frequency.exponentialRampToValueAtTime(kick ? 65 : 83, t + 0.034)
    osc.frequency.exponentialRampToValueAtTime(kick ? 47 : 61, t + 0.20)
    return
  }
  if (kind === 'snare' || kind === 'rim') {
    const rim = kind === 'rim'
    const body = envelope(ctx, t, 0.002, level * (rim ? 0.26 : 0.35), 0.006, 0.16)
    route(track, body, pan, true)
    const tap = oscillator(ctx, body, t, rim ? 610 : 212, 0.18)
    tap.frequency.setTargetAtTime(rim ? 460 : 156, t, 0.018)
  }
  const air = kind === 'air'
  const env = envelope(ctx, t, air ? 0.36 : 0.003, level, air ? 0.36 : 0.012, air ? 0.29 : kind === 'snare' ? 0.28 : 0.105)
  route(track, env, pan, kind !== 'hat')
  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = kind === 'hat' ? 7800 : air ? 1140 : kind === 'rim' ? 1400 : 2200
  filter.Q.value = air ? 0.5 : 1.1
  filter.connect(env)
  const source = ctx.createBufferSource()
  source.buffer = track.noise
  source.connect(filter)
  source.start(t, air ? 0 : 0.12 + pan * 0.1)
  source.stop(t + (air ? 0.6 : 0.32))
}

// 制作有明确方向的滑音和气流。两者走干声，倒数收住时不留下长混响。
function arc(track: Layer, t: number, duration: number, level: number, pan: number, attack: number) {
  const env = track.ctx.createGain()
  env.gain.setValueAtTime(0, t)
  env.gain.linearRampToValueAtTime(level, t + Math.min(duration * 0.96, attack))
  env.gain.linearRampToValueAtTime(0, t + duration)
  route(track, env, pan, false)
  return env
}

export function glide(
  track: Layer, t: number, fromHz: number, toHz: number, duration: number, level: number,
  pan = 0, wave: OscillatorType = 'sine', attack = 0.007,
) {
  const env = arc(track, t, duration, level, pan, attack)
  const tone = oscillator(track.ctx, env, t, fromHz, duration, wave)
  tone.frequency.setValueAtTime(fromHz, t)
  tone.frequency.exponentialRampToValueAtTime(toHz, t + duration)
}

export function sweep(
  track: Layer, t: number, fromHz: number, toHz: number, duration: number, level: number,
  pan = 0, attackRatio = 0.7, q = 1,
) {
  const band = track.ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.Q.value = q
  band.frequency.setValueAtTime(fromHz, t)
  band.frequency.exponentialRampToValueAtTime(toHz, t + duration)
  band.connect(arc(track, t, duration, level, pan, duration * attackRatio))
  const noise = track.ctx.createBufferSource()
  noise.buffer = track.noise
  noise.loop = true
  noise.connect(band)
  noise.start(t, 0.18 + 0.13 * pan)
  noise.stop(t + duration)
}

// Web Audio 共享合成原语：提供母线效果（算法立体声混响、乒乓延迟、噪声缓存）
// 与常用舞台乐器发声函数，供内置动态背景音乐与抽奖音效共用，零外部音频文件。

export interface AudioBusSends {
  reverb?: AudioNode | null
  delay?: AudioNode | null
}

export interface NoiseBank {
  white: AudioBuffer
  pink: AudioBuffer
}

export type DrumType = 'kick' | 'heartbeat' | 'taiko' | 'rim' | 'snare' | 'clap' | 'hatClosed' | 'hatOpen' | 'woodblock' | 'crash'

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12)
}

// 统一创建兼容 Safari 的 AudioContext，失败返回 null
export function createAudioContext(): AudioContext | null {
  try {
    const Ctor = window.AudioContext
      || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    return new Ctor()
  } catch {
    return null
  }
}

// 算法生成温暖立体声音乐厅混响脉冲响应（无需外部 IR 文件）
export function createStereoReverbIR(ctx: BaseAudioContext, seconds = 2.0, decay = 2.8): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds))
  const buf = ctx.createBuffer(2, len, ctx.sampleRate)
  const preDelaySamples = Math.floor(ctx.sampleRate * 0.016)
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch)
    let lp = 0
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, decay)
      const pre = preDelaySamples > 0 && i < preDelaySamples ? i / preDelaySamples : 1
      const n = Math.random() * 2 - 1
      lp = lp * 0.45 + n * 0.55
      data[i] = lp * env * pre * 0.62
    }
  }
  return buf
}

// 预生成白噪与粉红噪缓冲区，避免逐音符分配导致 GC 抖动
export function createNoiseBank(ctx: BaseAudioContext, seconds = 1.6): NoiseBank {
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds))
  const white = ctx.createBuffer(1, len, ctx.sampleRate)
  const pink = ctx.createBuffer(1, len, ctx.sampleRate)
  const wData = white.getChannelData(0)
  const pData = pink.getChannelData(0)
  let b0 = 0
  let b1 = 0
  let b2 = 0
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1
    wData[i] = w
    b0 = 0.997 * b0 + w * 0.029
    b1 = 0.985 * b1 + w * 0.032
    b2 = 0.950 * b2 + w * 0.048
    pData[i] = (b0 + b1 + b2 + w * 0.18) * 1.4
  }
  return { white, pink }
}

function safeTime(ctx: BaseAudioContext, time: number): number {
  return Math.max(ctx.currentTime + 0.005, time)
}

function createPannerOrPass(ctx: BaseAudioContext, pan: number): AudioNode {
  if (typeof ctx.createStereoPanner === 'function') {
    const p = ctx.createStereoPanner()
    p.pan.value = Math.max(-1, Math.min(1, pan))
    return p
  }
  return ctx.createGain()
}

function connectSend(ctx: BaseAudioContext, from: AudioNode, to: AudioNode | null | undefined, amount: number): void {
  if (!to || amount <= 0) return
  const g = ctx.createGain()
  g.gain.value = amount
  from.connect(g)
  g.connect(to)
}

// 宽广模拟和弦铺底（双失谐振荡器 + 动态低通包络）
export function playPad(
  ctx: BaseAudioContext,
  dest: AudioNode,
  sends: AudioBusSends,
  time: number,
  midiNotes: readonly number[],
  dur: number,
  opts: { gain?: number; cutoff?: number; detune?: number; attack?: number; wave?: OscillatorType; reverbAmt?: number } = {},
): void {
  const { gain = 0.13, cutoff = 1600, detune = 9, attack = 0.16, wave = 'sawtooth', reverbAmt = 0.42 } = opts
  const t = safeTime(ctx, time)
  const filt = ctx.createBiquadFilter()
  filt.type = 'lowpass'
  filt.Q.value = 1.2
  filt.frequency.setValueAtTime(Math.max(220, cutoff * 0.65), t)
  filt.frequency.linearRampToValueAtTime(cutoff, t + Math.min(dur * 0.45, 0.5))
  filt.frequency.exponentialRampToValueAtTime(Math.max(220, cutoff * 0.72), t + dur)

  const env = ctx.createGain()
  env.gain.setValueAtTime(0.0001, t)
  env.gain.linearRampToValueAtTime(gain, t + attack)
  env.gain.setValueAtTime(gain * 0.88, t + Math.max(attack + 0.02, dur - 0.18))
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.12)

  filt.connect(env)
  env.connect(dest)
  connectSend(ctx, env, sends.reverb, reverbAmt)

  const perVoice = 1 / Math.sqrt(Math.max(1, midiNotes.length * 2))
  for (const m of midiNotes) {
    const f = midiToFreq(m)
    for (const d of [-detune, detune]) {
      const osc = ctx.createOscillator()
      const vg = ctx.createGain()
      vg.gain.value = perVoice
      osc.type = wave
      osc.frequency.setValueAtTime(f, t)
      osc.detune.setValueAtTime(d, t)
      osc.connect(vg)
      vg.connect(filt)
      osc.start(t)
      osc.stop(t + dur + 0.16)
    }
  }
}

// 模拟脉冲低音（锯齿滤波冲击 + 纯净正弦低频根基）
export function playBass(
  ctx: BaseAudioContext,
  dest: AudioNode,
  time: number,
  midi: number,
  dur: number,
  opts: { gain?: number; cutoff?: number; sub?: number; wave?: OscillatorType; reso?: number } = {},
): void {
  const { gain = 0.26, cutoff = 1150, sub = 0.58, wave = 'sawtooth', reso = 3.2 } = opts
  const t = safeTime(ctx, time)
  const f = midiToFreq(midi)

  const filt = ctx.createBiquadFilter()
  filt.type = 'lowpass'
  filt.Q.value = reso
  filt.frequency.setValueAtTime(Math.min(4800, cutoff * 2.3), t)
  filt.frequency.exponentialRampToValueAtTime(Math.max(110, cutoff * 0.36), t + Math.min(dur, 0.24))

  const env = ctx.createGain()
  env.gain.setValueAtTime(0.0001, t)
  env.gain.linearRampToValueAtTime(gain, t + 0.009)
  env.gain.exponentialRampToValueAtTime(Math.max(0.0001, gain * 0.44), t + dur * 0.72)
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.04)

  const osc1 = ctx.createOscillator()
  osc1.type = wave
  osc1.frequency.setValueAtTime(f, t)
  osc1.connect(filt)
  filt.connect(env)

  const oscSub = ctx.createOscillator()
  const subG = ctx.createGain()
  subG.gain.value = sub
  oscSub.type = 'sine'
  oscSub.frequency.setValueAtTime(f, t)
  oscSub.connect(subG)
  subG.connect(env)

  env.connect(dest)
  osc1.start(t)
  oscSub.start(t)
  osc1.stop(t + dur + 0.06)
  oscSub.stop(t + dur + 0.06)
}

// 清脆 FM 拨弦/晶体/电钢泛音单音
export function playFMPluck(
  ctx: BaseAudioContext,
  dest: AudioNode,
  sends: AudioBusSends,
  time: number,
  midi: number,
  dur: number,
  opts: { gain?: number; modRatio?: number; modIndex?: number; pan?: number; delayAmt?: number; reverbAmt?: number } = {},
): void {
  const { gain = 0.18, modRatio = 2, modIndex = 2.4, pan = 0, delayAmt = 0.22, reverbAmt = 0.30 } = opts
  const t = safeTime(ctx, time)
  const f = midiToFreq(midi)

  const carrier = ctx.createOscillator()
  const mod = ctx.createOscillator()
  const modGain = ctx.createGain()
  const env = ctx.createGain()
  const panner = createPannerOrPass(ctx, pan)

  carrier.type = 'sine'
  carrier.frequency.setValueAtTime(f, t)
  mod.type = 'sine'
  mod.frequency.setValueAtTime(f * modRatio, t)

  modGain.gain.setValueAtTime(f * modIndex, t)
  modGain.gain.exponentialRampToValueAtTime(Math.max(0.1, f * 0.04), t + Math.min(dur * 0.65, 0.28))

  env.gain.setValueAtTime(0.0001, t)
  env.gain.linearRampToValueAtTime(gain, t + 0.006)
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur)

  mod.connect(modGain)
  modGain.connect(carrier.frequency)
  carrier.connect(env)
  env.connect(panner)
  panner.connect(dest)

  connectSend(ctx, panner, sends.delay, delayAmt)
  connectSend(ctx, panner, sends.reverb, reverbAmt)

  carrier.start(t)
  mod.start(t)
  carrier.stop(t + dur + 0.04)
  mod.stop(t + dur + 0.04)
}

// 温暖 Rhodes 质感电钢琴和弦（微错峰琶音击键）
export function playEPianoChord(
  ctx: BaseAudioContext,
  dest: AudioNode,
  sends: AudioBusSends,
  time: number,
  midiNotes: readonly number[],
  dur: number,
  opts: { gain?: number; pan?: number; reverbAmt?: number } = {},
): void {
  const { gain = 0.16, pan = -0.16, reverbAmt = 0.28 } = opts
  const per = gain / Math.sqrt(Math.max(1, midiNotes.length))
  midiNotes.forEach((m, idx) => {
    playFMPluck(ctx, dest, sends, time + idx * 0.012, m, dur, {
      gain: per,
      modRatio: 2.0,
      modIndex: 1.35,
      pan: pan + (idx - midiNotes.length / 2) * 0.07,
      delayAmt: 0.12,
      reverbAmt,
    })
  })
}

// 古筝/琵琶拨弦质感合成：亮泽弦体 + 拨片瞬态脆响 + 可选左手滑音（按音/倚音）
export function playGuzheng(
  ctx: BaseAudioContext,
  dest: AudioNode,
  sends: AudioBusSends,
  noise: NoiseBank,
  time: number,
  midi: number,
  dur: number,
  opts: { gain?: number; pan?: number; delayAmt?: number; reverbAmt?: number; slideFromMidi?: number; bright?: number } = {},
): void {
  const { gain = 0.20, pan = 0, delayAmt = 0.24, reverbAmt = 0.38, slideFromMidi, bright = 1.0 } = opts
  const t = safeTime(ctx, time)
  const f = midiToFreq(midi)
  const startF = slideFromMidi !== undefined ? midiToFreq(slideFromMidi) : f * 1.016
  const slideDur = slideFromMidi !== undefined ? 0.055 : 0.022

  const osc1 = ctx.createOscillator()
  const osc2 = ctx.createOscillator()
  const osc3 = ctx.createOscillator()
  osc1.type = 'sawtooth'
  osc2.type = 'triangle'
  osc3.type = 'sine'

  osc1.frequency.setValueAtTime(startF, t)
  osc1.frequency.exponentialRampToValueAtTime(f, t + slideDur)
  osc2.frequency.setValueAtTime(startF * 2, t)
  osc2.frequency.exponentialRampToValueAtTime(f * 2, t + slideDur)
  osc3.frequency.setValueAtTime(f, t)

  const g2 = ctx.createGain()
  g2.gain.value = 0.34
  const g3 = ctx.createGain()
  g3.gain.value = 0.42

  const filt = ctx.createBiquadFilter()
  filt.type = 'lowpass'
  filt.Q.value = 2.6
  filt.frequency.setValueAtTime(Math.min(8200, f * 9.5 * bright), t)
  filt.frequency.exponentialRampToValueAtTime(Math.max(460, f * 1.85), t + Math.min(dur, 0.46))

  const env = ctx.createGain()
  env.gain.setValueAtTime(0.0001, t)
  env.gain.linearRampToValueAtTime(gain, t + 0.004)
  env.gain.exponentialRampToValueAtTime(Math.max(0.0001, gain * 0.26), t + Math.min(dur * 0.5, 0.28))
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur)

  const panner = createPannerOrPass(ctx, pan)

  osc1.connect(filt)
  osc2.connect(g2)
  g2.connect(filt)
  osc3.connect(g3)
  g3.connect(filt)
  filt.connect(env)

  // 轻微拨片触弦瞬态噪点，让古筝/琵琶起音更真实立体
  const pluckSrc = ctx.createBufferSource()
  pluckSrc.buffer = noise.white
  const pluckBp = ctx.createBiquadFilter()
  pluckBp.type = 'bandpass'
  pluckBp.frequency.value = Math.min(6200, f * 4.5)
  pluckBp.Q.value = 2.4
  const pluckG = ctx.createGain()
  pluckG.gain.setValueAtTime(gain * 0.26, t)
  pluckG.gain.exponentialRampToValueAtTime(0.0001, t + 0.016)
  pluckSrc.connect(pluckBp)
  pluckBp.connect(pluckG)
  pluckG.connect(panner)

  env.connect(panner)
  panner.connect(dest)
  connectSend(ctx, panner, sends.delay, delayAmt)
  connectSend(ctx, panner, sends.reverb, reverbAmt)

  osc1.start(t)
  osc2.start(t)
  osc3.start(t)
  pluckSrc.start(t)
  osc1.stop(t + dur + 0.05)
  osc2.stop(t + dur + 0.05)
  osc3.stop(t + dur + 0.05)
  pluckSrc.stop(t + 0.025)
}

// 温暖竹笛/箫主奏音色：基频正弦 + 柔润泛音 + 轻气声层 + 延迟颤音 + 可选倚音滑入
export function playDizi(
  ctx: BaseAudioContext,
  dest: AudioNode,
  sends: AudioBusSends,
  noise: NoiseBank,
  time: number,
  midi: number,
  dur: number,
  opts: { gain?: number; pan?: number; delayAmt?: number; reverbAmt?: number; graceFromMidi?: number } = {},
): void {
  const { gain = 0.15, pan = 0.12, delayAmt = 0.28, reverbAmt = 0.46, graceFromMidi } = opts
  const t = safeTime(ctx, time)
  const f = midiToFreq(midi)
  const startF = graceFromMidi !== undefined ? midiToFreq(graceFromMidi) : f * 0.992
  const slideDur = graceFromMidi !== undefined ? 0.055 : 0.025

  const osc1 = ctx.createOscillator()
  const osc2 = ctx.createOscillator()
  osc1.type = 'sine'
  osc2.type = 'triangle'
  osc1.frequency.setValueAtTime(startF, t)
  osc1.frequency.exponentialRampToValueAtTime(f, t + slideDur)
  osc2.frequency.setValueAtTime(startF * 2, t)
  osc2.frequency.exponentialRampToValueAtTime(f * 2, t + slideDur)

  if (dur > 0.26) {
    const lfo = ctx.createOscillator()
    const lfoG = ctx.createGain()
    lfo.frequency.value = 5.4
    lfoG.gain.setValueAtTime(0.0001, t + 0.06)
    lfoG.gain.linearRampToValueAtTime(f * 0.011, t + Math.min(dur * 0.55, 0.24))
    lfo.connect(lfoG)
    lfoG.connect(osc1.frequency)
    lfoG.connect(osc2.frequency)
    lfo.start(t + 0.06)
    lfo.stop(t + dur + 0.08)
  }

  const g2 = ctx.createGain()
  g2.gain.value = 0.22

  const bodyFilt = ctx.createBiquadFilter()
  bodyFilt.type = 'lowpass'
  bodyFilt.frequency.value = Math.min(4200, f * 3.4)

  const env = ctx.createGain()
  env.gain.setValueAtTime(0.0001, t)
  env.gain.linearRampToValueAtTime(gain, t + 0.045)
  env.gain.setValueAtTime(gain * 0.88, t + Math.max(0.06, dur - 0.09))
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.08)

  // 轻柔竹笛吹口气声（低音量窄带过滤，增添人声呼吸感）
  const breath = ctx.createBufferSource()
  breath.buffer = noise.pink
  const breathBp = ctx.createBiquadFilter()
  breathBp.type = 'bandpass'
  breathBp.frequency.value = Math.min(4400, f * 2.1)
  breathBp.Q.value = 3.6
  const breathG = ctx.createGain()
  breathG.gain.setValueAtTime(0.0001, t)
  breathG.gain.linearRampToValueAtTime(gain * 0.16, t + 0.03)
  breathG.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(dur, 0.22))

  const panner = createPannerOrPass(ctx, pan)

  osc1.connect(bodyFilt)
  osc2.connect(g2)
  g2.connect(bodyFilt)
  bodyFilt.connect(env)
  env.connect(panner)
  breath.connect(breathBp)
  breathBp.connect(breathG)
  breathG.connect(panner)

  panner.connect(dest)
  connectSend(ctx, panner, sends.delay, delayAmt)
  connectSend(ctx, panner, sends.reverb, reverbAmt)

  osc1.start(t)
  osc2.start(t)
  breath.start(t)
  osc1.stop(t + dur + 0.10)
  osc2.stop(t + dur + 0.10)
  breath.stop(t + Math.min(dur + 0.05, 0.30))
}

// 辉煌铜管号角齐奏和弦
export function playBrass(
  ctx: BaseAudioContext,
  dest: AudioNode,
  sends: AudioBusSends,
  time: number,
  midiNotes: readonly number[],
  dur: number,
  opts: { gain?: number; brightness?: number; attack?: number; reverbAmt?: number } = {},
): void {
  const { gain = 0.22, brightness = 3400, attack = 0.05, reverbAmt = 0.42 } = opts
  const t = safeTime(ctx, time)
  const filt = ctx.createBiquadFilter()
  filt.type = 'lowpass'
  filt.Q.value = 1.8
  filt.frequency.setValueAtTime(420, t)
  filt.frequency.exponentialRampToValueAtTime(brightness, t + attack + 0.03)
  filt.frequency.exponentialRampToValueAtTime(Math.max(700, brightness * 0.48), t + dur)

  const env = ctx.createGain()
  env.gain.setValueAtTime(0.0001, t)
  env.gain.linearRampToValueAtTime(gain, t + attack)
  env.gain.setValueAtTime(gain * 0.84, t + Math.max(attack + 0.02, dur - 0.10))
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.14)

  filt.connect(env)
  env.connect(dest)
  connectSend(ctx, env, sends.reverb, reverbAmt)

  const per = 1 / Math.sqrt(Math.max(1, midiNotes.length * 2))
  for (const m of midiNotes) {
    const f = midiToFreq(m)
    for (const d of [-7, 7]) {
      const osc = ctx.createOscillator()
      const vg = ctx.createGain()
      vg.gain.value = per
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(f, t)
      osc.detune.setValueAtTime(d, t)
      osc.connect(vg)
      vg.connect(filt)
      osc.start(t)
      osc.stop(t + dur + 0.18)
    }
  }
}

// 合成主奏旋律音色
export function playLead(
  ctx: BaseAudioContext,
  dest: AudioNode,
  sends: AudioBusSends,
  time: number,
  midi: number,
  dur: number,
  opts: { gain?: number; wave?: OscillatorType; cutoff?: number; pan?: number; delayAmt?: number; reverbAmt?: number; vibrato?: number } = {},
): void {
  const { gain = 0.15, wave = 'sawtooth', cutoff = 3200, pan = 0.1, delayAmt = 0.30, reverbAmt = 0.34, vibrato = 0 } = opts
  const t = safeTime(ctx, time)
  const f = midiToFreq(midi)

  const osc1 = ctx.createOscillator()
  const osc2 = ctx.createOscillator()
  osc1.type = wave
  osc2.type = 'triangle'
  osc1.frequency.setValueAtTime(f, t)
  osc2.frequency.setValueAtTime(f, t)
  osc1.detune.setValueAtTime(-5, t)
  osc2.detune.setValueAtTime(5, t)

  if (vibrato > 0 && dur > 0.25) {
    const lfo = ctx.createOscillator()
    const lfoG = ctx.createGain()
    lfo.frequency.value = 5.4
    lfoG.gain.value = vibrato
    lfo.connect(lfoG)
    lfoG.connect(osc1.frequency)
    lfoG.connect(osc2.frequency)
    lfo.start(t + 0.08)
    lfo.stop(t + dur + 0.08)
  }

  const filt = ctx.createBiquadFilter()
  filt.type = 'lowpass'
  filt.Q.value = 1.6
  filt.frequency.setValueAtTime(Math.min(6000, cutoff * 1.45), t)
  filt.frequency.exponentialRampToValueAtTime(cutoff, t + 0.09)

  const env = ctx.createGain()
  env.gain.setValueAtTime(0.0001, t)
  env.gain.linearRampToValueAtTime(gain, t + 0.018)
  env.gain.setValueAtTime(gain * 0.80, t + Math.max(0.03, dur * 0.72))
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.06)

  const panner = createPannerOrPass(ctx, pan)
  osc1.connect(filt)
  osc2.connect(filt)
  filt.connect(env)
  env.connect(panner)
  panner.connect(dest)
  connectSend(ctx, panner, sends.delay, delayAmt)
  connectSend(ctx, panner, sends.reverb, reverbAmt)

  osc1.start(t)
  osc2.start(t)
  osc1.stop(t + dur + 0.08)
  osc2.stop(t + dur + 0.08)
}

// 打击乐与节奏鼓组（底鼓、心跳鼓、中国堂鼓、鼓边、军鼓、拍手、踩镲、木鱼、吊镲）
export function playDrum(
  ctx: BaseAudioContext,
  dest: AudioNode,
  sends: AudioBusSends,
  noise: NoiseBank,
  time: number,
  type: DrumType,
  gain = 0.34,
  opts: { pitch?: number } = {},
): void {
  const { pitch = 1 } = opts
  const t = safeTime(ctx, time)

  if (type === 'kick' || type === 'heartbeat') {
    const osc = ctx.createOscillator()
    const env = ctx.createGain()
    osc.type = 'sine'
    const startF = (type === 'heartbeat' ? 98 : 158) * pitch
    const endF = (type === 'heartbeat' ? 36 : 45) * pitch
    const dur = type === 'heartbeat' ? 0.34 : 0.24
    osc.frequency.setValueAtTime(startF, t)
    osc.frequency.exponentialRampToValueAtTime(endF, t + 0.055)
    env.gain.setValueAtTime(0.0001, t)
    env.gain.linearRampToValueAtTime(gain, t + 0.004)
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(env)
    env.connect(dest)
    osc.start(t)
    osc.stop(t + dur + 0.02)

    if (type === 'kick') {
      const click = ctx.createOscillator()
      const cg = ctx.createGain()
      click.type = 'triangle'
      click.frequency.setValueAtTime(900, t)
      click.frequency.exponentialRampToValueAtTime(140, t + 0.015)
      cg.gain.setValueAtTime(gain * 0.35, t)
      cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.018)
      click.connect(cg)
      cg.connect(dest)
      click.start(t)
      click.stop(t + 0.022)
    }
    return
  }

  if (type === 'taiko') {
    const osc = ctx.createOscillator()
    const env = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(128 * pitch, t)
    osc.frequency.exponentialRampToValueAtTime(48 * pitch, t + 0.14)
    env.gain.setValueAtTime(0.0001, t)
    env.gain.linearRampToValueAtTime(gain, t + 0.006)
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.48)
    osc.connect(env)
    env.connect(dest)
    connectSend(ctx, env, sends.reverb, 0.26)
    osc.start(t)
    osc.stop(t + 0.50)

    const src = ctx.createBufferSource()
    src.buffer = noise.pink
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 440 * pitch
    bp.Q.value = 1.4
    const ng = ctx.createGain()
    ng.gain.setValueAtTime(gain * 0.44, t)
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.09)
    src.connect(bp)
    bp.connect(ng)
    ng.connect(dest)
    src.start(t)
    src.stop(t + 0.11)
    return
  }

  if (type === 'rim') {
    const osc = ctx.createOscillator()
    const env = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(1180 * pitch, t)
    osc.frequency.exponentialRampToValueAtTime(520 * pitch, t + 0.018)
    env.gain.setValueAtTime(0.0001, t)
    env.gain.linearRampToValueAtTime(gain * 0.52, t + 0.002)
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.042)
    osc.connect(env)
    env.connect(dest)
    connectSend(ctx, env, sends.reverb, 0.18)
    osc.start(t)
    osc.stop(t + 0.05)
    return
  }

  if (type === 'snare') {
    const src = ctx.createBufferSource()
    src.buffer = noise.white
    const hp = ctx.createBiquadFilter()
    hp.type = 'bandpass'
    hp.frequency.value = 2400
    hp.Q.value = 0.85
    const ng = ctx.createGain()
    ng.gain.setValueAtTime(gain * 0.72, t)
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.17)
    src.connect(hp)
    hp.connect(ng)
    ng.connect(dest)
    connectSend(ctx, ng, sends.reverb, 0.25)
    src.start(t)
    src.stop(t + 0.20)

    const osc = ctx.createOscillator()
    const og = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(210, t)
    osc.frequency.exponentialRampToValueAtTime(118, t + 0.06)
    og.gain.setValueAtTime(gain * 0.55, t)
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.09)
    osc.connect(og)
    og.connect(dest)
    osc.start(t)
    osc.stop(t + 0.11)
    return
  }

  if (type === 'clap') {
    ;[0, 0.011, 0.022].forEach((off, idx) => {
      const src = ctx.createBufferSource()
      src.buffer = noise.white
      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value = 1450
      bp.Q.value = 1.6
      const ng = ctx.createGain()
      const d = idx === 2 ? 0.15 : 0.032
      ng.gain.setValueAtTime(gain * 0.52, t + off)
      ng.gain.exponentialRampToValueAtTime(0.0001, t + off + d)
      src.connect(bp)
      bp.connect(ng)
      ng.connect(dest)
      if (idx === 2) connectSend(ctx, ng, sends.reverb, 0.30)
      src.start(t + off)
      src.stop(t + off + d + 0.02)
    })
    return
  }

  if (type === 'hatClosed' || type === 'hatOpen') {
    const src = ctx.createBufferSource()
    src.buffer = noise.white
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 7200
    const ng = ctx.createGain()
    const dur = type === 'hatOpen' ? 0.24 : 0.045
    ng.gain.setValueAtTime(gain * 0.36, t)
    ng.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(hp)
    hp.connect(ng)
    ng.connect(dest)
    src.start(t)
    src.stop(t + dur + 0.02)
    return
  }

  if (type === 'woodblock') {
    const osc = ctx.createOscillator()
    const env = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(860 * pitch, t)
    osc.frequency.exponentialRampToValueAtTime(640 * pitch, t + 0.02)
    env.gain.setValueAtTime(0.0001, t)
    env.gain.linearRampToValueAtTime(gain * 0.56, t + 0.002)
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.055)
    osc.connect(env)
    env.connect(dest)
    connectSend(ctx, env, sends.reverb, 0.18)
    osc.start(t)
    osc.stop(t + 0.07)
    return
  }

  // crash 吊镲 / 礼花尾韵
  const src = ctx.createBufferSource()
  src.buffer = noise.white
  const hp = ctx.createBiquadFilter()
  hp.type = 'highpass'
  hp.frequency.value = 3400
  const ng = ctx.createGain()
  ng.gain.setValueAtTime(0.0001, t)
  ng.gain.linearRampToValueAtTime(gain * 0.42, t + 0.015)
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 1.55)
  src.connect(hp)
  hp.connect(ng)
  ng.connect(dest)
  connectSend(ctx, ng, sends.reverb, 0.45)
  src.start(t)
  src.stop(t + 1.6)
}

// 阶段切入时的短促能量上扬扫频（滚动蓄力过渡）
export function playRiser(
  ctx: BaseAudioContext,
  dest: AudioNode,
  noise: NoiseBank,
  time: number,
  dur = 0.42,
  gain = 0.15,
): void {
  const t = safeTime(ctx, time)
  const src = ctx.createBufferSource()
  src.buffer = noise.white
  const bp = ctx.createBiquadFilter()
  bp.type = 'bandpass'
  bp.Q.value = 2.4
  bp.frequency.setValueAtTime(420, t)
  bp.frequency.exponentialRampToValueAtTime(3600, t + dur)
  const ng = ctx.createGain()
  ng.gain.setValueAtTime(0.0001, t)
  ng.gain.linearRampToValueAtTime(gain, t + dur * 0.8)
  ng.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.04)
  src.connect(bp)
  bp.connect(ng)
  ng.connect(dest)
  src.start(t)
  src.stop(t + dur + 0.08)
}

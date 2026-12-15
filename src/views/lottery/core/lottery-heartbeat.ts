import { HEARTBEAT_BEATS, heartbeatEcho, heartbeatInterval, STEP_MS } from './heartbeat-timing'

export type HeartbeatCue = 'idle' | 'prepare' | '3' | '2' | '1' | 'go' | 'spin' | 'brake' | 'win'

// 每个播放器只合成一次。固定噪声序列，让每次开场的心音、机械声和空间反射一致。
function makeBank(ctx: AudioContext) {
  const rate = ctx.sampleRate
  const { sin, exp } = Math
  const tau = Math.PI * 2
  let seed = 436
  function white() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2147483648 - 1
  }

  function make(seconds: number, sample: (time: number) => number, channels = 1) {
    const buffer = ctx.createBuffer(channels, Math.ceil(seconds * rate), rate)
    for (let k = 0; k < channels; k++) {
      const data = buffer.getChannelData(k)
      for (let i = 0; i < data.length; i++) data[i] = sample(i / rate)
    }
    return buffer
  }

  const noise = make(2.8, white, 2)
  let smooth = 0
  const tail = make(1.93, t => {
    smooth = 0.73 * smooth + 0.27 * white()
    return t < 0.025 ? 0 : smooth * Math.min(1, (t - 0.025) * 32) * exp(-3.75 * t)
  }, 2)

  function heartSound(decay: number, sub: number, fall: number, attack: number) {
    let press = 0
    return make(0.54, t => {
      press = press * 0.89 + white() * 0.11
      const cycle = tau * (sub * t + fall * (1 - exp(-t * 28)))
      const hit = 0.77 * sin(cycle) + 0.38 * sin(cycle * 1.88 + 0.18) + 0.1 * sin(3.16 * cycle) + press * 0.86
      return Math.tanh(hit * 1.47) * Math.min(1, t / attack) * exp(-t * decay)
    })
  }

  const lub = heartSound(14, 67, 0.61, 0.013)
  const dub = heartSound(19, 83, 0.42, 0.009)
  const slam = make(1.86, t => {
    const phase = tau * (45 * t + 3.2 * (1 - exp(-25 * t)) + 0.6 * (1 - exp(-370 * t)))
    const x = sin(phase) + 0.56 * sin(phase * 2.007 + 0.2) + 0.31 * sin(phase * 3.02) + 0.2 * sin(phase * 4.02 + 0.5)
    return Math.tanh(x * 1.8) * Math.min(1, t * 520) * exp(-4.8 * t)
  })
  const catchSound = make(0.13, t => {
    const phase = tau * (945 * t + 1.04 * (1 - exp(-430 * t)))
    const m = sin(phase) * exp(-93 * t) + 0.78 * sin(phase * 1.56) * exp(-173 * t) + 0.44 * sin(phase * 2.89) * exp(-237 * t)
    return (m * 0.58 + white() * 0.77 * exp(-232 * t)) * Math.min(1, t * 9800)
  })
  const clip = make(0.076, t => {
    const phase = tau * (720 * t + 0.46 * (1 - exp(-390 * t)))
    return Math.min(1, t * 7800) * (white() * 0.67 * exp(-300 * t) + 0.57 * sin(phase) * exp(-174 * t) + 0.34 * sin(phase * 2.83) * exp(-109 * t))
  })
  return { noise, tail, lub, dub, slam, catchSound, clip }
}

// 每条曲线按「相对秒数、目标值」交错排列。
type Curve = readonly number[]

function ramp(param: AudioParam, t: number, points: Curve, exponential = false) {
  param.setValueAtTime(points[1], t + points[0])
  for (let i = 2; i < points.length; i += 2) {
    if (exponential) param.exponentialRampToValueAtTime(Math.max(0.00001, points[i + 1]), t + points[i])
    else param.linearRampToValueAtTime(points[i + 1], t + points[i])
  }
}

function scaleCurve(points: Curve, scale: number) {
  return points.map((value, i) => i % 2 ? value * scale : value)
}

const LEVEL = 0.52
const ORBIT_SECONDS = 1.589

export function createHeartbeat(ctx: AudioContext, output: AudioNode) {
  const bank = makeBank(ctx)
  const { sin, exp, min, max } = Math
  let seed = 419
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }

  function wire<T extends AudioNode>(node: T, dest: AudioNode): T {
    node.connect(dest)
    return node
  }

  function gain(level: number, dest: AudioNode) {
    const node = wire(ctx.createGain(), dest)
    node.gain.value = level
    return node
  }

  function filter(mode: BiquadFilterType, hz: number, q: number, dest: AudioNode) {
    const node = wire(ctx.createBiquadFilter(), dest)
    node.type = mode
    node.frequency.value = hz
    node.Q.value = q
    return node
  }

  const out = gain(LEVEL, output)
  const master = wire(ctx.createDynamicsCompressor(), out)
  master.threshold.value = -14
  master.ratio.value = 4
  master.attack.value = 0.004
  master.release.value = 0.14
  master.knee.value = 10
  const dry = filter('highpass', 34, -3, master)
  const room = wire(ctx.createConvolver(), filter('lowpass', 5500, -3, dry))
  room.buffer = bank.tail

  let layer: GainNode | null = null
  let charge: GainNode | null = null
  let tension: GainNode | null = null
  let ducked = false
  let disposed = false
  let timer: number | undefined
  const sources = new Map<AudioScheduledSourceNode, number>()

  // 普通切换沿用混响尾音。并行声部让低频蓄势贯穿各个倒数数字。
  function start(t: number, fade: number, ambience: number, parallel = false) {
    window.clearTimeout(timer)
    if (layer && !parallel) {
      layer.gain.setValueAtTime(1, t)
      layer.gain.linearRampToValueAtTime(0, t + fade)
    }
    layer = gain(1, dry)
    layer.connect(gain(ambience, room))
    return layer
  }

  function envelope(t: number, shape: Curve, pan: number | Curve) {
    let bus: AudioNode = layer!
    if (pan && ctx.createStereoPanner) {
      const panner = wire(ctx.createStereoPanner(), bus)
      if (typeof pan === 'number') panner.pan.value = pan
      else ramp(panner.pan, t, pan)
      bus = panner
    }
    const amp = gain(0, bus)
    ramp(amp.gain, t, shape)
    return amp
  }

  // 开抽时间没有上限，长时间滚动时只保留未结束的音源。
  function track(node: AudioScheduledSourceNode, t: number) {
    sources.set(node, t)
    node.onended = () => {
      sources.delete(node)
      node.disconnect()
      node.onended = null
    }
  }

  function shot(buffer: AudioBuffer, t: number, level: number, speed = 1, pan = 0) {
    const node = wire(ctx.createBufferSource(), envelope(t, [0, level, buffer.duration / speed, level], pan))
    node.buffer = buffer
    node.playbackRate.value = speed
    node.start(t)
    track(node, t)
  }

  function tone(t: number, freq: number | Curve, points: Curve, pan = 0, type: OscillatorType = 'sine') {
    const node = wire(ctx.createOscillator(), envelope(t, points, pan))
    node.type = type
    if (typeof freq === 'number') node.frequency.value = freq
    else ramp(node.frequency, t, freq, true)
    node.start(t)
    node.stop(t + points[points.length - 2] + 0.016)
    track(node, t)
  }

  function wind(t: number, from: number, to: number, width: number, points: Curve, pan: number | Curve = 0) {
    const d = points[points.length - 2]
    const sweep = filter('bandpass', from, width, envelope(t, points, pan))
    sweep.frequency.setValueAtTime(from, t)
    sweep.frequency.exponentialRampToValueAtTime(to, t + d)
    const source = wire(ctx.createBufferSource(), sweep)
    source.buffer = bank.noise
    source.loop = true
    source.start(t, random() * 2.1)
    source.stop(t + d + 0.01)
    track(source, t)
  }

  function rush(t: number, d: number, level: number, dir = 1) {
    const g = level * 0.5
    const shape = [0, 0, d * 0.33, g * 0.14, d * 0.8, g * 0.82, d * 0.95, g, d, 0]
    wind(t, 90, 880, 0.79, shape, [0, -0.44 * dir, d, 0.19 * dir])
    wind(t, 315, 2820, 1.35, scaleCurve(shape, 0.47), [0, 0.55 * dir, d, -0.2 * dir])
    tone(t, [0, 58, d, 146], [0, 0, d * 0.84, 0.076 * g, d, 0])
  }

  function boom(t: number, g: number, speed = 1) {
    shot(bank.slam, t, g * 0.8, speed)
    wind(t, 635, 70, 0.81, [0, 0, 0.006, g * 2, 0.08, g, 0.32, g * 0.38, 0.87, 0])
    wind(t, 3200, 320, 0.66, [0, 0, 0.004, g * 0.32, 0.04, g * 0.18, 0.47, 0])
  }

  function chest(t: number, amp: number, space: number) {
    tone(t, [0, 119, 0.071, 58, 0.189, 49], [0, 0, 0.012, 0.25 * amp, 0.061, 0.19 * amp, 0.19, 0], 0, 'triangle')
    tone(t + space, [0, 132, 0.05, 95, 0.119, 67], [0, 0, 0.01, 0.16 * amp, 0.042, 0.14 * amp, 0.145, 0], 0, 'triangle')
    shot(bank.lub, t, 0.57 * amp, 0.94)
    shot(bank.dub, t + space, 0.52 * amp, 0.92)
    wind(t, 360, 112, 1.34, [0, 0, 0.012, 0.43 * amp, 0.164, 0])
    wind(t + space, 490, 158, 0.85, [0, 0, 0.006, 0.38 * amp, 0.093, 0])
  }

  function lock(t: number, g: number, speed: number) {
    shot(bank.catchSound, t, 0.72 * g, 0.68 * speed)
    shot(bank.clip, t + 0.021 / speed, 0.47 * g, 1.61 * speed)
    shot(bank.clip, t + 0.044 / speed, 0.18 * g, 1.22 * speed)
    wind(t, 1465 * speed, 192 * speed, 1.4, [0, 0, 0.004, g, 0.043, 0])
  }

  function glass(t: number, base: number, g: number, decay: number, pan = 0) {
    for (const [multiple, level, life] of [[1, 1, 1], [2.008, 0.36, 0.83], [2.998, 0.2, 0.36], [4.19, 0.1, 0.17]]) {
      const d = decay * life
      tone(t, base * multiple, [0, 0, 0.006, g * level, d * 0.18, g * level * 0.39, d * 0.49, g * level * 0.119, d + 0.008, 0], pan)
    }
  }

  // 开场低音延续到倒数末尾，中途的口令只替换前景声部。
  function sustain(t: number, fromDigit = false) {
    charge = start(t, fromDigit ? 0.036 : 0.07, 0.52)
    for (const [f, v] of [[92, 0.08], [138, 0.064], [185, 0.052], [276, 0.021], [282, 0.016], [554, 0.013]]) {
      if (fromDigit) {
        tone(t, [0, f * 1.00338, 2.34, f * 1.01], [0, 0, 0.018, v * 0.85, 0.41, v * 0.6, 2.23, v, 2.35, 0], 0, 'triangle')
      } else {
        tone(t, [0, f, 3.54, f * 1.01], [0, 0, 0.54, 0.62 * v, 1, v, 1.61, 0.6 * v, 3.43, v, 3.55, 0], 0, 'triangle')
      }
    }
  }

  function prepare(t: number) {
    sustain(t)
    start(t, 0.07, 0.4, true)
    lock(t, 0.30, 1.38)
    chest(t + 0.024, 1.09, 0.176)
    wind(t + 0.23, 760, 170, 0.88, [0, 0, 0.19, 0.32, 0.74, 0], -0.24)
    chest(t + 0.704, 0.72, 0.148)
    rush(t + 0.47, 0.616, 0.39, -1)
    tone(t, [0, 182, 0.65, 127, 1.1, 119], [0, 0, 0.058, 0.05, 0.79, 0.085, 1.11, 0])
  }

  function endClimb(t: number) {
    if (tension) {
      tension.gain.setTargetAtTime(0, t, 0.009)
      tension = null
    }
    if (ducked) {
      out.gain.cancelScheduledValues(t)
      out.gain.setTargetAtTime(LEVEL, t, 0.003)
      ducked = false
    }
  }

  // 气流和低频从两侧向中央汇合，最后给 GO 留出 150 毫秒停顿。
  function climb(t: number) {
    // 通用舞台直接从 3 开始，补入此时应有的低频余音。
    if (!charge) sustain(t, true)
    tension = start(t, 0.036, 0.185, charge === layer)
    const d = 2.244
    for (const [f, level] of [[58, 0.072], [117, 0.048], [174, 0.034], [234, 0.026], [348, 0.019], [465, 0.013]]) {
      const shape = [0, 0, 0.25, 0.26 * level, 0.78, 0.45 * level, 1.57, 0.77 * level, 2.176, level, d, 0]
      tone(t, [0, f, 0.8, f * 1.054, 1.6, f * 1.19, d, f * 1.46], shape, -0.19, 'triangle')
      tone(t, [0, f * 1.022, 0.8, f * 1.076, 1.6, f * 1.203, d, f * 1.465], scaleCurve(shape, 0.78), 0.19)
    }
    for (const [hz, vol, pan] of [[350, 0.026, -0.17], [361, 0.018, 0.17], [539, 0.009, 0.25]]) {
      tone(t, [0, hz, 2.208, hz * 1.022], [0, 0, 0.24, 0.45 * vol, 1.5, vol, 2.20, vol, 2.24, 0], pan)
    }
    wind(t, 92, 602, 1.4, [0, 0, 0.54, 0.11, 1.38, 0.13, 1.93, 0.25, 2.195, 0.47, d, 0], [0, 0.55, d, 0.02])
    wind(t, 326, 3410, 3.1, [0, 0, 0.69, 0.035, 1.5, 0.081, 2.16, 0.16, d, 0], [0, -0.47, d, 0])
  }

  // 每个倒数数字和 GO 仅占用固定长度的噪声序列，保持后续滚动的细节稳定。
  function advanceSeed(previous: number, steps: number) {
    seed = previous
    for (let i = 0; i < steps; i++) random()
  }

  function digit(t: number, n: keyof typeof HEARTBEAT_BEATS) {
    const i = 3 - n
    const previous = seed
    if (n === 3) climb(t)
    start(t, 0.019, 0.20, n === 3)
    const beats = HEARTBEAT_BEATS[n]
    const f = [472, 513, 560][i]
    lock(t, 0.31, 1.24 + 0.12 * i)
    tone(t, [0, 228, 0.031, 145, 0.21, 69], [0, 0, 0.008, 0.10, 0.058, 0.135, 0.19, 0], 0.09, 'triangle')
    glass(t, f, 0.177, 0.47 - i * 0.045, -0.085)
    tone(t, [0, 2 * f, 0.041, f, 0.128, 0.99 * f], [0, 0, 0.004, 0.062, 0.047, 0.028, 0.134, 0], 0.06)

    // 数字落下时重击，间隙中的第二心音逐渐赶上第一心音。
    for (let j = 0; j < beats.length; j++) {
      const at = t + beats[j]
      const elapsed = i * (STEP_MS / 1000) + beats[j]
      const space = 0.141 - 0.036 * elapsed
      const weight = j === 0 ? 1.12 + 0.072 * i : 0.63 + 0.111 * elapsed
      chest(at, weight, space)
      if (j !== 0) shot(bank.catchSound, at, 0.285 + 0.037 * elapsed, 1.63 + 0.27 * elapsed, j % 2 ? -0.18 : 0.18)
      shot(bank.clip, at + space, 0.145 + 0.043 * elapsed, 1.68 + 0.31 * elapsed, j % 2 ? 0.21 : -0.21)
      const until = beats[j + 1] ?? (n === 1 ? 0.635 : STEP_MS / 1000)
      const span = until - beats[j]
      wind(at, 280 + elapsed * 80, 760 + elapsed * 370, 1.35,
        [0, 0, 0.16 * span, 0.046, 0.84 * span, 0.144 + 0.035 * elapsed, span, 0], j % 2 ? 0.24 : -0.24)
    }
    if (n === 2) rush(t + 0.464, 0.311, 0.40)
    if (n === 1) {
      rush(t + 0.064, 0.563, 0.60)
      out.gain.setValueAtTime(LEVEL, t + 0.605)
      out.gain.exponentialRampToValueAtTime(0.009, t + 0.65)
      ducked = true
    }
    advanceSeed(previous, n === 1 ? 8 : 6)
  }

  function go(t: number) {
    endClimb(t)
    start(t, 0.019, 0.316)
    const previous = seed
    boom(t, 0.44, 0.98)
    chest(t, 1.03, 0.105)
    lock(t, 0.46, 1.05)
    wind(t, 2770, 290, 0.96, [0, 0, 0.031, 0.23, 0.13, 0.084, 0.30, 0], [0, -0.43, 0.30, 0.5])
    rush(t + 0.095, 0.387, 0.73)
    advanceSeed(previous, 5)
  }

  function background(t: number, turn: number) {
    const power = min(1, turn / 4)
    const direction = turn % 2 ? 1 : -1
    const pitch = 1 + min(4, turn) * 0.013
    const d = ORBIT_SECONDS * 1.6
    const voices = [
      [62, 0.105, 0], [124, 0.067, -0.18], [125.75, 0.057, 0.18], [186, 0.036, -0.13],
      [252, 0.04, 0.25], [373, 0.025, -0.33], [379, 0.022, 0.33], [493, 0.011, 0.08],
    ]
    for (const [hz, g, pan] of voices) {
      tone(t, [0, hz * pitch, d, hz * pitch * 1.02], [0, 0, 0.48, g, 1.6, g, d, 0], pan, 'triangle')
    }
    wind(t, 133, 239, 1.7, [0, 0, 0.28, 0.27, 1.25, 0.34, 1.87, 0])
    wind(t, 330, 805, 4, [0, 0, 0.48, 0.14, 1.5, 0.26, 1.99, 0], direction * 0.31)
    if (turn % 3 === 2) rush(t + 0.47, 0.94, 0.22, direction)
    const pull = [368, 375, 373, 370, 369, 366][turn % 6]
    const weight = 0.020 + 0.019 * power
    for (const [f, v, pan] of [[pull, weight, -0.22], [pull * 1.006, weight * 0.72, 0.22], [pull * 2.027, 0.013, 0.31]]) {
      tone(t, [0, f * 1.017, d, f], [0, 0, 0.51, v, d * 0.68, v, d, 0], pan)
    }
  }

  function spin(t: number) {
    endClimb(t)
    if (charge) {
      charge.gain.setTargetAtTime(0, t, 0.026)
      charge = null
    }
    start(t, 0.022, 0.28)
    boom(t, 0.67)
    wind(t, 1400, 175, 0.67, [0, 0, 0.017, 0.37, 0.22, 0.22, 0.65, 0])
    let next = t + 0.016
    let tick = 0
    let orbital = t
    let turn = 0
    function cascade() {
      if (disposed || ctx.state === 'closed') return
      const now = ctx.currentTime
      const edge = now + 0.28
      // 页签从后台恢复时跳过过期的拍子，避免集中补发。
      if (now > next + 0.12) next = now + 0.014
      if (now > orbital + 0.55) orbital = now + 0.019
      while (orbital < edge) {
        background(orbital, turn++)
        orbital += ORBIT_SECONDS
      }
      while (next < edge) {
        const age = next - t
        const force = 1 - exp(-age / 2.35)
        const period = heartbeatInterval(age)
        chest(next, 0.91 + 0.08 * sin(tick * 2.1), heartbeatEcho(age))
        shot(bank.catchSound, next, 0.117 + 0.031 * sin(tick), 1.81 + 0.14 * force, 0.28 * sin(tick * 1.15))
        const parts = age < 0.9 ? 2 : 4
        for (let j = 1; j < parts; j++) {
          const at = next + period * j / parts
          const accent = j === parts / 2
          shot(bank.clip, at, accent ? 0.148 : 0.041, (accent ? 1.92 : 2.3) + 0.10 * random(), j === 1 ? -0.32 : 0.32)
        }
        wind(next + period * 0.3, 168, 600, 1.64, [0, 0, period * 0.57, 0.19, period * 0.68, 0], sin(tick * 0.99) * 0.31)
        next += period
        tick++
      }
      timer = window.setTimeout(cascade, 105)
    }
    cascade()
  }

  function brake(t: number, duration: number) {
    start(t, 0.047, 0.23)
    lock(t, 0.39, 0.69)
    wind(t, 1810, 107, 0.99, [0, 0, 0.041, 0.54, 0.16, 0.33, 0.31, 0], [0, -0.48, 0.24, 0.3])
    tone(t, [0, 158, 0.225, 44], [0, 0, 0.012, 0.29, 0.109, 0.178, 0.25, 0])
    // 光峰在揭晓的 40%，最后一段气流落在名单定格前。隆重模式同步延后。
    const flash = t + duration * 0.4
    wind(flash + 0.003, 107, 390, 0.72, [0, 0, 0.032, 0.51, 0.20, 0.34, 0.64, 0])
    wind(flash - 0.02, 446, 2300, 0.79, [0, 0, 0.028, 0.46, 0.25, 0.117, 0.76, 0])
    glass(flash + 0.009, 660, 0.089, 1.5)
    for (let j = 0; j < 12; j++) {
      const u = j / 12
      shot(bank.clip, flash + 0.04 + u * u * duration * 0.3, 0.105 * (1 - u), 1.24 + u * 2.1, random() - 0.5)
    }
    rush(t + duration - 0.42, 0.398, 0.53)
  }

  function win(t: number) {
    start(t, 0.19, 0.72)
    boom(t, 0.71, 0.97)
    const frequencies = [110, 164.82, 220, 277.18, 329.63, 440, 659.25]
    for (const [i, f] of frequencies.entries()) {
      const v = [0.114, 0.078, 0.061, 0.041, 0.042, 0.026, 0.022][i]
      const pan = i % 2 ? 0.29 : -0.29
      const shape = [0, 0, 0.115, v * 0.6, 0.42, v, 1.3, v * 0.73, 2.86, v * 0.28, 4.9, 0]
      tone(t, f, shape, pan, 'triangle')
      tone(t, f * 1.0058, scaleCurve(shape, 0.62), -pan)
    }
    glass(t, 880, 0.099, 2.19)
    glass(t + 0.018, 1318.51, 0.055, 1.85, 0.19)
    wind(t, 1900, 164, 0.77, [0, 0, 0.047, 0.34, 0.223, 0.2, 1.21, 0.087, 2.73, 0])
    for (let i = 0; i < 44; i++) {
      const u = random() ** 2
      const at = t + 0.047 + u * 1.59
      const pan = random() * 1.42 - 0.71
      shot(bank.clip, at, 0.08 * (1 - u), 1 + random() * 2.5, pan)
      if (i % 2 === 0) glass(at, [1320, 1760, 2217, 2637, 3520][i % 5], (0.032 + 0.027 * random()) * (1 - u), 0.26 + random() * 0.64, pan)
    }
  }

  function idle(t: number) {
    start(t, 0.28, 0.48)
    let next = t
    function cycle() {
      if (disposed || ctx.state === 'closed') return
      if (ctx.currentTime + 0.38 >= next) {
        next = max(next, ctx.currentTime + 0.01)
        for (const [i, f] of [73.4, 110, 146.8, 220, 221.1, 330, 440].entries()) {
          const g = [0.084, 0.069, 0.065, 0.033, 0.025, 0.011, 0.009][i]
          tone(next, f, [0, 0, 1.45, g, 3, g * 0.64, 4.12, g * 0.71, 6.52, 0], i % 2 ? 0.23 : -0.23, 'triangle')
        }
        wind(next, 128, 384, 1.6, [0, 0, 1.07, 0.3, 2.83, 0.47, 4.7, 0.24, 6.5, 0])
        for (let i = 0; i < 9; i++) glass(next + random() * 4.81, [880, 1320, 1760][i % 3], 0.013, 0.94, random() - 0.5)
        next += 5.41
      }
      timer = window.setTimeout(cycle, 214)
    }
    cycle()
  }

  function hit(name: HeartbeatCue, time: number, revealSeconds = 1.6) {
    if (disposed || ctx.state === 'closed') return
    const t = max(time, ctx.currentTime + 0.002)
    switch (name) {
      case 'idle': return idle(t)
      case 'prepare': return prepare(t)
      case '3': return digit(t, 3)
      case '2': return digit(t, 2)
      case '1': return digit(t, 1)
      case 'go': return go(t)
      case 'spin': return spin(t)
      case 'brake': return brake(t, revealSeconds)
      case 'win': return win(t)
    }
  }

  // 取消时未开始的音符立即撤销，已发声的各层短暂淡出。保留上下文供下一轮复用。
  function rest() {
    if (disposed) return
    window.clearTimeout(timer)
    timer = undefined
    const now = ctx.currentTime
    for (const voice of [layer, charge, tension]) {
      if (!voice) continue
      voice.gain.cancelScheduledValues(now)
      voice.gain.setTargetAtTime(0, now, 0.011)
    }
    layer = charge = tension = null
    out.gain.cancelScheduledValues(now)
    out.gain.setTargetAtTime(LEVEL, now, 0.003)
    ducked = false
    for (const [node, at] of sources) {
      node.onended = null
      try { node.stop(at >= now ? now : now + 0.055) } catch { /* 音源已结束 */ }
    }
    sources.clear()
  }

  function dispose() {
    if (disposed) return
    rest()
    disposed = true
    out.gain.cancelScheduledValues(ctx.currentTime)
    out.gain.setTargetAtTime(0, ctx.currentTime, 0.011)
    window.setTimeout(() => {
      room.disconnect()
      dry.disconnect()
      master.disconnect()
      out.disconnect()
    }, 65)
  }

  return { hit, rest, dispose }
}

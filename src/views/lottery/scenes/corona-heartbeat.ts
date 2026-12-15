// 日冕只接收宿主传来的拍点与时间，不持有声音、定时器或抽奖状态。
import {
  GO_MS, HEARTBEAT_BEATS, PREPARE_MS, STEP_MS, heartbeatEcho, heartbeatInterval,
} from '../core/heartbeat-timing'
import { clamp, rand, sans, step, tau, type Art, type Frame } from '../stage/art'

const { cos, exp, sin } = Math
const ember = '#ff7046'
const ivory = '#ffd6a5'
const pulses = [.026, .205, .716, .864]
const sparks = Array.from({ length: 208 }, (_, i) => ({
  offset: rand(i * 13 + 9), depth: rand(i * 13 + 15), angle: rand(i + 810) * tau,
}))

// 将每拍的时间映射到球心位移、球体缩放和自转速度。GO 的末帧对齐滚动的首帧。
export function heartbeatMotion({ cue, ageMs, totalMs }: NonNullable<Frame['heartbeat']>) {
  const age = ageMs / 1000
  const time = totalMs / 1000
  const preparing = cue === 'prepare'
  const gather = preparing ? step(0, PREPARE_MS, ageMs) : 1
  const progress = clamp(ageMs / (cue === 0 ? GO_MS : STEP_MS))
  const digit = cue && !preparing ? cue : null
  const squeeze = digit ? (3 - digit + progress) / 3 : 0
  // 最后 150 毫秒只留数字。重拍改变光圈和亮度，不让文字跟着跳动。
  const silence = digit === 1 ? step(STEP_MS - 206, STEP_MS - 150, ageMs) : 0
  let kick = 0
  if (digit) {
    for (const [i, onset] of HEARTBEAT_BEATS[digit].entries()) {
      const dt = age - onset
      if (dt >= 0) kick += step(0, .032, dt) * exp(-dt / .087) * (i === 0 ? 1 : i % 2 ? .6 : .82)
    }
  }
  const impact = (t: number, decay: number) => age < t ? 0 : exp(-(age - t) / decay)
  const pump = preparing ? impact(pulses[0], .089) + .54 * impact(pulses[1], .092)
    + .82 * impact(pulses[2], .11) + .56 * impact(pulses[3], .081) : 0
  const beat = digit ? exp(-7 * age) + .54 * kick : exp(-6.7 * age) + .5 * exp(-((age - .117) ** 2) / .0017)
  let scale = 1
  let tempo = 1
  if (preparing) {
    scale = 1 - .18 * gather + .027 * pump
    tempo = .045 + .09 * gather
  } else if (cue !== null) {
    scale = .82 + .068 * (digit ? exp(-6.7 * age) : beat) + (cue === 0 ? .18 * step(0, 1, progress) : 0)
    tempo = .125 + .091 * beat
  }
  return { cue, age, time, gather, progress, squeeze, silence, kick, pump, beat, scale, tempo }
}

type Motion = ReturnType<typeof heartbeatMotion>

export function createHeartbeatLight({ c, alpha, dot, line, glow, star, grad, lettering }: Art) {
  let beatStart = .016

  function ring(radius: number, from: number, to: number, color: string, weight: number, opacity: number) {
    alpha(opacity, () => {
      c.beginPath()
      c.arc(0, 0, radius, from, to)
      c.lineWidth = weight
      c.strokeStyle = color
      c.stroke()
    })
  }

  function gatherLight(radius: number, { age, gather }: Motion) {
    for (const onset of pulses) {
      const wave = clamp((age - onset) / .36)
      if (wave > 0 && wave < 1) ring(radius + wave * 98, 0, tau, ivory, 1.1 + 2 * (1 - wave), (1 - wave) * .7)
    }
    const r = radius + (1 - gather) * 390
    ring(r, 0, tau, ivory, 2, gather * .65)
    for (let j = 0; j < 12; j++) {
      const angle = j * tau / 12 + .25 * gather
      const end = r + 50 * (1 - gather)
      line(r * cos(angle), r * sin(angle), end * cos(angle), end * sin(angle), '#ffd27c97', 1.6)
    }
    glow(0, 0, 465, 12, ivory, step(.73, .99, age * 1000 / PREPARE_MS) * .86)
    star(0, 0, 12 + 42 * gather, gather * .85)
  }

  function dial({ progress, kick, squeeze, silence, beat }: Motion) {
    const r = 208 + 22 * beat - 29 * squeeze - 46 * silence
    if (kick) ring(r + 16 + 28 * kick, 0, tau, ivory, 1.6, .6 * kick)
    glow(0, 0, 290 + 50 * beat, 290 + 50 * beat, ember, .2 + .52 * beat)
    const end = (.75 - progress) * tau
    ring(r, 0, tau, ivory, 1, .25)
    ring(r, -.25 * tau, end, ivory, 3, .92)
    star(r * cos(end), r * sin(end), 11, .96)
    for (let j = 0; j < 60; j++) {
      const angle = j * tau / 60
      const x = cos(angle), y = sin(angle)
      const h = j % 5 === 0 ? 17 : 8
      line((r + 12) * x, (r + 12) * y, (r + 12 + h) * x, (r + 12 + h) * y, j % 5 === 0 ? '#ffe6abbd' : '#ffd99452', 1.8)
    }
    glow(0, 0, 570, 7, ember, beat * .81)
  }

  function trails(radius: number, energy: number, flow: number, frame: Frame) {
    const count = frame.low || frame.compact ? 100 : sparks.length
    for (let i = 0; i < count; i++) {
      const { offset, depth, angle } = sparks[i]
      const tail = (offset + flow * (.38 + depth * .74)) % 1
      const distance = (1 - tail) ** 1.8
      const r = radius + 7 + (frame.phase === 'spinning' ? 290 : 605) * distance
      const theta = angle + .025 * flow + .09 * distance
      const x = cos(theta), y = sin(theta)
      const length = 103 * (.12 + depth * depth) * (.24 + energy) * (1 - tail * .65)
      const skew = length * .09
      alpha(.59 * energy * (.2 + .8 * depth) * (.14 + .86 * tail), () => {
        line(r * x, r * y, (r + length) * x - skew * y, (r + length) * y + skew * x, i % 4 ? '#ff724087' : '#ffdbacb3', .45 + 1.45 * depth)
        dot(r * x, r * y, .55 + depth * 1.4, ivory)
      })
    }
  }

  return (frame: Frame, motion: Motion, radius: number) => {
    const { cue, age, time, gather, pump, beat, silence, progress } = motion
    const preparing = cue === 'prepare'
    const rolling = frame.phase === 'spinning'
    const flow = preparing ? 2 * gather : cue !== null ? time * 1.3 + step(0, .72, age) * .31 : time * 1.06
    let energy = preparing ? .71 * pump + gather * (.35 + 1.45 * step(.6, .975, age * 1000 / PREPARE_MS))
      : cue !== null ? .45 + beat : .65
    let wave = progress
    if (rolling) {
      // 按真实时钟追上当前心跳。后台长时间挂起后直接从当前时刻起拍，不逐拍补算。
      const t = Math.max(0, age - .012)
      if (t - beatStart > 12) beatStart = t
      while (beatStart + heartbeatInterval(beatStart) <= t) beatStart += heartbeatInterval(beatStart)
      const dt = Math.max(0, t - beatStart)
      wave = dt / heartbeatInterval(beatStart)
      const echo = exp(-((dt - heartbeatEcho(beatStart)) ** 2) / .0018)
      energy = .36 + .58 * (exp(-wave * 9) + .52 * echo)
    } else beatStart = .016

    if (cue !== null) {
      const shade = c.createRadialGradient(0, 0, 0, 0, 0, Math.max(640, radius * 2))
      shade.addColorStop(0, '#050811de')
      shade.addColorStop(.3, '#080912a8')
      shade.addColorStop(.48, '#0e0e180b')
      shade.addColorStop(.6, '#090d16a0')
      shade.addColorStop(1, '#070a0fff')
      alpha(gather, () => { c.fillStyle = shade; c.fillRect(-1600, -900, 3200, 1800) })
      alpha(.45 * silence, () => { c.fillStyle = '#060910'; c.fillRect(-1600, -900, 3200, 1800) })
    }
    alpha(1 - silence, () => {
      c.globalCompositeOperation = 'lighter'
      trails(radius, energy, flow, frame)
      ring(radius + 6 + wave * 84, 0, tau, ember, 2.8 * (1 - wave) + .3, (1 - wave) * energy * .72)
      ring(radius + 8, 0, tau, ivory, 1.5, .29 + energy * .45)
      const flash = Math.max(0, energy - .3)
      glow(0, 0, radius * 1.35, radius * 1.35, ember, .37 * flash)
      for (const angle of [.5, 3.64, 5.32]) {
        const x = radius * cos(angle), y = radius * sin(angle)
        glow(x, y, 142, 88, ember, .62 * energy)
        star(x, y, 11 + 16 * flash, flash)
      }
      if (preparing) {
        const size = 160 + 148 * (1 - gather)
        glow(0, 0, size, size, ember, .35 * energy)
        gatherLight(radius, motion)
      } else if (cue !== null) dial(motion)
    })
    if (cue !== null && !preparing) {
      const size = (cue === 0 ? 157 : 250) * (1 + .16 * exp(-age * 10) - .08 * step(.73, 1, progress))
      c.shadowColor = '#431b00'
      c.shadowBlur = 20
      const foil = grad(0, -110, 0, 120, [[0, '#ffffed'], [.6, '#ffedcb'], [1, '#f5bf79']])
      lettering(cue === 0 ? 'GO' : String(cue), 0, 8, size, foil, sans, 760, 0, 'center', 390)
    }
  }
}

import { createStudio, layer, retire, type Layer, type Studio } from './lottery-audio-core'
import { createHeartbeatPlayer } from './lottery-heartbeat-player'
import type { ScoreId } from './music-presets'
import type { Score } from './scores/score'
import { arena } from './scores/arena'
import { mountain } from './scores/mountain'
import { gala } from './scores/gala'
import { film } from './scores/film'

export type MusicPhase = 'idle' | 'countdown' | 'spinning' | 'suspense' | 'reveal'
export interface DynamicSynthHandle {
  setPhase(phase: MusicPhase): void
  countdown(count: number | 'prepare', span: number): void
  brake(seconds: number): void
  stop(): void
}

export const scores = { 'neon-party': arena, 'neo-chinese': mountain, gala, film }

// 先快速跟上舞台，再用四小节逐步抬升。滚动可以无限持续，速度保持封顶。
export function stepSeconds(score: Score, step: number) {
  const [start, limit] = score.spinBpm
  const ramp = .65 * Math.min(step / 8, 1) + .35 * Math.min(step / 64, 1)
  return 15 / (start + (limit - start) * ramp)
}

export function createDynamicSynth(preset: ScoreId, initialPhase: MusicPhase): DynamicSynthHandle | null {
  if (preset === 'game-show') {
    const pulse = createHeartbeatPlayer()
    if (!pulse) return null
    let current: MusicPhase | undefined
    const setPhase = (phase: MusicPhase) => {
      if (phase === current) return
      current = phase
      // 实际准备和结果保存的耗时不固定，等舞台确认后再安排对应拍点。
      if (phase === 'countdown' || phase === 'suspense') pulse.rest()
      else if (phase === 'spinning') pulse.hit('spin')
      else if (phase === 'reveal') pulse.hit('win')
      else pulse.hit('idle')
    }
    setPhase(initialPhase)
    return { setPhase, countdown: pulse.countdown, brake: pulse.brake, stop: pulse.stop }
  }
  const score = scores[preset]
  const studio = createStudio(score.level)
  if (!studio) return null
  try {
    return playScore(studio, score, initialPhase)
  } catch {
    studio.close()
    return null
  }
}

// 暖场与滚动持续排谱，其余段落由控制器逐个触发。静音、跳过或重放时连同预约音一起收掉。
function playScore(studio: Studio, score: Score, initial: MusicPhase): DynamicSynthHandle {
  const { ctx } = studio
  let phase: MusicPhase | undefined
  let voice: Layer | undefined
  let timer: number | undefined
  let stopped = false

  function cut(seconds: number) {
    window.clearInterval(timer)
    if (voice) retire(voice, seconds)
    voice = undefined
  }

  function section(fade = .06) {
    cut(fade)
    voice = layer(studio, score.room)
    return voice
  }

  function loop(rolling: boolean) {
    const v = section()
    let step = 0
    let next = ctx.currentTime + .015
    const deadline = next + .24
    const schedule = () => {
      if (stopped || voice !== v || ctx.state !== 'running') return
      const now = ctx.currentTime
      if (!rolling && !step && studio.pending() && now < deadline) {
        next = now + .025
        return
      }
      if (next < now - .04) next = now + .012
      try {
        while (next < now + .12) {
          const unit = rolling ? stepSeconds(score, step) : 15 / score.warmBpm
          if (rolling) score.spin(v, next, step, unit)
          else score.idle(v, next, step, unit)
          next += unit
          step++
        }
      } catch { next = now + .15 }
    }
    timer = window.setInterval(schedule, 35)
    schedule()
  }

  function setPhase(next: MusicPhase) {
    if (stopped || phase === next) return
    phase = next
    try {
      cut(next === 'suspense' ? .045 : .10)
      if (phase === 'idle' || phase === 'spinning') loop(phase === 'spinning')
      else if (phase === 'reveal') score.win(section(), ctx.currentTime + .012)
    } catch { /* 声卡中断不影响演出 */ }
  }

  setPhase(initial)
  return {
    setPhase,
    countdown(count, span) {
      if (stopped || phase !== 'countdown') return
      try {
        const v = section(.045)
        const t = ctx.currentTime + .012
        if (count === 'prepare') score.prepare(v, t, span)
        else if (count === 3 || count === 2 || count === 1 || count === 0) {
          score.count(v, t, count, span)
          // 1 的最后 130 毫秒抽走低频和混响，给 GO 和起转留出动态余量。
          if (count === 1) {
            for (const input of [v.output, v.room]) {
              if (!input) continue
              input.gain.setValueAtTime(input.gain.value, t + span * .77)
              input.gain.linearRampToValueAtTime(0, t + span * .8375)
            }
          }
        }
      } catch { /* 字幕由舞台独立推进 */ }
    },
    brake(seconds) {
      if (stopped || phase !== 'suspense') return
      try { score.brake(section(), ctx.currentTime + .012, seconds) } catch { /* 仍能定格 */ }
    },
    stop() {
      if (stopped) return
      stopped = true
      window.clearInterval(timer)
      studio.close()
    },
  }
}

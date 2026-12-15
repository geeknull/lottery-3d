// 默认只开音效。内置音乐接管节奏时，独立音效不重复播放。
import { beat, createStudio, layer, note, retire, type Layer, type Studio } from './lottery-audio-core'
import { getMusicPreset, isBuiltinMusicPlaying, isMusicPlaying, playMusicBrake, playMusicCount, subscribeMusic, type MusicPresetId } from './lottery-music'
import { revealDurationMs } from './heartbeat-timing'
import type { PrizePresentation } from './lottery-types'
import { createHeartbeatPlayer } from './lottery-heartbeat-player'
import type { SamplePreset } from './lottery-music-synth'
import { countIn, roll, rollUnit } from './lottery-roll'
import STATUS from './lottery-status'

export const SOUND_KEY = '___lottery_sound___'
const listeners = new Set<() => void>()
let pulse: ReturnType<typeof createHeartbeatPlayer> = null
let detachPulse: (() => void) | undefined
let studio: Studio | null = null
let track: Layer | null = null
let timer: number | undefined
let detachMusic: (() => void) | undefined

export function subscribeSound(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function isSoundEnabled(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) !== 'off'
  } catch {
    return true
  }
}

export function setSoundEnabled(on: boolean): void {
  try {
    localStorage.setItem(SOUND_KEY, on ? 'on' : 'off')
  } catch { /* 存储受限时保留原行为 */ }
  if (!on) {
    silence()
  } else if (STATUS.getPhase() === 'spinning' && !detachMusic) startSpinTicks()
  listeners.forEach(fn => fn())
}

export function toggleSound(): boolean {
  const next = !isSoundEnabled()
  setSoundEnabled(next)
  return next
}

function releasePulse() {
  detachPulse?.()
  detachPulse = undefined
  pulse?.stop()
  pulse = null
}

function heartbeat() {
  if (!pulse && isSoundEnabled() && !isMusicPlaying()) {
    pulse = createHeartbeatPlayer()
    if (pulse) {
      detachPulse = subscribeMusic(() => {
        if (isMusicPlaying() || getMusicPreset() !== 'game-show') releasePulse()
      })
    }
  }
  return pulse
}

function silence() {
  stopSpinTicks()
  releasePulse()
  studio?.close()
  studio = null
  track = null
}

export function resetSoundEngine(): void {
  silence()
}

function cue(play: (voice: Layer, t: number, preset: MusicPresetId) => void) {
  if (!isSoundEnabled()) return
  try {
    if (!studio || studio.ctx.state === 'closed') studio = createStudio(0.57)
    if (!studio) return
    if (studio.ctx.state === 'suspended') void studio.ctx.resume().catch(() => {})
    if (track) retire(track, 0.08)
    track = layer(studio, 0.59)
    play(track, studio.ctx.currentTime + 0.012, getMusicPreset())
  } catch { /* 音频设备不可用不阻断抽奖 */ }
}

export function playTick(count: number | 'prepare' = 3, span = 0.8): void {
  // 内置配乐独立响应字幕，关闭音效也能听到配乐倒数。外部音乐只加无调性重音。
  if (isBuiltinMusicPlaying()) return playMusicCount(count, span)
  if (!isMusicPlaying() && getMusicPreset() === 'game-show') return heartbeat()?.countdown(count)
  if (count === 'prepare') return
  cue((v, t, preset) => {
    if (!isMusicPlaying() && preset !== 'game-show') {
      v.output.gain.value = 0.88
      countIn(v, t, preset, count, span)
    } else {
      beat(v, 'low', t, 0.19)
      beat(v, count ? 'rim' : 'snare', t, 0.28)
    }
  })
}

export function startSpinTicks(): void {
  if (detachMusic) stopSpinTicks()
  if (!isSoundEnabled()) return
  // 只有独立音效需要滚动节拍。配乐开关变化时交接，避免同时运行两套鼓点。
  let active: MusicPresetId | undefined
  function sync() {
    const next = isMusicPlaying() ? undefined : getMusicPreset()
    if (next === active) return
    endRoll()
    active = next
    if (next === 'game-show') heartbeat()?.hit('spin')
    else if (next) startRoll(next)
  }
  detachMusic = subscribeMusic(sync)
  sync()
}

function startRoll(preset: SamplePreset) {
  cue((v, start) => {
    v.output.gain.value = 0.82
    let step = 0
    let next = start
    function pulse() {
      if (track !== v || v.ctx.state === 'closed') return
      if (v.ctx.state !== 'running') {
        timer = window.setTimeout(pulse, 200)
        return
      }
      try {
        const now = v.ctx.currentTime
        // 依据音频时钟修正定时误差。后台恢复时不补打积压的鼓点。
        if (next < now || next > now + 0.1) next = now + 0.012
        if (!isSoundEnabled()) return
        const interval = rollUnit(step, preset)
        roll(v, next, preset, step, interval, false)
        step++
        next += interval
        timer = window.setTimeout(pulse, (next - now - 0.045) * 1000)
      } catch { /* 非关键音频失败不影响抽奖 */ }
    }
    pulse()
  })
}

export function stopSpinTicks(): void {
  detachMusic?.()
  detachMusic = undefined
  endRoll()
  pulse?.rest()
}

function endRoll() {
  window.clearTimeout(timer)
  timer = undefined
  if (track) {
    try { retire(track, 0.095) } catch { /* 设备断开后也允许正常停抽 */ }
    track = null
  }
}

// 在结果已保存、舞台开始揭晓时收住滚动。重放也走同一个入口。
export function playBrake(presentation: PrizePresentation) {
  const seconds = revealDurationMs(presentation) / 1000
  if (isBuiltinMusicPlaying()) playMusicBrake(seconds)
  else if (!isMusicPlaying() && getMusicPreset() === 'game-show') heartbeat()?.brake(seconds)
}

// 只有中奖名单定格才调用。主持人上传的音乐保留原调性，配无固定音高的鼓和镲。
export function playReveal(): void {
  if (getMusicPreset() === 'game-show') {
    if (!isMusicPlaying()) return heartbeat()?.hit('win')
    if (isBuiltinMusicPlaying()) return
  }
  cue((v, t, preset) => {
    if (isBuiltinMusicPlaying()) {
      beat(v, 'air', t, 0.038, 0.17)
      return
    }
    beat(v, 'low', t, 0.29)
    note(v, 'drum', t, 60, 0.95, 0.53)
    note(v, 'cymbal', t, 61, 1.16, 0.133, 0.22)
    if (isMusicPlaying()) return
    const dance = preset === 'neon-party'
    const root = dance ? 48 : 50
    const lead = dance ? 'keys' : 'harp'
    note(v, 'bass', t, root - 12, 0.9, 0.29)
    for (const offset of [7, 12, 16, 19]) {
      note(v, dance ? 'keys' : 'strings', t, root + offset, 1.5, 0.25, offset < 15 ? -0.28 : 0.28)
    }
    const motif = preset === 'neo-chinese' ? [7, 12, 14, 16, 19, 24] : [7, 12, 16, 19, 24]
    motif.forEach((offset, i) => {
      note(v, lead, t + i * (motif.length === 6 ? 0.087 : 0.11), root + offset, 1.18, 0.55, -0.28 + i * 0.105)
    })
    note(v, 'bell', t + 0.455, root + 31, 1.4, 0.19, 0.24)
    if (dance) beat(v, 'snare', t + 0.44, 0.24)
    else note(v, 'flute', t + 0.44, root + 12, 0.93, 0.25, 0.1)
  })
}

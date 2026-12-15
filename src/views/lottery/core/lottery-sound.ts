// 默认只开音效。无配乐时用一段短小的节奏和终止句，开启音乐后让出主旋律。
import { beat, createStudio, layer, note, retire, type Layer, type Studio } from './lottery-audio-core'
import { getMusicPreset, isBuiltinMusicPlaying, isMusicPlaying, type MusicPresetId } from './lottery-music'
import STATUS from './lottery-status'

export const SOUND_KEY = '___lottery_sound___'
const listeners = new Set<() => void>()
let studio: Studio | null = null
let track: Layer | null = null
let timer: number | undefined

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
  } else if (STATUS.getPhase() === 'spinning' && timer === undefined) startSpinTicks()
  listeners.forEach(fn => fn())
}

export function toggleSound(): boolean {
  const next = !isSoundEnabled()
  setSoundEnabled(next)
  return next
}

function silence() {
  window.clearTimeout(timer)
  timer = undefined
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

export function playTick(count = 3): void {
  cue((v, t, preset) => {
    const level = isMusicPlaying() ? 0.52 : 1
    beat(v, 'low', t, 0.30 * level)
    if (isMusicPlaying()) beat(v, 'rim', t, 0.27)
    else {
      const base = preset === 'neon-party' ? 60 : 62
      const midi = base + (count === 3 ? 0 : count === 2 ? 4 : 7)
      note(v, 'keys', t, midi, 0.13, 0.45)
      note(v, 'keys', t + 0.014, midi + 12, 0.095, 0.18, 0.15)
    }
  })
}

function drumRoll(v: Layer, t: number, preset: MusicPresetId, step: number) {
  // 内置乐曲已有完整鼓组，自定义音乐的拍速未知，只在开抽时做一次过渡。
  if (isMusicPlaying()) {
    if (step === 0) beat(v, 'air', t, 0.052)
    return
  }
  const s = step % 8
  const bar = Math.floor(step / 8)
  if (s === 0 || s === 3 || s === 4 || s === 6) {
    beat(v, preset === 'neon-party' ? 'kick' : 'low', t, s === 0 || s === 4 ? 0.25 : 0.14)
  }
  if (s === 2 || s === 7) beat(v, 'rim', t, 0.18, 0.15)
  if (s === 0) note(v, 'drum', t, 64, 0.49, 0.41)
  if (preset === 'game-show') {
    const pulse = bar % 2 ? [45, 52, 57, 62, 45, 57, 64, 62] : [47, 54, 59, 62, 47, 59, 66, 62]
    if (s % 4 === 0) note(v, 'short', t, pulse[s], 0.13, 0.18, -0.12)
    if (s === 0 || s === 4) note(v, 'bass', t, pulse[s] - 12, 0.22, 0.32)
    note(v, s % 2 ? 'harp' : 'mallet', t, pulse[s] + (s % 4 === 0 ? 12 : 0), 0.17, s % 2 ? 0.23 : 0.32, 0.12)
    if (s === 0) note(v, 'strings', t, bar % 2 ? 64 : 66, 1.24, 0.13)
  } else if (preset === 'neon-party') {
    note(v, 'bass', t, [38, 50, 45, 50, 38, 48, 45, 48][s], 0.09, s % 2 ? 0.16 : 0.28)
    if (s % 2) beat(v, 'hat', t, 0.12, -0.21)
  } else {
    note(v, 'harp', t, [50, 57, 62, 66, 57, 62, 69, 66][s], 0.24, 0.34, s % 2 ? 0.2 : -0.2)
    if (s === 2 || s === 6) beat(v, 'low', t + 0.105, 0.11)
  }
}

export function startSpinTicks(): void {
  stopSpinTicks()
  cue((v, start) => {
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
        drumRoll(v, next, getMusicPreset(), step)
        const interval = Math.max(0.204, 0.265 - 0.003 * step++)
        next += interval
        timer = window.setTimeout(pulse, (next - now - 0.045) * 1000)
      } catch { /* 非关键音频失败不影响抽奖 */ }
    }
    pulse()
  })
}

export function stopSpinTicks(): void {
  if (timer === undefined) return
  window.clearTimeout(timer)
  timer = undefined
  if (track) {
    try { retire(track, 0.095) } catch { /* 设备断开后也允许正常停抽 */ }
    track = null
  }
}

// 只有中奖名单定格才调用。主持人上传的音乐保留原调性，配无固定音高的鼓和镲。
export function playReveal(): void {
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
    const lead = dance ? 'keys' : preset === 'neo-chinese' ? 'harp' : 'piano'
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
    else note(v, preset === 'game-show' ? 'horn' : 'flute', t + 0.44, root + 12, 0.93, 0.25, 0.1)
  })
}

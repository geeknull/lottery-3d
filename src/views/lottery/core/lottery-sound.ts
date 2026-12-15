// 默认只开音效。配乐开启后由同一份谱面接管节奏，避免两份倒数和两次中奖音。
import { beat, createStudio, layer, note, retire, type Studio, type Layer } from './lottery-audio-core'
import {
  acquireStagePlayer, getActiveMusicPreset, isBuiltinMusicPlaying, isMusicPlaying,
  playMusicBrake, playMusicCount, subscribeMusic,
} from './lottery-music'
import type { DynamicSynthHandle, MusicPhase } from './lottery-music-synth'
import type { ScoreId } from './music-presets'
import { revealDurationMs } from './heartbeat-timing'
import type { PrizePresentation } from './lottery-types'
import STATUS from './lottery-status'

export const SOUND_KEY = '___lottery_sound___'
const listeners = new Set<() => void>()
let effects: { preset: ScoreId; player: DynamicSynthHandle } | undefined
let detachMusic: (() => void) | undefined
let releaseTimer: number | undefined
let external: Studio | null = null
let accent: Layer | null = null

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
    resetSoundEngine()
  } else if (STATUS.getPhase() === 'spinning' && !detachMusic) startSpinTicks()
  listeners.forEach(fn => fn())
}

export function toggleSound(): boolean {
  const next = !isSoundEnabled()
  setSoundEnabled(next)
  return next
}

function stopEffects() {
  window.clearTimeout(releaseTimer)
  effects?.player.stop()
  effects = undefined
  if (accent) retire(accent, .05)
  accent = null
}

export function resetSoundEngine(): void {
  detachMusic?.()
  detachMusic = undefined
  stopEffects()
  external?.close()
  external = null
}

// 配乐开关在滚动中也可操作。播放上传的音乐时不加带旋律的声部。
function followMusic() {
  detachMusic ??= subscribeMusic(() => {
    const phase = STATUS.getPhase()
    const keepCue = (phase === 'preparing' || phase === 'revealing') && isBuiltinMusicPlaying()
    if ((isMusicPlaying() && !keepCue) || effects?.preset !== getActiveMusicPreset()) stopEffects()
    if (!isMusicPlaying() && phase === 'spinning') effect('spinning')
  })
}

function effect(phase: MusicPhase) {
  if (!isSoundEnabled()) return
  if (isMusicPlaying() && !isBuiltinMusicPlaying()) return
  followMusic()
  window.clearTimeout(releaseTimer)
  const preset = getActiveMusicPreset()
  if (effects?.preset === preset) {
    effects.player.setPhase(phase)
  } else {
    stopEffects()
    const player = acquireStagePlayer(preset, phase)
    if (player) effects = { preset, player }
  }
  return effects?.player
}

// 上传的背景音乐保留自己的速度和调性，只标记数字边界与名单定格。
function mark(count?: number) {
  if (!isSoundEnabled()) return
  try {
    if (!external || external.ctx.state === 'closed') external = createStudio(.57)
    if (!external) return
    if (external.ctx.state === 'suspended') void external.ctx.resume().catch(() => {})
    if (accent) retire(accent, .065)
    accent = layer(external, .45)
    const t = external.ctx.currentTime + .012
    if (count !== undefined) {
      beat(accent, 'low', t, .19)
      beat(accent, count ? 'rim' : 'snare', t, .28)
    } else {
      beat(accent, 'low', t, .29)
      note(accent, 'drum', t, 60, .95, .53)
      note(accent, 'cymbal', t, 61, 1.16, .133, .22)
    }
  } catch { /* 音频失败不阻断抽奖 */ }
}

export function playTick(count: number | 'prepare' = 3, span = .8): void {
  const player = effect('countdown')
  if (player) player.countdown(count, span)
  else if (isBuiltinMusicPlaying()) playMusicCount(count, span)
  else if (isMusicPlaying() && count !== 'prepare') mark(count)
}

export function startSpinTicks(): void {
  if (!isSoundEnabled()) return
  followMusic()
  if (!isMusicPlaying()) effect('spinning')
}

export function stopSpinTicks(): void {
  if (STATUS.getPhase() === 'revealing') effects?.player.setPhase('suspense')
  else resetSoundEngine()
}

// 只在结果已保存后安排揭晓，跳过时会淡出所有尚未响起的声音。
export function playBrake(presentation: PrizePresentation) {
  const span = revealDurationMs(presentation) / 1000
  // 揭晓只安排一次。音效开启时保留这一段，主持人中途暂停配乐也不会切断尾拍。
  const player = effect('suspense')
  if (player) player.brake(span)
  else if (isBuiltinMusicPlaying()) playMusicBrake(span)
}

export function playReveal(): void {
  if (isBuiltinMusicPlaying()) return resetSoundEngine()
  if (isMusicPlaying()) mark()
  else effect('reveal')
  // 让尾音自然结束。连续开抽时复用设备，避免上下文过多。
  window.clearTimeout(releaseTimer)
  releaseTimer = window.setTimeout(resetSoundEngine, 5500)
}

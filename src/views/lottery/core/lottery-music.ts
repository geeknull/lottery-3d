// 背景音乐优先循环播放用户上传的音频，内置乐曲用实录采样和合成乐器随抽奖进度变奏。
// 全部失败一律静默（音乐非关键功能，不阻断抽奖）。

import { hasCustomMusic, getMusic } from './lottery-music-store'
import STATUS, { type LotteryPhase } from './lottery-status'
import {
  createDynamicSynth,
  DEFAULT_MUSIC_PRESET,
  isMusicPresetId,
  MUSIC_PRESETS,
  type DynamicSynthHandle,
  type MusicPhase,
  type MusicPresetId,
} from './lottery-music-synth'

export {
  DEFAULT_MUSIC_PRESET,
  isMusicPresetId,
  MUSIC_PRESETS,
  type MusicPhase,
  type MusicPresetId,
}

export const MUSIC_PRESET_KEY = '___lottery_music_preset___'

// 从中奖名单定格起计时，庆祝段结束后回到暖场。
const REVEAL_SETTLE_MS = 5500

let audioEl: HTMLAudioElement | null = null
let synth: DynamicSynthHandle | null = null
let activePreset: MusicPresetId | null = null
let playing = false
let playGeneration = 0
let unsubStatus: (() => void) | null = null

const listeners = new Set<() => void>()

function notifyMusicChange(): void {
  listeners.forEach(fn => fn())
}

// 订阅播放状态与曲风变化（供顶栏按钮与配置面板通过 useSyncExternalStore 保持同步）
export function subscribeMusic(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function getMusicPreset(): MusicPresetId {
  try {
    const saved = localStorage.getItem(MUSIC_PRESET_KEY)
    return isMusicPresetId(saved) ? saved : DEFAULT_MUSIC_PRESET
  } catch {
    return DEFAULT_MUSIC_PRESET
  }
}

export function setMusicPreset(preset: MusicPresetId): void {
  if (!isMusicPresetId(preset)) return
  try {
    localStorage.setItem(MUSIC_PRESET_KEY, preset)
  } catch { /* 存储受限时保留内存切换能力 */ }
  if (synth && activePreset !== preset) startBuiltin(preset)
  notifyMusicChange()
}

// 停止时先锁定 revealing，奖池校验可能失败。只有揭晓后首次定格才播放庆祝段。
export function mapLotteryPhaseToMusic(phase: LotteryPhase, previous?: LotteryPhase): MusicPhase {
  if (phase === 'preparing') return 'countdown'
  if (phase === 'spinning') return 'spinning'
  if (phase === 'revealing') return 'suspense'
  if (phase === 'presenting' && previous === 'revealing') return 'reveal'
  return 'idle'
}

export function isMusicPlaying(): boolean {
  return playing
}

export function isBuiltinMusicPlaying(): boolean {
  return playing && synth !== null
}

// 直接跟随字幕起拍，避免预先按时钟猜测舞台准备耗时。
export function playMusicCount(count: number | 'prepare', seconds: number) {
  synth?.countdown(count, seconds)
}

export function playMusicBrake(seconds: number) {
  synth?.brake?.(seconds)
}

function attachStatusToSynth(handle: DynamicSynthHandle, initial: LotteryPhase): () => void {
  let previous = initial
  let active = mapLotteryPhaseToMusic(initial)
  let settleTimer: number | undefined

  function sync(next: MusicPhase): void {
    if (next === active) return
    window.clearTimeout(settleTimer)
    active = next
    handle.setPhase(next)
    if (next === 'reveal') {
      settleTimer = window.setTimeout(() => sync('idle'), REVEAL_SETTLE_MS)
    }
  }

  const unsubscribe = STATUS.subscribe(() => {
    const phase = STATUS.getPhase()
    const next = mapLotteryPhaseToMusic(phase, previous)
    previous = phase
    sync(next)
  })
  return () => {
    unsubscribe()
    window.clearTimeout(settleTimer)
  }
}

// 换曲风时按当前舞台进入对应段落。名单已经定格时从暖场开始，避免再奏一次中奖音。
function startBuiltin(preset: MusicPresetId) {
  const initial = STATUS.getPhase()
  const next = createDynamicSynth(preset, mapLotteryPhaseToMusic(initial))
  unsubStatus?.()
  synth?.stop()
  synth = next
  playing = !!next
  activePreset = next ? preset : null
  unsubStatus = next ? attachStatusToSynth(next, initial) : null
}

// 开始播放：优先自定义音乐（循环），失败或无自定义则退回内置动态 Web Audio 编曲。
export async function startMusic(): Promise<void> {
  if (playing) return
  const gen = ++playGeneration

  if (hasCustomMusic()) {
    try {
      const data = await getMusic()
      if (gen !== playGeneration) return
      if (data) {
        if (!audioEl) {
          audioEl = new Audio()
          audioEl.loop = true
          audioEl.volume = 0.65
        }
        audioEl.src = data
        await audioEl.play()
        if (gen !== playGeneration) {
          audioEl.pause()
          return
        }
        playing = true
        notifyMusicChange()
        return
      }
    } catch {
      audioEl = null
      if (gen !== playGeneration) return
      // 自定义音乐播放失败（格式不支持或自动播放被拦），退回内置配乐
    }
  }

  startBuiltin(getMusicPreset())
  notifyMusicChange()
}

export function stopMusic(): void {
  playGeneration++
  unsubStatus?.()
  unsubStatus = null
  if (audioEl) {
    try { audioEl.pause() } catch { /* 忽略 */ }
    audioEl = null
  }
  if (synth) {
    synth.stop()
    synth = null
    activePreset = null
  }
  if (playing) {
    playing = false
    notifyMusicChange()
  }
}

// 切换播放/暂停，返回切换后的播放状态
export async function toggleMusic(): Promise<boolean> {
  if (playing) {
    stopMusic()
  } else {
    await startMusic()
  }
  return playing
}

// 上传自定义音乐或恢复内置音乐时，若当前正在播放则无缝切到新音源
export async function refreshMusicSource(): Promise<void> {
  if (!playing) return
  stopMusic()
  await startMusic()
}

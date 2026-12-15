// 背景音乐优先循环播放用户上传的音频，内置乐曲用实录采样和合成乐器随抽奖进度变奏。
// 全部失败一律静默（音乐非关键功能，不阻断抽奖）。

import { previewRound } from './music-preview'
import { hasCustomMusic, getMusic } from './lottery-music-store'
import STATUS, { type LotteryPhase } from './lottery-status'
import { createDynamicSynth, type DynamicSynthHandle, type MusicPhase } from './lottery-music-synth'
import {
  DEFAULT_MUSIC_PRESET, isMusicPresetId, MUSIC_PRESETS, sceneMusic, type MusicPresetId, type ScoreId,
} from './music-presets'
import type { SceneId } from '../stage/catalog'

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
let activePreset: ScoreId | null = null
let currentScene: SceneId = 'corona'
let volatilePreset: MusicPresetId | undefined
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
  if (volatilePreset) return volatilePreset
  try {
    const saved = localStorage.getItem(MUSIC_PRESET_KEY)
    return isMusicPresetId(saved) ? saved : DEFAULT_MUSIC_PRESET
  } catch {
    return DEFAULT_MUSIC_PRESET
  }
}

export function getActiveMusicPreset(): ScoreId {
  const selected = getMusicPreset()
  return selected === 'auto' ? sceneMusic[currentScene] : selected
}

function applyChoice() {
  stopMusicPreview()
  const next = getActiveMusicPreset()
  if (synth && activePreset !== next) startBuiltin(next)
  notifyMusicChange()
}

// 由宿主在舞台真正挂载后通知。按奖项选场和加载失败回退也会经过这里。
export function syncSceneMusic(scene: SceneId) {
  if (currentScene === scene) return
  currentScene = scene
  if (getMusicPreset() === 'auto') applyChoice()
}

export function setMusicPreset(preset: MusicPresetId): void {
  if (!isMusicPresetId(preset)) return
  try {
    localStorage.setItem(MUSIC_PRESET_KEY, preset)
    volatilePreset = undefined
  } catch { volatilePreset = preset }
  applyChoice()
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
  synth?.brake(seconds)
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

// 音效和背景音乐分开开关，同一舞台的演奏只用一个时钟。最后一方退出才淡出。
// 试听使用独立播放器，不参与正式演奏的交接。
let live: { preset: ScoreId; player: DynamicSynthHandle; owners: number } | undefined

export function acquireStagePlayer(preset: ScoreId, phase: MusicPhase): DynamicSynthHandle | null {
  if (live?.preset === preset) {
    live.player.setPhase(phase)
  } else {
    const player = createDynamicSynth(preset, phase)
    if (!player) return null
    live = { preset, player, owners: 0 }
  }
  const shared = live
  shared.owners++
  let released = false
  return {
    ...shared.player,
    stop() {
      if (released) return
      released = true
      if (--shared.owners) return
      if (live === shared) live = undefined
      shared.player.stop()
    },
  }
}

// 换曲风时按当前舞台进入对应段落。名单已经定格时从暖场开始，避免再奏一次中奖音。
function startBuiltin(preset: ScoreId) {
  const initial = STATUS.getPhase()
  const next = acquireStagePlayer(preset, mapLotteryPhaseToMusic(initial))
  unsubStatus?.()
  synth?.stop()
  synth = next
  playing = !!next
  activePreset = next ? preset : null
  unsubStatus = next ? attachStatusToSynth(next, initial) : null
}

let previewLabel = ''
let endPreview: ((restore: boolean) => void) | undefined
export const getMusicPreview = () => previewLabel

export function stopMusicPreview() {
  endPreview?.(true)
}

export function startMusicPreview(): boolean {
  if (endPreview || (!STATUS.isWait() && STATUS.getPhase() !== 'transitioning')) return false
  const restoreMusic = isMusicPlaying()
  stopMusic()
  const cancel = previewRound(getActiveMusicPreset(), label => {
    previewLabel = label
    notifyMusicChange()
  }, stopMusicPreview)
  if (!cancel) {
    if (restoreMusic) void startMusic()
    return false
  }
  // 主持人关闭配置、控制窗开抽或换曲时，先释放试听的定时器，再恢复先前的音乐。
  const unsubscribe = STATUS.subscribe(() => {
    // 姓名卡待机轮播也使用 transitioning，不能把试听截断在第一次换形上。
    if (!STATUS.isWait() && STATUS.getPhase() !== 'transitioning') stopMusicPreview()
  })
  endPreview = restore => {
    endPreview = undefined
    unsubscribe()
    cancel()
    previewLabel = ''
    notifyMusicChange()
    if (restore && restoreMusic) void startMusic()
  }
  return true
}

// 开始播放：优先自定义音乐（循环），失败或无自定义则退回内置动态 Web Audio 编曲。
export async function startMusic(): Promise<void> {
  endPreview?.(false)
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

  startBuiltin(getActiveMusicPreset())
  notifyMusicChange()
}

export function stopMusic(): void {
  endPreview?.(false)
  playGeneration++
  unsubStatus?.()
  unsubStatus = null
  if (audioEl) {
    try { audioEl.pause() } catch { /* 忽略 */ }
    audioEl = null
  }
  const previous = synth
  synth = null
  activePreset = null
  try {
    if (playing) {
      playing = false
      // 滚动中先通知音效接手，保留已加速的节拍。
      notifyMusicChange()
    }
  } finally {
    previous?.stop()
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
  stopMusicPreview()
  if (!playing) return
  stopMusic()
  await startMusic()
}

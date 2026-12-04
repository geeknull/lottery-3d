// 背景音乐播放控制：优先循环播放用户上传的自定义音乐；否则使用纯 Web Audio
// 内置动态编曲引擎（零音频文件、离线可用），并订阅抽奖运行状态随「待机 / 滚动 / 开奖」实时变奏。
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

// 开奖高潮爆发持续约 5.5 秒后平滑回落到暖场能量，避免主持人发言期间持续高能轰炸
const REVEAL_SETTLE_MS = 5500

let audioEl: HTMLAudioElement | null = null
let synth: DynamicSynthHandle | null = null
let playing = false
let playGeneration = 0
let unsubStatus: (() => void) | null = null
let revealSettleTimer: number | null = null
let activeMusicPhase: MusicPhase = 'idle'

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
  if (synth) {
    synth.setPreset(preset)
  }
  notifyMusicChange()
}

// 将抽奖状态机阶段映射为音乐编曲阶段
export function mapLotteryPhaseToMusic(phase: LotteryPhase): MusicPhase {
  if (phase === 'preparing' || phase === 'spinning') return 'spinning'
  if (phase === 'revealing' || phase === 'presenting') return 'reveal'
  return 'idle'
}

export function isMusicPlaying(): boolean {
  return playing
}

function clearRevealSettle(): void {
  if (revealSettleTimer !== null) {
    clearTimeout(revealSettleTimer)
    revealSettleTimer = null
  }
}

function detachStatus(): void {
  clearRevealSettle()
  if (unsubStatus) {
    unsubStatus()
    unsubStatus = null
  }
}

function syncSynthPhase(nextPhase: MusicPhase): void {
  if (!synth) return
  // revealing -> presenting 同属 reveal 阶段，避免二次触发开奖爆发声效
  if (nextPhase === activeMusicPhase) return
  activeMusicPhase = nextPhase
  clearRevealSettle()
  synth.setPhase(nextPhase)
  if (nextPhase === 'reveal') {
    revealSettleTimer = window.setTimeout(() => {
      revealSettleTimer = null
      if (!synth) return
      // 仅将合成器平滑过渡回暖场，不改变 activeMusicPhase，避免仍在 presenting 时重复爆发
      synth.setPhase('idle')
    }, REVEAL_SETTLE_MS)
  }
}

function attachStatusToSynth(): void {
  detachStatus()
  const initialPhase = mapLotteryPhaseToMusic(STATUS.getPhase())
  activeMusicPhase = initialPhase
  if (initialPhase === 'reveal') {
    revealSettleTimer = window.setTimeout(() => {
      revealSettleTimer = null
      synth?.setPhase('idle')
    }, REVEAL_SETTLE_MS)
  }
  unsubStatus = STATUS.subscribe(() => {
    syncSynthPhase(mapLotteryPhaseToMusic(STATUS.getPhase()))
  })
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
      // 自定义音乐播放失败（格式不支持/自动播放被拦），退回内置动态合成音
    }
  }

  const initialPhase = mapLotteryPhaseToMusic(STATUS.getPhase())
  synth = createDynamicSynth(getMusicPreset(), initialPhase)
  if (synth) {
    attachStatusToSynth()
    playing = true
  } else {
    playing = false
  }
  notifyMusicChange()
}

export function stopMusic(): void {
  playGeneration++
  detachStatus()
  if (audioEl) {
    try { audioEl.pause() } catch { /* 忽略 */ }
    audioEl = null
  }
  if (synth) {
    synth.stop()
    synth = null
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

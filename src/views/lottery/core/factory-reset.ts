import lotteryConfig, { isActivityStale, REJECTED_PROGRESS_KEY } from './lottery-config'
import { clearUserConfig } from './config-store'
import { isRehearsal } from './rehearsal'
import { removeStoredItem } from './storage-remove'
import { STAGE_APPEARANCE_KEY } from './stage-appearance'
import { CUSTOM_COLORS_KEY, THEME_KEY } from './lottery-theme'
import { COUNTDOWN_KEY } from './lottery-countdown'
import { SOUND_KEY } from './lottery-sound'
import { MUSIC_PRESET_KEY } from './lottery-music'
import { COMPAT_DISMISS_KEY } from './capability-check'
import { clearImages } from './image-store'
import { clearMusic } from './lottery-music-store'

// 同一域名下可能有其他应用，只处理本项目明确持有的偏好，保留离线程序缓存。
const preferences = [
  STAGE_APPEARANCE_KEY, THEME_KEY, CUSTOM_COLORS_KEY,
  COUNTDOWN_KEY, SOUND_KEY, MUSIC_PRESET_KEY, COMPAT_DISMISS_KEY,
]

type ResetResult = { status: 'blocked' | 'complete' } | { status: 'partial'; failed: string[] }

// 必须先通过正式进度的版本检查。成功清空后本窗口不能继续使用内存中的旧名单。
export async function restoreFactorySettings(): Promise<ResetResult> {
  if (isRehearsal() || isActivityStale() || !lotteryConfig.clearLocalStorage()) return { status: 'blocked' }

  const failed: string[] = []
  if (!clearUserConfig()) failed.push('活动配置')
  if (!removeStoredItem(REJECTED_PROGRESS_KEY)) failed.push('旧进度备份')
  if (preferences.map(removeStoredItem).includes(false)) failed.push('界面或音频偏好')

  // 两个媒体库不能共用事务。等待两边各自提交后再刷新，不能因其中一个失败提前退出。
  const [images, music] = await Promise.allSettled([clearImages(), clearMusic()])
  if (images.status === 'rejected') failed.push('头像和奖品图')
  if (music.status === 'rejected') failed.push('自定义音乐')
  return failed.length ? { status: 'partial', failed } : { status: 'complete' }
}

import mitt from 'mitt'
import type { Card } from './lottery-types'

// 跨模块事件总线（场景初始化、揭晓、轮播、旋转、倒计时、存储与多窗口过期通知）
export const bus = mitt<{
  'lottery-3d-init': undefined
  'lottery-win-reveal': { prizeName: string; prizeImg?: string; winners: Card[] } // 中奖卡片飞出定格后触发（彩带庆祝 + 揭晓横幅）
  'showcase-change': undefined // 轮播展示启停（按钮高亮态同步）
  'spin-change': boolean // 球体旋转抽奖启停（主操作按钮「开始抽奖 ↔ 停！」文案同步）
  'countdown': number | { prepareMs: number } // 倒计时当前数字（n>0 数字，0=GO，-1=隐藏）
  'progress-stale': undefined // 其他窗口写入了更新的正式进度，本窗口已停止保存
  'storage-error': undefined // 抽奖进度写入 localStorage 失败（配额超限/隐私模式），提示主持人导出
}>()

import type { LotteryConfig } from './lottery-config'
import type { LotteryPhase } from './lottery-status'
import { createWinnerLabeler } from './participant-identity'

// 展示窗广播给控制窗的只读状态投影。控制窗据此渲染镜像 UI，不持有任何权威数据。
export interface PrizeSnapshot {
  id: string
  name: string
  count: number
  countRemain: number
  round: number
}

export interface StateSnapshot {
  headerTitle: string
  prizes: PrizeSnapshot[]
  currentPrizeId: string | null
  spinning: boolean
  // winnerLabels：重名者带工号或部门后缀的显示名（与 winnerNames 同序）；快照源不带名单时缺省
  lastReveal: { prizeName: string; winnerNames: string[]; winnerLabels?: string[] } | null
  phase?: LotteryPhase
  winnerGroupIndex?: number | null
  groupCount?: number
  replayAvailable?: boolean
  supportsCamera?: boolean
}

// 构建快照只需要 config 的这几个字段（不依赖方法，便于测试）；带上名单时生成重名后缀
export type SnapshotSource = Pick<LotteryConfig, 'headerTitle' | 'prizeList' | 'currentPrize' | 'drawLog'> & Partial<Pick<LotteryConfig, 'cardList'>>

// 纯函数：从 lotteryConfig（执行端权威状态）+ spinning 构建只读快照。
// lastReveal 取 drawLog 里最近一条未撤销的抽奖，控制窗用来显示"最近中奖"。
export function buildSnapshot(src: SnapshotSource, spinning: boolean, presentation: Pick<StateSnapshot, 'phase' | 'winnerGroupIndex' | 'groupCount' | 'replayAvailable' | 'supportsCamera'> = {}): StateSnapshot {
  let lastReveal: StateSnapshot['lastReveal'] = null
  const voided = new Map<string, Set<string>>()
  for (let i = src.drawLog.length - 1; i >= 0; i--) {
    const e = src.drawLog[i]
    // 倒序只统计本轮之后的作废。退回奖池后重中的人仍应正常显示。
    if (e.type === 'void') {
      const ids = voided.get(e.prizeId) ?? new Set<string>()
      for (const id of e.winnerIds) ids.add(id)
      voided.set(e.prizeId, ids)
    }
    if (e.type === 'draw' && !e.undone) {
      const invalid = voided.get(e.prizeId)
      const winners = e.winnerNames.map((name, k) => ({ name, id: e.winnerIds[k] })).filter(w => !invalid?.has(w.id))
      if (!winners.length) break
      lastReveal = { prizeName: e.prizeName, winnerNames: winners.map(w => w.name) }
      if (src.cardList) {
        const labelOf = createWinnerLabeler(src.cardList)
        const byId = new Map(src.cardList.map(card => [card.id, card]))
        lastReveal.winnerLabels = winners.map(({ id, name }) => {
          const card = byId.get(id)
          return card ? labelOf(card) : name
        })
      }
      break
    }
  }
  return {
    headerTitle: src.headerTitle,
    prizes: src.prizeList.map(p => ({
      id: p.id,
      name: p.name,
      count: p.count,
      countRemain: p.countRemain,
      round: p.round,
    })),
    currentPrizeId: src.currentPrize,
    spinning,
    lastReveal,
    ...presentation,
  }
}

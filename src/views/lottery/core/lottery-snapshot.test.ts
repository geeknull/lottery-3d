import { describe, it, expect } from 'vitest'
import { buildSnapshot } from './lottery-snapshot'
import type { SnapshotSource } from './lottery-snapshot'
import type { Prize, DrawLogEntry } from './lottery-types'

function prize(over: Partial<Prize>): Prize {
  return {
    id: 'p', name: '奖', count: 5, countRemain: 5, everyTimeGet: 1,
    detail: '', img: '', round: 0, cardListWin: [], ...over,
  }
}

function draw(over: Partial<DrawLogEntry>): DrawLogEntry {
  return { type: 'draw', at: 0, prizeId: 'p', prizeName: '奖', winnerNames: [], winnerIds: [], ...over }
}

function source(over: Partial<SnapshotSource> = {}): SnapshotSource {
  return {
    headerTitle: '幸运大抽奖',
    prizeList: [prize({ id: '特等奖', name: '特等奖', count: 5, countRemain: 3, round: 2 })],
    currentPrize: '特等奖',
    drawLog: [],
    ...over,
  }
}

describe('buildSnapshot', () => {
  it('映射标题、当前奖项、spinning', () => {
    const s = buildSnapshot(source(), true)
    expect(s.headerTitle).toBe('幸运大抽奖')
    expect(s.currentPrizeId).toBe('特等奖')
    expect(s.spinning).toBe(true)
  })

  it('prizes 只含 id/name/count/countRemain/round', () => {
    const s = buildSnapshot(source(), false)
    expect(s.prizes).toEqual([{ id: '特等奖', name: '特等奖', count: 5, countRemain: 3, round: 2 }])
  })

  it('无抽奖记录时 lastReveal 为 null', () => {
    expect(buildSnapshot(source(), false).lastReveal).toBeNull()
  })

  it('lastReveal 取最近一条未撤销的抽奖', () => {
    const s = buildSnapshot(source({
      drawLog: [
        draw({ prizeName: '三等奖', winnerNames: ['张三'] }),
        draw({ prizeName: '一等奖', winnerNames: ['李四', '王五'] }),
      ],
    }), false)
    expect(s.lastReveal).toEqual({ prizeName: '一等奖', winnerNames: ['李四', '王五'] })
  })

  it('跳过已撤销的抽奖与非 draw 条目', () => {
    const s = buildSnapshot(source({
      drawLog: [
        draw({ prizeName: '一等奖', winnerNames: ['张三'] }),
        draw({ prizeName: '二等奖', winnerNames: ['李四'], undone: true }),
        { type: 'undo', at: 0, prizeId: 'p', prizeName: '二等奖', winnerNames: ['李四'], winnerIds: ['李四'] },
      ],
    }), false)
    expect(s.lastReveal).toEqual({ prizeName: '一等奖', winnerNames: ['张三'] })
  })

  it('currentPrize 为 null 时 currentPrizeId 为 null', () => {
    expect(buildSnapshot(source({ currentPrize: null }), false).currentPrizeId).toBeNull()
  })

  it('广播准备/揭晓阶段和分组镜头状态供控制窗锁定相同操作', () => {
    const presentation = { phase: 'presenting' as const, winnerGroupIndex: 1, groupCount: 3, replayAvailable: true }
    expect(buildSnapshot(source(), false, presentation)).toMatchObject(presentation)
  })

  it('带名单时生成重名后缀，不带名单时与以前相同', () => {
    const card = (name: string, id: string, employeeId?: string) => ({ name, id, avatar: '', index: 0, row: 1, col: 1, ...(employeeId ? { employeeId } : {}) })
    const drawLog = [draw({ winnerNames: ['张伟', '李娜'], winnerIds: ['张伟-2', '李娜'] })]
    const withRoster = buildSnapshot(source({ drawLog, cardList: [card('张伟', '张伟', 'A1'), card('张伟', '张伟-2', 'A2'), card('李娜', '李娜', 'A3')] }), false)
    expect(withRoster.lastReveal).toEqual({ prizeName: '奖', winnerNames: ['张伟', '李娜'], winnerLabels: ['张伟（A2）', '李娜'] })
    expect(buildSnapshot(source({ drawLog }), false).lastReveal).toEqual({ prizeName: '奖', winnerNames: ['张伟', '李娜'] })
  })
})

it('最近中奖排除已作废身份，但同一人再次中奖可显示', () => {
  const drawLog = [
    draw({ winnerIds: ['1', '2'], winnerNames: ['阿一', '阿二'] }),
    draw({ type: 'void', winnerIds: ['2'], winnerNames: ['阿二'] }),
  ]
  const latest = () => buildSnapshot(source({ drawLog }), false).lastReveal?.winnerNames
  expect(latest()).toEqual(['阿一'])
  drawLog.push(draw({ type: 'void', winnerIds: ['1'], winnerNames: ['阿一'] }))
  expect(latest()).toBeUndefined()
  drawLog.push(draw({ winnerIds: ['2'], winnerNames: ['阿二'] }))
  expect(latest()).toEqual(['阿二'])
})

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import lotteryConfig from '../core/lottery-config'
import { useLotteryVersion } from '../core/lottery-store'
import { toggleDraw, isSpinning, tableShow, showStageLayout } from '../core/lottery-controller'
import { startShowcase, stopShowcase, isShowcaseActive } from '../core/lottery-showcase'
import { getStageAppearance } from '../core/stage-appearance'
import { voidWinner, undoLastDraw } from '../core/lottery-algorithm'
import { exportWinnersPoster } from '../core/poster'
import { createWinnerLabeler } from '../core/participant-identity'
import { setCardPrizeMark } from '../3d/3d-card-element'
import STATUS from '../core/lottery-status'
import { toast, appConfirm } from './feedback'
import { bus } from '../core/event-bus'
import type { Card } from '../core/lottery-types'
import './lottery-action.scss'

async function handleUndo() {
  if (STATUS.getStatus() !== STATUS.WAIT_LOTTERY) {
    toast('请等当前动画结束再撤销')
    return void 0
  }
  if (!lotteryConfig.drawLog.some(e => e.type === 'draw' && !e.undone)) {
    toast('没有可撤销的抽奖')
    return void 0
  }
  if (!(await appConfirm('撤销最近一轮抽奖？该轮中奖作废、名额退回，重抽会得到新的随机结果。', { confirmText: '撤销' }))) {
    return void 0
  }
  const ids = undoLastDraw()
  if (ids) {
    ids.forEach(id => setCardPrizeMark(id, false)) // 卡片墙去染色
    await tableShow() // 撤下已作废的中奖镜头和标题
    toast('已撤销最近一轮抽奖')
  }
}

async function toggleShowcase() {
  if (isShowcaseActive()) {
    stopShowcase()
    await showStageLayout(getStageAppearance().idleLayout)
  } else {
    if (STATUS.getStatus() !== STATUS.WAIT_LOTTERY) {
      toast('正在抽奖或动画中，稍后再开启轮播展示')
      return void 0
    }
    startShowcase()
  }
}

// 待作废的中奖记录
interface VoidTarget {
  prizeId: string
  prizeName: string
  card: Card
}

export default function LotteryAction({ cardScene = true, openScenes }: { cardScene?: boolean; openScenes?: () => void }) {
  const [showAllWinUserPanel, setShowAllWinUserPanel] = useState(false)
  const [voidTarget, setVoidTarget] = useState<VoidTarget | null>(null)
  const [winSearch, setWinSearch] = useState('')
  useLotteryVersion() // 中奖名单面板打开期间数据变化也能刷新
  const phase = useSyncExternalStore(STATUS.subscribe, STATUS.getPhase)
  const drawBusy = !['idle', 'presenting', 'spinning'].includes(phase)
  const prizeList = lotteryConfig.prizeList
  // 重名的中奖人附工号（无工号附部门），作废时才分得清是哪一位
  const labelOf = useMemo(() => createWinnerLabeler(lotteryConfig.cardList), [])

  // 中奖名单按姓名搜索（大名单现场作废时快速定位），不碰抽奖逻辑
  const winTerm = winSearch.trim()
  const filteredWinPrizes = prizeList
    .map(item => ({ item, matched: winTerm ? item.cardListWin.filter(u => u.name.includes(winTerm)) : item.cardListWin }))
    .filter(g => g.matched.length > 0) // 只展示有中奖人的奖项，空奖项不占空间

  async function handleVoid(returnToPool: boolean) {
    if (!voidTarget) return
    const ok = voidWinner(voidTarget.prizeId, voidTarget.card.id, returnToPool)
    if (ok) {
      setCardPrizeMark(voidTarget.card.id, false) // 卡片墙去掉中奖染色
    }
    setVoidTarget(null)
    if (ok) await tableShow()
  }

  const [showcaseOn, setShowcaseOn] = useState(isShowcaseActive())
  const [spinning, setSpinning] = useState(isSpinning())

  useEffect(() => {
    const onInit = () => STATUS.setStatusWait()
    bus.on('lottery-3d-init', onInit)
    const syncShowcase = () => setShowcaseOn(isShowcaseActive())
    bus.on('showcase-change', syncShowcase)
    const syncSpin = (v: boolean) => setSpinning(v)
    bus.on('spin-change', syncSpin)
    return () => {
      bus.off('lottery-3d-init', onInit)
      bus.off('showcase-change', syncShowcase)
      bus.off('spin-change', syncSpin)
    }
  }, [])

  return (
    <div className="lottery-action">
      <div id="menu">
        <button
          id="primaryCta"
          className={'primary-cta' + (spinning ? ' is-spinning' : '')}
          title="快捷键：空格 / 翻页笔（PageDown、B、Enter）"
          disabled={drawBusy}
          aria-busy={drawBusy}
          onClick={toggleDraw}
        >
          <span className="cta-dot" aria-hidden="true" />
          {spinning ? '停 !' : phase === 'preparing' ? '准备中…' : phase === 'revealing' ? '揭晓中…' : phase === 'transitioning' ? '调整中…' : phase === 'init' ? '舞台加载中…' : '开始抽奖'}
        </button>
        <div className="secondary-actions">
          {(cardScene || phase === 'presenting') && <button className="icon-action" title={cardScene ? '平铺展示全部卡片' : '回到待机舞台'} onClick={tableShow}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" />
              <rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" />
            </svg>
            <span>{cardScene ? '展示全部' : '回到待机'}</span>
          </button>}
          <button className="icon-action" title="查看中奖名单（可作废补抽）" onClick={() => setShowAllWinUserPanel(true)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="8" y1="6" x2="21" y2="6" /><line x1="8" y1="12" x2="21" y2="12" /><line x1="8" y1="18" x2="21" y2="18" />
              <circle cx="3.5" cy="6" r="1" /><circle cx="3.5" cy="12" r="1" /><circle cx="3.5" cy="18" r="1" />
            </svg>
            <span>展示中奖</span>
          </button>
          {cardScene ? <button className={'icon-action' + (showcaseOn ? ' active' : '')} title="待机时自动循环球体/螺旋/网格/平铺布局" onClick={toggleShowcase}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 2v6h-6" /><path d="M3 12a9 9 0 0 1 15-6.7L21 8" /><path d="M3 22v-6h6" /><path d="M21 12a9 9 0 0 1-15 6.7L3 16" />
            </svg>
            <span>{showcaseOn ? '停止轮播' : '轮播展示'}</span>
          </button> : <button type="button" className="icon-action" onClick={openScenes} title="切换场景，保留本轮结果">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="3" /><path d="M4 17l5-6 4 4 3-3 5 5" /><circle cx="15" cy="9" r="1" />
            </svg>
            <span>切换场景</span>
          </button>}
          <button className="icon-action" disabled={drawBusy || spinning} title="撤销最近一轮抽奖，名额退回可重抽" onClick={handleUndo}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 14L4 9l5-5" /><path d="M4 9h11a6 6 0 0 1 0 12h-4" />
            </svg>
            <span>撤销</span>
          </button>
        </div>
      </div>
      {showAllWinUserPanel && createPortal(
        <div className="show-all-win-user" role="dialog" aria-modal="true" aria-label="中奖名单">
          <div className="win-panel-card">
            <button type="button" className="close-btn" aria-label="关闭" onClick={() => { setShowAllWinUserPanel(false); setVoidTarget(null); setWinSearch('') }}>✖</button>
            <div className="win-panel-tools">
              <input
                className="win-search"
                type="search"
                placeholder="搜索中奖人姓名…"
                value={winSearch}
                onChange={e => setWinSearch(e.target.value)}
              />
              <button
                className="export-poster-btn"
                onClick={() => { if (!exportWinnersPoster()) toast('还没有中奖记录') }}
              >导出喜报图</button>
            </div>
            <div className="win-panel-body">
              {filteredWinPrizes.length === 0 && (
                <div className="win-empty">{winTerm ? `没有匹配「${winTerm}」的中奖人` : '还没有中奖记录'}</div>
              )}
              {filteredWinPrizes.map(({ item, matched }, index) => (
                <div className="prize-win-item" key={index}>
                  <div className="prize-win-header">
                    <span className="prize-name">{item.name}</span>
                    <span className="prize-count-badge">{matched.length} 人</span>
                  </div>
                  <div className="prize-win-user">
                    {matched.map((user, userIndex) => (
                      <span className="prize-win-user-name" key={userIndex}>
                        {labelOf(user)}
                        <button
                          type="button"
                          className="void-btn"
                          disabled={drawBusy || spinning}
                          title="作废此中奖（名额退回，可补抽）"
                          aria-label={`作废 ${item.name} ${labelOf(user)} 的中奖`}
                          onClick={() => setVoidTarget({ prizeId: item.id, prizeName: item.name, card: user })}
                        >✖</button>
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            {voidTarget && (
              <div className="void-confirm">
                <p>
                  作废「{voidTarget.prizeName} - {labelOf(voidTarget.card)}」的中奖记录？
                  名额将退回该奖项，可重新抽取。
                </p>
                <div className="void-confirm-btns">
                  <button onClick={() => handleVoid(true)}>作废，TA 回到奖池</button>
                  <button onClick={() => handleVoid(false)}>作废，TA 不再参与</button>
                  <button onClick={() => setVoidTarget(null)}>取消</button>
                </div>
              </div>
            )}
          </div>
        </div>,
        document.body,
      )}
    </div>
  )
}

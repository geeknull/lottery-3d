import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import '../3d/origin-main.css'
import '../3d/origin-periodictable.css'
import '../3d/lottery-custom.css'
import '../3d/lottery-3d.scss'
import { mountStage } from '../stage/host'
import type { SceneId } from '../stage/catalog'
import lotteryConfig from '../core/lottery-config'
import { resetView } from '../core/lottery-controller'
import STATUS from '../core/lottery-status'
import { setIdleAllowed } from '../3d/idle-orbit'
import './scene-stage.scss'
import LotteryWinBanner from './LotteryWinBanner'
import LotteryPresentationControls from './LotteryPresentationControls'

interface Props {
  cardScene: boolean
  onScene: (id: SceneId) => void
  children?: ReactNode // 盖在舞台上的玩法层
}

export default function Lottery3d({ cardScene, onScene, children }: Props) {
  const [resetting, setResetting] = useState(false)
  const status = useSyncExternalStore(STATUS.subscribe, STATUS.getStatus)
  const phase = useSyncExternalStore(STATUS.subscribe, STATUS.getPhase)

  useEffect(() => mountStage(document.getElementById('container')!, lotteryConfig, onScene), [onScene])
  useEffect(() => { if (cardScene) setIdleAllowed(phase === 'idle') }, [cardScene, phase])

  async function handleResetView() {
    if (resetting || status !== STATUS.WAIT_LOTTERY) return
    setResetting(true)
    try {
      await resetView()
    } finally {
      setResetting(false)
    }
  }

  return (
    <div className={'lottery-3d-wrap' + (cardScene ? '' : ' is-painted')}>
      {cardScene && <div className="stage-lights" aria-hidden="true">
        <div className="stage-light-cone" />
        <div className="stage-light-halo" />
        <div className="stage-ceremonial-ring" />
        <div className="stage-vignette" />
      </div>}
      <LotteryWinBanner visible={cardScene} />
      <div id="container"></div>
      {children}
      <LotteryPresentationControls />
      {cardScene && <div className="lottery-view-controls">
        <span className="lottery-view-hint">
          <span className="sphere-batch-hint">共 {lotteryConfig.cardList.length} 人，球面分批展示 · </span>
          拖拽旋转 · 滚轮缩放
        </span>
        <button
          id="resetView"
          type="button"
          className="lottery-view-reset"
          onClick={handleResetView}
          disabled={resetting || status !== STATUS.WAIT_LOTTERY}
          aria-label="视角复位"
          aria-keyshortcuts="R"
          aria-busy={resetting}
          title="恢复居中视角，保留当前布局和抽奖结果（R）"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <path d="M4 10a8 8 0 1 1 1 7M4 4v6h6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>{resetting ? '复位中…' : '视角复位'}</span>
          <kbd aria-hidden="true">R</kbd>
        </button>
      </div>}
    </div>
  )
}

import lotteryConfig from '../core/lottery-config'
import { useLotteryVersion } from '../core/lottery-store'
import type { LotteryPhase } from '../core/lottery-status'
import { upcomingDraw } from '../stage/data'

export default function EvolutionPrize({ phase }: { phase: LotteryPhase }) {
  useLotteryVersion()
  if (phase === 'revealing' || phase === 'presenting') return null
  const prize = lotteryConfig.getCurrentPrize() ?? lotteryConfig.prizeList.at(-1)
  const { title, count } = upcomingDraw(prize, lotteryConfig.cardListRemainAll.length)
  return <div className="evolution-prize">
    <strong title={title}>{title}</strong>
    <span>{count ? `本轮 ${count} 位` : '本轮已抽完'}</span>
  </div>
}

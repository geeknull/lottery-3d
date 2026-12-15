import { GO_MS, STEP_MS, revealDurationMs } from './heartbeat-timing'
import { prepareMs, type ScoreId } from './music-presets'
import { createDynamicSynth } from './lottery-music-synth'

// 试听仅向独立的音频实例发拍点。没有舞台指令、名单、随机数或结果写入。
export function previewRound(id: ScoreId, show: (stage: string) => void, finish: () => void) {
  const player = createDynamicSynth(id, 'idle')
  if (!player) return null
  const rise = prepareMs(id)
  const reveal = revealDurationMs('standard')
  const cues: [string, number, () => void][] = [
    ['暖场', 5000, () => {}],
    ['蓄势', rise, () => {
      player.setPhase('countdown')
      player.countdown('prepare', rise / 1000)
    }],
    ...[3, 2, 1].map((n): [string, number, () => void] =>
      ['倒数 ' + n, STEP_MS, () => player.countdown(n, STEP_MS / 1000)]),
    ['GO', GO_MS, () => player.countdown(0, GO_MS / 1000)],
    ['滚动', 5000, () => player.setPhase('spinning')],
    ['揭晓', reveal, () => {
      player.setPhase('suspense')
      player.brake(reveal / 1000)
    }],
    ['中奖', 5500, () => player.setPhase('reveal')],
  ]
  let timer: number
  function next(index: number) {
    if (index === cues.length) return finish()
    const [name, duration, play] = cues[index]
    play()
    show(name)
    timer = window.setTimeout(() => next(index + 1), duration)
  }
  next(0)
  return () => {
    window.clearTimeout(timer)
    player.stop()
  }
}

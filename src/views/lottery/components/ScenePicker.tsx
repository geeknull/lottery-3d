import { useEffect, useRef, useSyncExternalStore } from 'react'
import lotteryConfig from '../core/lottery-config'
import { useLotteryVersion } from '../core/lottery-store'
import { getStageAppearance, sceneForPrize, subscribeStageAppearance, updateStageAppearance } from '../core/stage-appearance'
import { W, H, type Person } from '../stage/art'
import { drawing } from '../stage/drawing'
import { SCENES, type SceneId, isSceneId } from '../stage/catalog'
import { loadPainter } from '../stage/registry'

const sample: Person = { id: '', name: '嘉宾', label: '嘉宾', avatar: '' }

// 缩略图只画一帧，不创建舞台、不读取名单、不解码现场照片。
function Preview({ id }: { id: SceneId }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let present = true
    const canvas = ref.current!
    const c = canvas.getContext('2d')
    if (!c) return
    c.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0)
    if (id === 'original') {
      c.fillStyle = '#061521'
      c.fillRect(0, 0, W, H)
      for (let i = 0; i < 150; i++) {
        const y = i / 75 - 1
        const r = Math.sqrt(1 - y * y)
        c.fillStyle = Math.cos(i * 2.4) > 0 ? '#54e4dd' : '#164354'
        c.fillRect(769 + Math.sin(i * 2.4) * 412 * r, 410 + y * 390, 62, 78)
      }
      return
    }
    void loadPainter(id).then(create => {
      if (!present) return
      create(drawing(c, () => null))({
        title: '一等奖', gift: '', event: '年会', elapsed: 800, count: 1, person: () => sample, population: 100,
        winners: [], phase: 'idle', spin: 0, reveal: 0, reduced: true, compact: true, low: true,
      })
    }).catch(() => { /* 离线分块缺失时仍可通过场景名称选择 */ })
    return () => { present = false }
  }, [id])
  return <canvas ref={ref} width="208" height="117" aria-hidden="true" />
}

export default function ScenePicker({ locked }: { locked: boolean }) {
  useLotteryVersion()
  const prefs = useSyncExternalStore(subscribeStageAppearance, getStageAppearance)
  const prize = lotteryConfig.getCurrentPrize()
  const selected = sceneForPrize(prize?.id, prefs)
  const separate = !!prize && isSceneId(prefs.sceneByPrize[prize.id])

  function choose(id: SceneId, byPrize = separate) {
    if (!prize || !byPrize) {
      updateStageAppearance({ sceneId: id })
      return
    }
    updateStageAppearance({ sceneByPrize: { ...prefs.sceneByPrize, [prize.id]: id } })
  }

  return <section className="drawer-group scene-picker">
    <h3>{separate ? '本奖项场景' : '全场默认场景'}</h3>
    {prize && <label className="drawer-toggle">
      <input type="checkbox" checked={separate} disabled={locked} onChange={e => {
        if (e.target.checked) return choose(selected, true)
        const sceneByPrize = { ...prefs.sceneByPrize }
        delete sceneByPrize[prize.id]
        updateStageAppearance({ sceneByPrize })
      }} />
      <span>为「{prize.name}」单独设置</span>
    </label>}
    <div className="scene-options" role="group" aria-label="舞台场景">
      {SCENES.map(({ id, name }) => <button key={id} type="button" data-scene-id={id}
        aria-pressed={id === selected} disabled={locked} onClick={() => choose(id)}>
        <Preview id={id} />
        <span>{name}</span>
      </button>)}
    </div>
    {locked && <p className="drawer-hint">演出结束后可切换场景</p>}
  </section>
}

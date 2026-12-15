import { useEffect, useRef, useSyncExternalStore } from 'react'
import lotteryConfig from '../core/lottery-config'
import { useLotteryVersion } from '../core/lottery-store'
import { getStageAppearance, sceneForPrize, subscribeStageAppearance, updateStageAppearance } from '../core/stage-appearance'
import { W, H, type Art, type Person } from '../stage/art'
import { drawing } from '../stage/drawing'
import { SCENES, type SceneId, isSceneId } from '../stage/catalog'
import { loadPainter } from '../stage/registry'
import type { EvolutionFrame } from '../3d/evolution-art'

const sample: Person = { id: '', name: '嘉宾', label: '嘉宾', avatar: '' }

function evolutionPreview({ c, line, dot }: Art, art: typeof import('../3d/evolution-art')) {
  const x = W / 2, y = H / 2, radius = 352
  const frame: EvolutionFrame = {
    width: W, height: H, radius, layout: 'sphere', spinning: false, winners: 0, low: true, stars: true,
  }
  art.paintBackdrop(c, frame)
  dot(x, y, radius, '#03172a')
  // 越靠球面边缘，姓名卡越窄，保留正面的多彩头像。
  const colors = ['#84a4fd', '#51cacf', '#dc946a', '#b493f4']
  for (let row = -4; row <= 4; row++) {
    const lat = row * .34
    const scale = Math.cos(lat)
    const count = Math.ceil(6 * scale)
    const width = radius * scale * Math.PI / (2 * count) * .82
    for (let col = -count + 1; col < count; col++) {
      const lng = col * Math.PI / (2 * count)
      const cx = x + radius * scale * Math.sin(lng)
      const cy = y + radius * Math.sin(lat)
      const w = width * Math.cos(lng), h = 99 * scale
      c.fillStyle = '#126077'
      c.fillRect(cx - w / 2, cy - h / 2, w, h)
      dot(cx, cy - h * .08, Math.min(w, h) * .3, colors[(row + col + 12) % colors.length])
      line(cx - w * .27, cy + h * .32, cx + w * .27, cy + h * .32, '#c1ffff', 6)
    }
  }
  art.paintRim(c, frame)
}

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
    const preview = id === 'evolution' ? import('../3d/evolution-art').then(art => {
      if (present) evolutionPreview(drawing(c, () => null), art)
    }) : loadPainter(id).then(create => {
      if (!present) return
      create(drawing(c, () => null))({
        title: '一等奖', gift: '', event: '年会', elapsed: 800, count: 1, person: () => sample, population: 100,
        winners: [], phase: 'idle', spin: 0, reveal: 0, reduced: true, compact: true, low: true,
      })
    })
    void preview.catch(() => { /* 离线分块缺失时仍可通过场景名称选择 */ })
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
    <div className="drawer-row scene-scope">
      <h3>{separate ? '本奖项场景' : '全场默认场景'}</h3>
      {prize && <label className="drawer-toggle" title={`为「${prize.name}」单独设置`}>
        <span>为「<span className="scope-prize">{prize.name}</span>」单独设置</span>
        <input type="checkbox" checked={separate} disabled={locked} onChange={e => {
          if (e.target.checked) return choose(selected, true)
          const sceneByPrize = { ...prefs.sceneByPrize }
          delete sceneByPrize[prize.id]
          updateStageAppearance({ sceneByPrize })
        }} />
      </label>}
    </div>
    <div className="scene-options" role="group" aria-label="舞台场景">
      {SCENES.map(({ id, name }) => <button key={id} type="button" data-scene-id={id} aria-label={name}
        aria-pressed={id === selected} disabled={locked} onClick={() => choose(id)}>
        <Preview id={id} />
        <span>{name}</span>
        {id === selected && <svg className="scene-check" width="17" height="17" viewBox="0 0 18 18" aria-hidden="true">
          <path d="m4 9 3 3 7-7" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>}
      </button>)}
    </div>
    {locked && <p className="drawer-hint">演出结束后可切换场景</p>}
  </section>
}

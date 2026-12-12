import { spherePoints } from './3d-card-coord'
import { objects, targets } from './3d-core'

// 大名单的卡片在球面上轮换同一组位置。所有卡片仍保留本人的索引、DOM 和揭晓目标。
export function mountSphereBatches(host: HTMLElement) {
  const full = targets.sphere
  const count = full.length
  const size = Math.ceil(count / Math.ceil(count / 300))
  const seats = spherePoints(size)
  const current = seats.map((_, index) => index)
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  targets.sphere = full.map((_, index) => seats[index % size])
  for (let i = size; i < count; i++) objects[i].element.classList.add('off-sphere')
  let step = 0
  let next = 0
  let active = false
  return {
    update(time: number, sphere: boolean, phase: string | undefined) {
      if (sphere !== active) {
        active = sphere
        host.toggleAttribute('data-sphere-batches', active)
        next = 0
      }
      if (!active || reduced?.matches || (phase !== 'idle' && phase !== 'spinning')) return
      // 分四次替换，避免同时刷新整个球面。刹停后保留当前背景。
      const interval = phase === 'spinning' ? 240 : 1000
      if (!next || next > time + interval) next = time + interval
      if (time < next) return
      next = time + interval
      for (let seat = step; seat < size; seat += 4) {
        const prev = current[seat]
        const index = prev + size < count ? prev + size : seat
        objects[prev].element.classList.add('off-sphere')
        objects[index].element.classList.remove('off-sphere')
        current[seat] = index
      }
      step = (step + 1) % 4
    },
    dispose() {
      host.removeAttribute('data-sphere-batches')
      for (const object of objects) object.element.classList.remove('off-sphere')
      targets.sphere = full
    },
  }
}

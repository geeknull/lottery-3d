import type { Card, Prize } from '../core/lottery-types'
import { createWinnerLabeler } from '../core/participant-identity'
import type { Person } from './art'

const empty: Person = { id: '', name: '', label: '', avatar: '' }

// 两种渲染方式的舞台提示都沿用旧配置的小数名额规则。
export function upcomingDraw(prize: Prize | undefined, population: number) {
  return {
    title: prize?.name ?? '',
    count: prize ? Math.max(0, Math.ceil(Math.min(prize.countRemain, prize.everyTimeGet, population))) : 0,
  }
}

// 只向绘图层投影显示字段。每次准备时固定候选顺序，揭晓期间不会被扣减后的奖池替换。
export function stageData(cards: readonly Card[]) {
  const labelOf = createWinnerLabeler(cards)
  const people = new Map(cards.map(card => [card.id, {
    id: card.id, name: card.name, avatar: card.avatar, label: labelOf(card),
  }]))
  const person = (card: Card) => people.get(card.id) ?? empty
  return {
    person,
    candidates(prize: Prize | undefined, pool: readonly Card[]) {
      const roster = pool.map(person)
      return {
        ...upcomingDraw(prize, roster.length),
        population: roster.length,
        person: (i: number) => roster[(Math.floor(i) % roster.length + roster.length) % roster.length] ?? empty,
      }
    },
  }
}

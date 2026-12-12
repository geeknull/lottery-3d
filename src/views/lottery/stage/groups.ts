// 总览保留流水顺序。近景等量切分，13 位分成 5、4、4 三组。
export const WINNER_GROUP_SIZE = 6

export function winnerGroup<T>(winners: readonly T[], page: number | null): T[] {
  if (page === null || !winners.length) return winners.slice()
  const groups = Math.ceil(winners.length / WINNER_GROUP_SIZE)
  const index = Math.min(groups - 1, Math.max(0, Math.floor(page)))
  const size = Math.floor(winners.length / groups)
  const extra = winners.length % groups
  const start = index * size + Math.min(index, extra)
  return winners.slice(start, start + size + (index < extra ? 1 : 0))
}

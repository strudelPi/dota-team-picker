import { needValue } from './balance'
import type { NeedContext } from './balance'
import { comfort, unavailableHeroes, vsValue, withValue } from './scoring'
import type { DraftState, HeroId, Matchups, Player, Weights } from './types'

/** Most heroes tried per player. Normal pools hold at most 10, so only open slots are cut. */
const MAX_OPTIONS = 12

export interface Comp {
  /** player id -> hero, including heroes that are already picked */
  picks: Record<string, HeroId>
  score: number
}

/**
 * Finds the best full line-ups still reachable: every player without a pick gets a hero
 * from their own pool. Tries every combination (at most 10^5 with pools of 10).
 * Players whose pool has no free hero left are left out of the line-up.
 * Large pools (open slots) are cut to their best heroes first, to keep the search quick.
 */
export function bestComps(
  players: Player[],
  draft: DraftState,
  matchups: Matchups,
  weights: Weights,
  topN = 3,
  needs?: NeedContext,
): Comp[] {
  const taken = unavailableHeroes(draft)

  const soloScore = (player: Player, hero: HeroId) => {
    let counter = 0
    for (const enemy of draft.enemy) counter += vsValue(matchups, hero, enemy)
    return (
      weights.counter * counter +
      weights.comfort * comfort(player, hero) +
      needValue(needs, hero, player.position)
    )
  }
  const pairScore = (a: HeroId, b: HeroId) => weights.synergy * withValue(matchups, a, b)

  const chosen: HeroId[] = []
  const chosenBy: string[] = []
  let baseScore = 0
  for (const player of players) {
    const hero = draft.picks[player.id]
    if (hero === undefined) continue
    baseScore += soloScore(player, hero)
    for (const other of chosen) baseScore += pairScore(hero, other)
    chosen.push(hero)
    chosenBy.push(player.id)
  }

  const open = players
    .filter((p) => draft.picks[p.id] === undefined)
    .map((player) => ({
      player,
      options: player.pool
        .filter((hero) => !taken.has(hero))
        .map((hero) => ({ hero, solo: soloScore(player, hero) }))
        .sort((a, b) => b.solo - a.solo)
        .slice(0, MAX_OPTIONS),
    }))
    .filter((slot) => slot.options.length > 0)
    .sort((a, b) => a.options.length - b.options.length)

  if (chosen.length === 0 && open.length === 0) return []

  const best: Comp[] = []
  const record = (score: number) => {
    if (best.length === topN && score <= best[best.length - 1].score) return
    const picks: Record<string, HeroId> = {}
    chosenBy.forEach((playerId, i) => (picks[playerId] = chosen[i]))
    best.push({ picks, score })
    best.sort((a, b) => b.score - a.score)
    if (best.length > topN) best.pop()
  }

  const search = (slot: number, score: number) => {
    if (slot === open.length) return record(score)
    const { player, options } = open[slot]
    for (const { hero, solo } of options) {
      if (chosen.includes(hero)) continue
      let next = score + solo
      for (const other of chosen) next += pairScore(hero, other)
      chosen.push(hero)
      chosenBy.push(player.id)
      search(slot + 1, next)
      chosen.pop()
      chosenBy.pop()
    }
  }
  search(0, baseScore)
  return best
}

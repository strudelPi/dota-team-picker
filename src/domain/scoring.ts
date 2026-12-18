import { needParts } from './balance'
import type { NeedContext, NeedPart } from './balance'
import type { DraftState, HeroId, Matchups, Matrix, Player, Weights } from './types'

export const DEFAULT_WEIGHTS: Weights = { counter: 1, synergy: 1, comfort: 0.5 }

export interface ScorePart {
  kind: 'vs' | 'with'
  heroId: HeroId
  value: number
}

export interface HeroScore {
  heroId: HeroId
  total: number
  counter: number
  synergy: number
  comfort: number
  /** Points for qualities the user asked for more of. */
  need: number
  needs: NeedPart[]
  parts: ScorePart[]
  available: boolean
}

function cell(m: Matrix, a: HeroId, b: HeroId): number {
  return m[a]?.[b] ?? 0
}

export function vsValue(m: Matchups, hero: HeroId, enemy: HeroId): number {
  return cell(m.vs, hero, enemy)
}

/** Synergy of a pair, averaged over both directions so the result is symmetric. */
export function withValue(m: Matchups, a: HeroId, b: HeroId): number {
  const ab = m.with[a]?.[b]
  const ba = m.with[b]?.[a]
  if (ab === undefined) return ba ?? 0
  if (ba === undefined) return ab
  return (ab + ba) / 2
}

/**
 * How comfortable a player is on a hero, in percentage points:
 * their win rate pulled toward 50% for small samples, plus up to 2 points for recent practice.
 * For an open slot it is the hero's public win rate in that position instead.
 */
export function comfort(player: Player, hero: HeroId): number {
  if (player.strength) return player.strength[hero] ?? 0
  const s = player.stats[hero]
  if (!s || s.games <= 0) return 0
  const prior = 20
  const winDelta = ((s.wins + prior / 2) / (s.games + prior) - 0.5) * 100
  const practice = 2 * Math.min(1, s.recentGames / 15)
  return winDelta + practice
}

export function unavailableHeroes(draft: DraftState): Set<HeroId> {
  return new Set([...draft.enemy, ...draft.bans, ...Object.values(draft.picks)])
}

export function scoreHero(
  player: Player,
  hero: HeroId,
  draft: DraftState,
  matchups: Matchups,
  weights: Weights,
  needContext?: NeedContext,
): HeroScore {
  const parts: ScorePart[] = []
  let counter = 0
  for (const enemy of draft.enemy) {
    const value = vsValue(matchups, hero, enemy)
    counter += value
    parts.push({ kind: 'vs', heroId: enemy, value })
  }
  let synergy = 0
  for (const [playerId, ally] of Object.entries(draft.picks)) {
    if (playerId === player.id) continue
    const value = withValue(matchups, hero, ally)
    synergy += value
    parts.push({ kind: 'with', heroId: ally, value })
  }
  const comfortValue = comfort(player, hero)
  const needs = needParts(needContext, hero, player.position)
  const need = needs.reduce((sum, part) => sum + part.value, 0)
  return {
    heroId: hero,
    counter,
    synergy,
    comfort: comfortValue,
    need,
    needs,
    total:
      weights.counter * counter + weights.synergy * synergy + weights.comfort * comfortValue + need,
    parts,
    available: !unavailableHeroes(draft).has(hero),
  }
}

/** The player's pool, best pick first; heroes that are already taken or banned go last. */
export function rankPool(
  player: Player,
  draft: DraftState,
  matchups: Matchups,
  weights: Weights,
  needContext?: NeedContext,
): HeroScore[] {
  return player.pool
    .map((hero) => scoreHero(player, hero, draft, matchups, weights, needContext))
    .sort((a, b) => Number(b.available) - Number(a.available) || b.total - a.total)
}

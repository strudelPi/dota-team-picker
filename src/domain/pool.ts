import type { HeroId, PlayerStats } from './types'

export interface PoolCandidate {
  heroId: HeroId
  games: number
  wins: number
  recentGames: number
  score: number
}

/** Lower bound of the 95% Wilson interval: a win rate that is cautious about small samples. */
export function wilsonLowerBound(wins: number, games: number): number {
  if (games <= 0) return 0
  const z = 1.96
  const p = wins / games
  const denom = 1 + (z * z) / games
  const centre = p + (z * z) / (2 * games)
  const margin = z * Math.sqrt((p * (1 - p)) / games + (z * z) / (4 * games * games))
  return (centre - margin) / denom
}

const MIN_GAMES = 3

/** Ranks a player's heroes by recent play and cautious win rate. Best first. */
export function suggestPool(stats: PlayerStats, limit = 20): PoolCandidate[] {
  const rows = Object.entries(stats)
    .map(([id, s]) => ({ heroId: Number(id), ...s }))
    .filter((r) => r.games >= MIN_GAMES)
  const maxRecent = Math.max(1, ...rows.map((r) => r.recentGames))
  return rows
    .map((r) => ({
      heroId: r.heroId,
      games: r.games,
      wins: r.wins,
      recentGames: r.recentGames,
      score: 0.6 * (r.recentGames / maxRecent) + 0.4 * wilsonLowerBound(r.wins, r.games),
    }))
    .sort((a, b) => b.score - a.score || b.games - a.games)
    .slice(0, limit)
}

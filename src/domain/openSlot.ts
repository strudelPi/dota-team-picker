import type { HeroMeta } from './balance'
import type { HeroId, Player, Position } from './types'

/** A slot nobody is assigned to: no heroes in the pool. Any hero of the position can fill it. */
export function isOpenSlot(player: Pick<Player, 'pool'>): boolean {
  return player.pool.length === 0
}

/** Heroes that are commonly played in a position, most picked first. */
export function positionHeroes(meta: HeroMeta, position: Position): HeroId[] {
  return Object.entries(meta.heroes)
    .map(([id, profile]) => ({ hero: Number(id), stats: profile.positions[position] }))
    .filter(({ stats }) => stats && stats.share >= 0.15 && stats.pickRate >= 0.004)
    .sort((a, b) => b.stats.pickRate - a.stats.pickRate)
    .map(({ hero }) => hero)
}

/**
 * Replaces every open slot by a stand-in whose pool is all heroes of that position and whose
 * "comfort" is the hero's public win rate there. Real players are returned unchanged.
 */
export function fillOpenSlots(players: Player[], meta: HeroMeta | null): Player[] {
  if (!meta) return players
  return players.map((player) => {
    if (!isOpenSlot(player)) return player
    const pool = positionHeroes(meta, player.position)
    const strength: Record<string, number> = {}
    for (const hero of pool) {
      strength[hero] = meta.heroes[hero].positions[player.position].winDelta
    }
    return { ...player, pool, stats: {}, strength }
  })
}

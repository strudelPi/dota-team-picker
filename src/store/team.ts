import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { DEFAULT_WEIGHTS } from '../domain/scoring'
import { MAX_POOL, TEAM_SIZE } from '../domain/types'
import type { HeroId, Player, Position, Weights } from '../domain/types'

function defaultPlayers(): Player[] {
  return Array.from({ length: TEAM_SIZE }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Player ${i + 1}`,
    position: (i + 1) as Position,
    accountId: '',
    pool: [],
    stats: {},
  }))
}

/** Reads a team file. Throws with a readable message when the content is not a team. */
export function parseTeam(json: string): Player[] {
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch {
    throw new Error('The file is not valid JSON.')
  }
  const list = (data as { players?: unknown })?.players
  if (!Array.isArray(list) || list.length !== TEAM_SIZE) {
    throw new Error(`The file must contain exactly ${TEAM_SIZE} players.`)
  }
  return list.map((raw, i) => {
    const p = (raw ?? {}) as Partial<Player>
    const position = Number(p.position)
    return {
      id: `p${i + 1}`,
      name: typeof p.name === 'string' && p.name ? p.name : `Player ${i + 1}`,
      position: (position >= 1 && position <= 5 ? Math.trunc(position) : i + 1) as Position,
      accountId: typeof p.accountId === 'string' ? p.accountId : '',
      pool: Array.isArray(p.pool)
        ? [...new Set(p.pool.filter((h): h is HeroId => Number.isInteger(h)))].slice(0, MAX_POOL)
        : [],
      stats: p.stats && typeof p.stats === 'object' ? p.stats : {},
      statsPosition:
        typeof p.statsPosition === 'number' && p.statsPosition >= 1 && p.statsPosition <= 5
          ? p.statsPosition
          : null,
    }
  })
}

interface TeamStore {
  players: Player[]
  weights: Weights
  /** Bans are hidden and ignored unless this is on. */
  useBans: boolean
  updatePlayer: (id: string, patch: Partial<Omit<Player, 'id'>>) => void
  toggleHero: (id: string, hero: HeroId) => void
  setPlayers: (players: Player[]) => void
  setWeights: (weights: Weights) => void
  setUseBans: (useBans: boolean) => void
}

export const useTeamStore = create<TeamStore>()(
  persist(
    (set) => ({
      players: defaultPlayers(),
      weights: DEFAULT_WEIGHTS,
      useBans: false,
      updatePlayer: (id, patch) =>
        set((s) => ({ players: s.players.map((p) => (p.id === id ? { ...p, ...patch } : p)) })),
      toggleHero: (id, hero) =>
        set((s) => ({
          players: s.players.map((p) => {
            if (p.id !== id) return p
            if (p.pool.includes(hero)) return { ...p, pool: p.pool.filter((h) => h !== hero) }
            if (p.pool.length >= MAX_POOL) return p
            return { ...p, pool: [...p.pool, hero] }
          }),
        })),
      setPlayers: (players) => set({ players }),
      setWeights: (weights) => set({ weights }),
      setUseBans: (useBans) => set({ useBans }),
    }),
    {
      name: 'dota-team-picker/team',
      version: 1,
      partialize: (s) => ({ players: s.players, weights: s.weights, useBans: s.useBans }),
    },
  ),
)

export type HeroId = number

export interface Hero {
  id: HeroId
  name: string
  img: string
  roles: string[]
  attr: string
}

/** Win-rate deltas in percentage points, keyed by hero id. */
export type Matrix = Record<string, Record<string, number>>

export interface Matchups {
  source: 'stratz' | 'opendota'
  syncedAt: string
  /** vs[a][b] > 0 means hero a does well against hero b. */
  vs: Matrix
  /** with[a][b] > 0 means heroes a and b do well on the same team. */
  with: Matrix
}

export interface HeroStat {
  games: number
  wins: number
  recentGames: number
  recentWins: number
}

export type PlayerStats = Record<string, HeroStat>

export type Position = 1 | 2 | 3 | 4 | 5

export interface Player {
  id: string
  name: string
  position: Position
  accountId: string
  pool: HeroId[]
  stats: PlayerStats
  /** Position the stats are limited to; null = all positions; undefined = no stats loaded. */
  statsPosition?: Position | null
}

export interface DraftState {
  enemy: HeroId[]
  bans: HeroId[]
  /** player id -> picked hero */
  picks: Record<string, HeroId>
}

export interface Weights {
  counter: number
  synergy: number
  comfort: number
}

export const MAX_POOL = 10
export const TEAM_SIZE = 5

export const POSITION_LABELS: Record<Position, string> = {
  1: 'Carry',
  2: 'Mid',
  3: 'Offlane',
  4: 'Soft support',
  5: 'Hard support',
}

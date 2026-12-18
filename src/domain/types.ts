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
  /**
   * Only set on the stand-in for an open slot (see openSlot.ts): the public win rate minus 50
   * of each hero in this position, used where a real player's own record would be.
   */
  strength?: Record<string, number>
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

/** Whether the player has a real name, as opposed to none or the old "Player 3" default. */
export function hasName(player: Pick<Player, 'name'>): boolean {
  const name = player.name.trim()
  return name !== '' && !/^Player \d+$/.test(name)
}

/** What to call a player in the interface: their name, or their position when they have none. */
export function displayName(player: Pick<Player, 'name' | 'position'>): string {
  return hasName(player) ? player.name.trim() : POSITION_LABELS[player.position]
}

/** Second line under a player's name: the position, without repeating it when it is the name. */
export function positionNote(player: Pick<Player, 'name' | 'position'>): string {
  return hasName(player)
    ? `${player.position} · ${POSITION_LABELS[player.position]}`
    : `Position ${player.position}`
}

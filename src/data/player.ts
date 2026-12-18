import type { PlayerStats, Position } from '../domain/types'
import { fetchPlayerStats, fetchUsername } from './opendota'

const STRATZ_PROXY = `${import.meta.env.BASE_URL}api/stratz`
const RECENT_DAYS = 90

interface StratzRow {
  heroId: number
  matchCount: number
  winCount: number
}

/**
 * Games per hero in one position, from Stratz through the local proxy (see vite.config.ts).
 * Returns null when the proxy is not set up, i.e. there is no STRATZ_TOKEN in .env.
 */
async function fetchPositionStats(accountId: string, position: Position): Promise<PlayerStats | null> {
  const since = Math.floor(Date.now() / 1000) - RECENT_DAYS * 86400
  const rows = (alias: string, filter = '') =>
    `${alias}: heroesPerformance(request: {positionIds: [POSITION_${position}], take: 50000${filter}}, take: 300) { heroId matchCount winCount }`
  const query = `{ player(steamAccountId: ${Number(accountId)}) { ${rows('all')} ${rows('recent', `, startDateTime: ${since}`)} } }`

  let res: Response
  try {
    res = await fetch(STRATZ_PROXY, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query }),
    })
  } catch {
    return null
  }
  const isJson = res.headers.get('content-type')?.includes('json') ?? false
  if (res.status === 404 || (res.ok && !isJson)) return null
  if (res.status === 429) throw new Error('Stratz rate limit reached, try again in a minute.')
  if (!res.ok) throw new Error(`Stratz answered with HTTP ${res.status}. Check the token in .env.`)

  const body = (await res.json()) as {
    data?: { player?: { all?: StratzRow[]; recent?: StratzRow[] } | null }
    errors?: { message: string }[]
  }
  if (body.errors?.length) throw new Error(`Stratz: ${body.errors[0].message}`)

  const stats: PlayerStats = {}
  for (const row of body.data?.player?.all ?? []) {
    if (row.matchCount > 0) {
      stats[row.heroId] = { games: row.matchCount, wins: row.winCount, recentGames: 0, recentWins: 0 }
    }
  }
  for (const row of body.data?.player?.recent ?? []) {
    const entry = stats[row.heroId]
    if (entry && row.matchCount > 0) {
      entry.recentGames = row.matchCount
      entry.recentWins = row.winCount
    }
  }
  return stats
}

export interface LoadedStats {
  stats: PlayerStats
  /** The position the stats are limited to, or null when they cover all positions. */
  statsPosition: Position | null
  /** Steam name, when it could be read. */
  username?: string
}

/** Per-position stats from Stratz when available, otherwise all-position stats from OpenDota. */
export async function loadPlayerStats(accountId: string, position: Position): Promise<LoadedStats> {
  const [byPosition, username] = await Promise.all([
    fetchPositionStats(accountId, position),
    fetchUsername(accountId),
  ])
  if (byPosition) return { stats: byPosition, statsPosition: position, username }
  return { stats: await fetchPlayerStats(accountId), statsPosition: null, username }
}

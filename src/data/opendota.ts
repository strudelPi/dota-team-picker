import type { PlayerStats } from '../domain/types'

const API = 'https://api.opendota.com/api'
const STEAM64_BASE = 76561197960265728n
const RECENT_DAYS = 90

/**
 * Accepts a Steam32 account id, a Steam64 id, or a Dotabuff / OpenDota / Stratz profile URL.
 * Returns the Steam32 account id, or null when nothing usable is found.
 */
export function parseAccountId(input: string): string | null {
  const text = input.trim()
  const fromUrl = text.match(/players\/(\d+)/)
  const digits = fromUrl ? fromUrl[1] : /^\d+$/.test(text) ? text : null
  if (!digits) return null
  if (digits.length >= 17) {
    const id = BigInt(digits) - STEAM64_BASE
    return id > 0n ? id.toString() : null
  }
  return digits
}

export function dotabuffUrl(accountId: string): string {
  return `https://www.dotabuff.com/players/${accountId}`
}

interface HeroRow {
  hero_id: number
  games: number
  win: number
}

async function heroRows(accountId: string, query = ''): Promise<HeroRow[]> {
  const res = await fetch(`${API}/players/${accountId}/heroes${query}`)
  if (res.status === 429) throw new Error('OpenDota rate limit reached, try again in a minute.')
  if (!res.ok) throw new Error(`OpenDota answered with HTTP ${res.status}.`)
  return (await res.json()) as HeroRow[]
}

/** All-time and last-90-days games per hero. Empty when the profile is private or unknown. */
export async function fetchPlayerStats(accountId: string): Promise<PlayerStats> {
  const [allTime, recent] = await Promise.all([
    heroRows(accountId),
    heroRows(accountId, `?date=${RECENT_DAYS}`),
  ])
  const stats: PlayerStats = {}
  for (const row of allTime) {
    if (row.games > 0) {
      stats[row.hero_id] = { games: row.games, wins: row.win, recentGames: 0, recentWins: 0 }
    }
  }
  for (const row of recent) {
    const entry = stats[row.hero_id]
    if (entry && row.games > 0) {
      entry.recentGames = row.games
      entry.recentWins = row.win
    }
  }
  return stats
}

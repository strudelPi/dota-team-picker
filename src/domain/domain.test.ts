import { describe, expect, it } from 'vitest'
import { parseAccountId } from '../data/opendota'
import { parseTeam } from '../store/team'
import { bestComps } from './comp'
import { suggestPool, wilsonLowerBound } from './pool'
import { DEFAULT_WEIGHTS, comfort, rankPool, scoreHero, withValue } from './scoring'
import type { DraftState, Matchups, Player, Position } from './types'

const matchups: Matchups = {
  source: 'stratz',
  syncedAt: '',
  vs: { 1: { 100: 3, 101: -2 }, 2: { 100: -1 }, 3: { 100: 1 } },
  with: { 1: { 11: 2 }, 11: { 1: 4 }, 2: { 12: 1 } },
}

function player(id: string, pool: number[], stats: Player['stats'] = {}): Player {
  return { id, name: id, position: Number(id.slice(1)) as Position, accountId: '', pool, stats }
}

const empty: DraftState = { enemy: [], bans: [], picks: {} }

describe('pool', () => {
  it('is cautious about small samples', () => {
    expect(wilsonLowerBound(2, 2)).toBeLessThan(wilsonLowerBound(60, 100))
    expect(wilsonLowerBound(0, 0)).toBe(0)
  })

  it('ranks recently played heroes first and drops barely played ones', () => {
    const result = suggestPool({
      1: { games: 100, wins: 50, recentGames: 0, recentWins: 0 },
      2: { games: 40, wins: 22, recentGames: 20, recentWins: 11 },
      3: { games: 2, wins: 2, recentGames: 2, recentWins: 2 },
    })
    expect(result.map((c) => c.heroId)).toEqual([2, 1])
  })

  it('respects the limit', () => {
    const stats = Object.fromEntries(
      Array.from({ length: 30 }, (_, i) => [i + 1, { games: 10, wins: 5, recentGames: i, recentWins: 0 }]),
    )
    expect(suggestPool(stats, 20)).toHaveLength(20)
  })
})

describe('scoring', () => {
  it('ranks the counter to the enemy pick first', () => {
    const p = player('p1', [2, 1, 3])
    const ranked = rankPool(p, { ...empty, enemy: [100] }, matchups, DEFAULT_WEIGHTS)
    expect(ranked.map((s) => s.heroId)).toEqual([1, 3, 2])
    expect(ranked[0].parts).toEqual([{ kind: 'vs', heroId: 100, value: 3 }])
  })

  it('adds up counters and synergies and ignores the own pick as an ally', () => {
    const p = player('p1', [1])
    const draft = { enemy: [100, 101], bans: [], picks: { p1: 5, p2: 11 } }
    const score = scoreHero(p, 1, draft, matchups, DEFAULT_WEIGHTS)
    expect(score.counter).toBe(1)
    expect(score.synergy).toBe(3)
    expect(score.total).toBe(4)
  })

  it('averages synergy over both directions and falls back to one side', () => {
    expect(withValue(matchups, 1, 11)).toBe(3)
    expect(withValue(matchups, 12, 2)).toBe(1)
    expect(withValue(matchups, 7, 8)).toBe(0)
  })

  it('applies weights', () => {
    const p = player('p1', [1])
    const score = scoreHero(p, 1, { ...empty, enemy: [100] }, matchups, { counter: 2, synergy: 1, comfort: 1 })
    expect(score.total).toBe(6)
  })

  it('puts taken heroes last', () => {
    const p = player('p1', [1, 2])
    const ranked = rankPool(p, { enemy: [100], bans: [1], picks: {} }, matchups, DEFAULT_WEIGHTS)
    expect(ranked.map((s) => [s.heroId, s.available])).toEqual([
      [2, true],
      [1, false],
    ])
  })

  it('rewards a proven hero over an unknown one', () => {
    const p = player('p1', [1, 2], { 1: { games: 100, wins: 60, recentGames: 15, recentWins: 9 } })
    expect(comfort(p, 1)).toBeGreaterThan(5)
    expect(comfort(p, 2)).toBe(0)
  })
})

describe('bestComps', () => {
  const players = [player('p1', [1, 2]), player('p2', [11, 12]), player('p3', [1])]

  it('returns nothing for an empty team', () => {
    expect(bestComps([player('p1', [])], empty, matchups, DEFAULT_WEIGHTS)).toEqual([])
  })

  it('finds the best line-up without using a hero twice', () => {
    const comps = bestComps(players, empty, matchups, DEFAULT_WEIGHTS)
    // p3 can only play hero 1, so p1 must take hero 2; with hero 12 that pair is worth 1,
    // but hero 1 + hero 11 is worth 3.
    expect(comps[0]).toEqual({ picks: { p3: 1, p1: 2, p2: 11 }, score: 3 })
    for (const comp of comps) {
      const heroes = Object.values(comp.picks)
      expect(new Set(heroes).size).toBe(heroes.length)
    }
    expect(comps.map((c) => c.score)).toEqual([...comps.map((c) => c.score)].sort((a, b) => b - a))
  })

  it('never suggests banned or enemy heroes and keeps existing picks', () => {
    const draft = { enemy: [11], bans: [1], picks: { p1: 2 } }
    const comps = bestComps(players, draft, matchups, DEFAULT_WEIGHTS)
    expect(comps).toHaveLength(1)
    // p3 has no free hero left and is left out
    expect(comps[0].picks).toEqual({ p1: 2, p2: 12 })
    expect(comps[0].score).toBe(1)
  })

  it('accounts for enemy picks', () => {
    const comps = bestComps([player('p1', [1, 2])], { ...empty, enemy: [100] }, matchups, DEFAULT_WEIGHTS)
    expect(comps.map((c) => [c.picks.p1, c.score])).toEqual([
      [1, 3],
      [2, -1],
    ])
  })

  it('handles five full pools', () => {
    const big = Array.from({ length: 5 }, (_, i) =>
      player(`p${i + 1}`, Array.from({ length: 10 }, (_, j) => i * 10 + j + 1)),
    )
    const comps = bestComps(big, empty, matchups, DEFAULT_WEIGHTS)
    expect(comps).toHaveLength(3)
    expect(comps[0].picks.p1).toBe(1)
    expect(comps[0].picks.p2).toBe(11)
  })
})

describe('input parsing', () => {
  it('reads account ids from ids and profile links', () => {
    expect(parseAccountId(' 86745912 ')).toBe('86745912')
    expect(parseAccountId('https://www.dotabuff.com/players/86745912/heroes')).toBe('86745912')
    expect(parseAccountId('https://www.opendota.com/players/86745912')).toBe('86745912')
    expect(parseAccountId('76561198047011640')).toBe('86745912')
    expect(parseAccountId('my nickname')).toBeNull()
  })

  it('validates team files', () => {
    expect(() => parseTeam('nope')).toThrow('JSON')
    expect(() => parseTeam('{"players":[]}')).toThrow('5 players')
    const team = parseTeam(
      JSON.stringify({ players: [{ name: 'A', position: 3, pool: [1, 1, 'x', 2] }, { statsPosition: 4 }, {}, {}, {}] }),
    )
    expect(team[0]).toMatchObject({ id: 'p1', name: 'A', position: 3, pool: [1, 2], statsPosition: null })
    expect(team[1].statsPosition).toBe(4)
    expect(team[4]).toMatchObject({ id: 'p5', name: 'Player 5', position: 5, pool: [] })
  })
})

import { describe, expect, it } from 'vitest'
import { parseAccountId } from '../data/opendota'
import { useCompsStore } from '../store/comps'
import { parseTeam } from '../store/team'
import { NEED_WEIGHT, needParts, needValue, positionProfile, teamBalance } from './balance'
import type { HeroMeta } from './balance'
import { bestComps } from './comp'
import { fillOpenSlots, isOpenSlot, positionHeroes } from './openSlot'
import { suggestPool, wilsonLowerBound } from './pool'
import { DEFAULT_WEIGHTS, comfort, rankPool, scoreHero, withValue } from './scoring'
import {
  buildSlots,
  explainPick,
  familiarCandidates,
  findTeamComps,
  potentialCandidates,
} from './teamComps'
import { displayName, positionNote } from './types'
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

describe('player labels', () => {
  it('uses the name, or the position when there is no real name', () => {
    expect(displayName({ name: ' Miro ', position: 2 })).toBe('Miro')
    expect(positionNote({ name: 'Miro', position: 2 })).toBe('2 · Mid')
    for (const name of ['', '  ', 'Player 4']) {
      expect(displayName({ name, position: 3 })).toBe('Offlane')
      expect(positionNote({ name, position: 3 })).toBe('Position 3')
    }
    expect(displayName({ name: 'Player One', position: 1 })).toBe('Player One')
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
    expect(team[4]).toMatchObject({ id: 'p5', name: '', position: 5, pool: [] })
  })
})

describe('team balance and team comps', () => {
  const stats = (physical: number, magical: number, control: number, tower: number) => ({
    matches: 10000,
    share: 0.5,
    pickRate: 0.02,
    winDelta: 0,
    physical,
    magical,
    control,
    tower,
  })
  const hero = (
    roles: Record<string, number>,
    ranged: boolean,
    s: ReturnType<typeof stats>,
    extra: Partial<ReturnType<typeof stats>> = {},
  ) => ({ roles, ranged, positions: { 1: { ...s, ...extra }, 2: { ...s, ...extra } } })
  const meta: HeroMeta = {
    syncedAt: '',
    typical: { control: 200, tower: 200 },
    heroes: {
      // 1/2: physical carries, 3: magical ranged controller, 4: durable initiator
      1: hero({ CARRY: 3 }, false, stats(100, 0, 0, 150)),
      2: hero({ CARRY: 3 }, false, stats(100, 0, 0, 150), { winDelta: 4 }),
      3: hero({ CARRY: 2 }, true, stats(0, 100, 200, 50)),
      4: hero({ DURABLE: 3, INITIATOR: 3 }, true, stats(50, 50, 100, 0)),
      5: hero({}, true, stats(10, 10, 0, 0), { share: 0.05, winDelta: 9 }),
    },
  }
  const noSynergy: Matchups = { source: 'stratz', syncedAt: '', vs: {}, with: {} }
  const options = { synergyWeight: 1, individualWeight: 1, balanceWeight: 20, count: 5 }

  it('scores a mixed team higher than a one-sided one', () => {
    const mixed = teamBalance(meta, [
      { hero: 1, position: 1 },
      { hero: 3, position: 2 },
    ])
    const oneSided = teamBalance(meta, [
      { hero: 1, position: 1 },
      { hero: 2, position: 2 },
    ])
    expect(mixed.score).toBeGreaterThan(oneSided.score)
    const item = (key: string) => oneSided.items.find((i) => i.key === key)!
    expect(item('damage').value).toBe(0)
    expect(item('control').value).toBe(0)
    expect(item('push').value).toBe(1)
    expect(item('late').value).toBe(1)
    expect(item('range').value).toBe(0.5)
  })

  it('falls back to the main position for heroes that are rare in a position', () => {
    expect(positionProfile(meta, 1, 5)?.physical).toBe(100)
    expect(positionProfile(meta, 99, 1)).toBeUndefined()
  })

  it('prefers the balanced line-up when individual values are equal', () => {
    const p1 = player('p1', [1])
    const p2 = player('p2', [2, 3])
    const slots = [p1, p2].map((p) => ({ player: p, candidates: familiarCandidates(p, meta) }))
    const comps = findTeamComps(slots, noSynergy, meta, options)
    expect(comps[0].picks).toEqual({ p1: 1, p2: 3 })
    expect(comps[0].score).toBeCloseTo(20 * comps[0].balance.score)
    expect(comps[0].balance.score).toBeGreaterThan(comps[1].balance.score)
  })

  it('returns line-ups that differ in at least two heroes', () => {
    const slots = ['p1', 'p2', 'p3'].map((id) => {
      const p = player(id, [1, 2, 3, 4, 6, 7])
      return { player: p, candidates: familiarCandidates(p, meta) }
    })
    const comps = findTeamComps(slots, noSynergy, meta, options)
    expect(comps.length).toBeGreaterThan(1)
    for (const [i, a] of comps.entries()) {
      const heroes = Object.values(a.picks)
      expect(new Set(heroes).size).toBe(3)
      for (const b of comps.slice(0, i)) {
        const replaced = heroes.filter((h) => !Object.values(b.picks).includes(h))
        expect(replaced.length).toBeGreaterThanOrEqual(2)
      }
    }
  })

  it('builds familiar candidates from most played heroes and the pool', () => {
    const p = player('p1', [4], {
      1: { games: 50, wins: 30, recentGames: 0, recentWins: 0 },
      2: { games: 20, wins: 10, recentGames: 15, recentWins: 8 },
      3: { games: 2, wins: 2, recentGames: 2, recentWins: 2 },
    })
    expect(familiarCandidates(p, meta).map((c) => c.hero)).toEqual([2, 1, 4])
  })

  it('locks and avoids heroes per player', () => {
    const played = { games: 20, wins: 10, recentGames: 0, recentWins: 0 }
    const p1 = player('p1', [1, 3], { 1: played })
    const p2 = player('p2', [1, 3, 4])
    const heroesOf = (slots: { candidates: { hero: number }[] }[]) =>
      slots.map((s) => s.candidates.map((c) => c.hero))

    const free = buildSlots([p1, p2], meta)
    expect(heroesOf(free.familiar)).toEqual([[1, 3], [1, 3, 4]])
    expect(heroesOf(free.potential)).toEqual([[2], [2]])

    const fixed = buildSlots([p1, p2], meta, { p1: { locked: 4 }, p2: { avoided: [3] } })
    // p1 only has the locked hero, even though it is outside their pool; p2 loses it and hero 3
    expect(heroesOf(fixed.familiar)).toEqual([[4], [1]])
    expect(fixed.familiar[0].candidates[0].locked).toBe(true)
    expect(heroesOf(fixed.potential)).toEqual([[4], [2]])
    const comps = findTeamComps(fixed.familiar, noSynergy, meta, options)
    expect(comps.map((c) => c.picks)).toEqual([{ p1: 4, p2: 1 }])

    // avoiding a known hero does not turn it into a hero worth learning
    const avoided = buildSlots([p1], meta, { p1: { avoided: [1, 2] } })
    expect(heroesOf(avoided.familiar)).toEqual([[3]])
    expect(heroesOf(avoided.potential)).toEqual([[]])
  })

  it('keeps lock and avoid choices consistent', () => {
    const store = useCompsStore
    store.getState().clear()
    store.getState().toggleAvoid('p1', 7)
    store.getState().toggleLock('p1', 7)
    expect(store.getState().constraints.p1).toEqual({ locked: 7, avoided: [] })
    store.getState().toggleLock('p2', 7)
    expect(store.getState().constraints.p1?.locked).toBeUndefined()
    expect(store.getState().constraints.p2?.locked).toBe(7)
    store.getState().toggleAvoid('p2', 7)
    expect(store.getState().constraints.p2).toEqual({ locked: undefined, avoided: [7] })
    store.getState().toggleAvoid('p2', 7)
    expect(store.getState().constraints.p2?.avoided).toEqual([])
    store.getState().toggleLock('p2', 8)
    store.getState().toggleLock('p2', 8)
    expect(store.getState().constraints.p2?.locked).toBeUndefined()
  })

  it('explains why a hero is in a line-up', () => {
    const team = [player('p1', []), player('p2', []), player('p3', [])]
    const picks = { p1: 1, p2: 3, p3: 4 }
    const synergy: Matchups = { ...noSynergy, with: { 3: { 1: 2, 4: -1 } } }
    const controller = explainPick(picks, team, 'p2', synergy, meta, 2)
    expect(controller.synergies).toEqual([
      { hero: 1, value: 4 },
      { hero: 4, value: -2 },
    ])
    expect(controller.synergy).toBe(2)
    expect(controller.adds).toEqual([
      "67% of the team's stuns and disables",
      "67% of the team's magical damage",
      'Late game: 2 of 3 role points',
      'One of two ranged heroes',
    ])
    expect(explainPick(picks, team, 'p1', synergy, meta, 1).adds).toEqual([
      "75% of the team's tower damage",
      "67% of the team's physical damage",
      'Late game: 3 of 3 role points',
      'The only melee hero',
    ])
    expect(explainPick(picks, team, 'p9', synergy, meta, 1)).toEqual({ synergies: [], synergy: 0, adds: [] })
  })

  describe('asking for more of something', () => {
    // Every hero has pickRate 0.02 in positions 1 and 2, so the average hero of either
    // position has control (0 + 0 + 200 + 100 + 0) / 5 = 60 and an average team has 120.
    const control = { meta, keys: ['control' as const] }

    it('rates heroes against the usual hero of their position', () => {
      expect(needParts(undefined, 3, 1)).toEqual([])
      expect(needParts({ meta, keys: [] }, 3, 1)).toEqual([])
      expect(needValue(control, 3, 1)).toBeCloseTo((NEED_WEIGHT * (200 - 60)) / 120)
      expect(needValue(control, 1, 1)).toBeCloseTo((NEED_WEIGHT * (0 - 60)) / 120)
      const both = needParts({ meta, keys: ['initiation', 'control'] }, 4, 2)
      expect(both.map((p) => p.key)).toEqual(['control', 'initiation'])
      expect(both[1].value).toBeGreaterThan(0)
    })

    it('moves stunners up in the draft suggestions and line-ups', () => {
      const p = player('p1', [1, 3])
      const draft = { ...empty, enemy: [100] }
      // hero 1 counters the enemy by 3 points, hero 3 by 1
      expect(rankPool(p, draft, matchups, DEFAULT_WEIGHTS)[0].heroId).toBe(1)
      const ranked = rankPool(p, draft, matchups, DEFAULT_WEIGHTS, control)
      expect(ranked[0].heroId).toBe(3)
      expect(ranked[0].total).toBeCloseTo(ranked[0].need + 1)
      expect(ranked[0].needs[0].phrase).toBe('stuns and disables')
      expect(bestComps([p], draft, matchups, DEFAULT_WEIGHTS)[0].picks.p1).toBe(1)
      expect(bestComps([p], draft, matchups, DEFAULT_WEIGHTS, 3, control)[0].picks.p1).toBe(3)
    })

    it('moves team comps towards what was asked for', () => {
      const p1 = player('p1', [3])
      const p2 = player('p2', [1, 2, 4])
      const slots = [p1, p2].map((p) => ({ player: p, candidates: familiarCandidates(p, meta) }))
      const plain = findTeamComps(slots, noSynergy, meta, options)
      const sturdy = findTeamComps(slots, noSynergy, meta, { ...options, needs: ['frontline'] })
      expect(plain[0].picks.p2).toBe(1)
      expect(plain[0].need).toBe(0)
      // hero 4 is the only durable one
      expect(sturdy[0].picks.p2).toBe(4)
      expect(sturdy[0].need).toBeGreaterThan(0)
      expect(sturdy[0].score).toBeCloseTo(
        sturdy[0].synergy + sturdy[0].individual + sturdy[0].need + 20 * sturdy[0].balance.score,
      )
    })
  })

  describe('open slots', () => {
    it('lists the heroes commonly played in a position', () => {
      // hero 5 is rarely played in these positions (share 5%)
      expect(positionHeroes(meta, 1)).toEqual([1, 2, 3, 4])
      expect(positionHeroes(meta, 5)).toEqual([])
    })

    it('fills an empty spot with all heroes of the position', () => {
      const real = player('p1', [1])
      const gone = player('p2', [])
      expect(isOpenSlot(gone)).toBe(true)
      expect(fillOpenSlots([real, gone], null)).toEqual([real, gone])
      const [same, standIn] = fillOpenSlots([real, gone], meta)
      expect(same).toBe(real)
      expect(standIn.pool).toEqual([1, 2, 3, 4])
      // valued by public win rate instead of a personal record
      expect(comfort(standIn, 2)).toBe(4)
      expect(comfort(standIn, 1)).toBe(0)

      // the draft works with it: hero 1 is taken, hero 2 is the strongest of the rest
      const comps = bestComps([same, standIn], empty, noSynergy, DEFAULT_WEIGHTS)
      expect(comps[0].picks).toEqual({ p1: 1, p2: 2 })
      const ranked = rankPool(standIn, { ...empty, picks: { p1: 1 } }, noSynergy, DEFAULT_WEIGHTS)
      expect(ranked.filter((s) => s.available).map((s) => s.heroId)).toEqual([2, 3, 4])
    })

    it('offers the heroes of the position in team comps', () => {
      const real = player('p1', [1])
      const gone = player('p2', [])
      const slots = buildSlots([real, gone], meta, { p2: { avoided: [3] } })
      expect(slots.familiar[1].candidates.map((c) => [c.hero, c.value, c.open])).toEqual([
        [2, 4, true],
        [1, 0, true],
        [4, 0, true],
      ])
      expect(slots.potential[1].candidates).toEqual(slots.familiar[1].candidates)
      const comps = findTeamComps(slots.familiar, noSynergy, meta, options)
      expect(Object.keys(comps[0].picks).sort()).toEqual(['p1', 'p2'])
      // a locked hero still wins over the open list
      const locked = buildSlots([real, gone], meta, { p2: { locked: 5 } })
      expect(locked.familiar[1].candidates.map((c) => c.hero)).toEqual([5])
    })
  })

  it('suggests strong, unplayed heroes that fit the position', () => {
    const p = player('p1', [], { 1: { games: 30, wins: 15, recentGames: 0, recentWins: 0 } })
    const result = potentialCandidates(p, meta, new Set([3]))
    // 1 is well known, 3 is excluded, 4 does not win more than half its games,
    // 5 is hardly ever played in this position
    expect(result.map((c) => c.hero)).toEqual([2])
    expect(result[0].value).toBe(4)
  })
})

import {
  FEATURE_COUNT,
  balanceContributions,
  balanceOf,
  needValue,
  balanceScore,
  heroFeatures,
  positionProfile,
} from './balance'
import type { Balance, HeroMeta, NeedKey } from './balance'
import { isOpenSlot, positionHeroes } from './openSlot'
import { comfort, withValue } from './scoring'
import type { HeroId, Matchups, Player } from './types'

export interface Candidate {
  hero: HeroId
  /** Individual value of this hero for this player, in percentage points. */
  value: number
  games: number
  wins: number
  /** Public win rate of the hero in the player's position, minus 50. */
  metaDelta: number
  /** Fixed for this player by the user. */
  locked?: boolean
  /** The slot has no player: this is one of all heroes of the position. */
  open?: boolean
}

export interface Slot {
  player: Player
  candidates: Candidate[]
}

export interface TeamComp {
  picks: Record<string, HeroId>
  score: number
  synergy: number
  individual: number
  /** Points for qualities the user asked for more of. */
  need: number
  balance: Balance
}

const MIN_FAMILIAR_GAMES = 5
/** Fewer games than this in the position counts as "not played much". */
export const UNFAMILIAR_BELOW = 10

function candidate(player: Player, hero: HeroId, meta: HeroMeta, value: number): Candidate {
  const stat = player.stats[hero]
  return {
    hero,
    value,
    games: stat?.games ?? 0,
    wins: stat?.wins ?? 0,
    metaDelta: positionProfile(meta, hero, player.position)?.winDelta ?? 0,
  }
}

/**
 * Heroes the player really plays: the most played ones from their stats (recent games count
 * triple), plus anything in their pool. Valued by the player's own record.
 */
export function familiarCandidates(
  player: Player,
  meta: HeroMeta,
  exclude: Set<HeroId> = new Set(),
  limit = 10,
): Candidate[] {
  const played = Object.entries(player.stats)
    .filter(([id, s]) => s.games >= MIN_FAMILIAR_GAMES && !exclude.has(Number(id)))
    .sort(([, a], [, b]) => b.recentGames * 3 + b.games - (a.recentGames * 3 + a.games))
    .slice(0, limit)
    .map(([id]) => Number(id))
  const pool = player.pool.filter((hero) => !exclude.has(hero))
  const heroes = [...new Set([...played, ...pool])].slice(0, limit + 2)
  return heroes.map((hero) => candidate(player, hero, meta, comfort(player, hero)))
}

/**
 * Heroes the player has hardly played but that win a lot in the player's position right now.
 * Only heroes that are actually played in that position and win more than half their games
 * there are considered.
 */
export function potentialCandidates(
  player: Player,
  meta: HeroMeta,
  exclude: Set<HeroId>,
  limit = 10,
): Candidate[] {
  const rows: Candidate[] = []
  for (const [id, profile] of Object.entries(meta.heroes)) {
    const hero = Number(id)
    const stats = profile.positions[player.position]
    if (!stats || stats.share < 0.15 || stats.pickRate < 0.004 || stats.winDelta <= 0) continue
    if (exclude.has(hero) || (player.stats[hero]?.games ?? 0) >= UNFAMILIAR_BELOW) continue
    rows.push(candidate(player, hero, meta, stats.winDelta))
  }
  return rows.sort((a, b) => b.value - a.value).slice(0, limit)
}

const OPEN_SLOT_LIMIT = 12

/** What the user fixed for one player on the Team comps tab. */
export interface Constraint {
  locked?: HeroId
  avoided?: HeroId[]
}

/**
 * Candidate lists for both kinds of line-up. A locked hero becomes the player's only candidate
 * and is not offered to anyone else; avoided heroes are left out for that player and the next
 * best heroes take their place. A slot with no pool and no stats is open: it gets the heroes
 * commonly played in that position.
 */
export function buildSlots(
  players: Player[],
  meta: HeroMeta,
  constraints: Record<string, Constraint | undefined> = {},
): { familiar: Slot[]; potential: Slot[] } {
  const lockedHeroes = players
    .map((p) => constraints[p.id]?.locked)
    .filter((hero): hero is HeroId => hero !== undefined)
  const openSlots = players.filter(
    (p) => isOpenSlot(p) && Object.keys(p.stats).length === 0 && constraints[p.id]?.locked === undefined,
  ).length
  const familiar: Slot[] = []
  const potential: Slot[] = []
  for (const player of players) {
    const { locked, avoided = [] } = constraints[player.id] ?? {}
    if (locked !== undefined) {
      const metaDelta = positionProfile(meta, locked, player.position)?.winDelta ?? 0
      familiar.push({
        player,
        candidates: [{ ...candidate(player, locked, meta, comfort(player, locked)), locked: true }],
      })
      potential.push({
        player,
        candidates: [{ ...candidate(player, locked, meta, metaDelta), locked: true }],
      })
      continue
    }
    const unavailable = new Set([...avoided, ...lockedHeroes])
    if (isOpenSlot(player) && Object.keys(player.stats).length === 0) {
      // Nobody plays here: offer the heroes of the position, valued by public win rate.
      // One open slot can use them all; with several, only the strongest keep the search quick.
      const candidates = positionHeroes(meta, player.position)
        .filter((hero) => !unavailable.has(hero))
        .map((hero) => {
          const c = candidate(player, hero, meta, 0)
          return { ...c, value: c.metaDelta, open: true }
        })
        .sort((a, b) => b.value - a.value)
        .slice(0, openSlots === 1 ? undefined : OPEN_SLOT_LIMIT)
      familiar.push({ player, candidates })
      potential.push({ player, candidates })
      continue
    }
    familiar.push({ player, candidates: familiarCandidates(player, meta, unavailable) })
    // A hero the player knows stays out of "worth learning" even when it is avoided.
    const known = familiarCandidates(player, meta).map((c) => c.hero)
    potential.push({
      player,
      candidates: potentialCandidates(player, meta, new Set([...known, ...unavailable])),
    })
  }
  return { familiar, potential }
}

export interface SearchOptions {
  synergyWeight: number
  individualWeight: number
  /** Points a perfectly balanced team gets over a team with no balance at all. */
  balanceWeight: number
  count: number
  /** Qualities to favour, see NEEDS in balance.ts. */
  needs?: NeedKey[]
}

/**
 * Ordinary teams score roughly 75-95% balance, so 60 makes that spread worth about 12 points:
 * as much as a clearly better set of hero synergies.
 */
export const DEFAULT_BALANCE_WEIGHT = 60

/**
 * Tries every combination of one candidate per slot and returns the best line-ups.
 * Results differ from each other in at least two heroes, so the list shows real alternatives.
 */
export function findTeamComps(
  slots: Slot[],
  matchups: Matchups,
  meta: HeroMeta,
  options: SearchOptions,
): TeamComp[] {
  const needContext = { meta, keys: options.needs ?? [] }
  const open = slots
    .filter((slot) => slot.candidates.length > 0)
    .map((slot) => ({
      player: slot.player,
      options: slot.candidates.map((c) => ({
        hero: c.hero,
        solo: options.individualWeight * c.value,
        need: needValue(needContext, c.hero, slot.player.position),
        features: heroFeatures(meta, c.hero, slot.player.position),
      })),
    }))
  if (open.length === 0) return []

  const KEEP = 300
  let kept: { heroes: HeroId[]; score: number }[] = []
  let threshold = -Infinity
  const chosen: HeroId[] = []
  const totals = new Array<number>(FEATURE_COUNT).fill(0)

  const search = (index: number, score: number) => {
    if (index === open.length) {
      const total = score + options.balanceWeight * balanceScore(totals, meta)
      if (total <= threshold) return
      kept.push({ heroes: [...chosen], score: total })
      if (kept.length >= KEEP * 2) {
        kept.sort((a, b) => b.score - a.score)
        kept = kept.slice(0, KEEP)
        threshold = kept[kept.length - 1].score
      }
      return
    }
    for (const option of open[index].options) {
      if (chosen.includes(option.hero)) continue
      let next = score + option.solo + option.need
      for (const other of chosen) {
        next += options.synergyWeight * withValue(matchups, option.hero, other)
      }
      chosen.push(option.hero)
      for (let i = 0; i < FEATURE_COUNT; i++) totals[i] += option.features[i]
      search(index + 1, next)
      for (let i = 0; i < FEATURE_COUNT; i++) totals[i] -= option.features[i]
      chosen.pop()
    }
  }
  search(0, 0)
  kept.sort((a, b) => b.score - a.score)

  // "Different" means at least two heroes are replaced (one, for teams of two). Swapping the
  // same heroes between players does not count.
  const minChanges = Math.min(2, Math.max(1, open.length - 1))
  const picked: { heroes: HeroId[]; score: number }[] = []
  for (const comp of kept) {
    const distinct = picked.every(
      (other) => comp.heroes.filter((hero) => !other.heroes.includes(hero)).length >= minChanges,
    )
    if (distinct) picked.push(comp)
    if (picked.length === options.count) break
  }

  return picked.map(({ heroes, score }) => {
    const picks: Record<string, HeroId> = {}
    const sums = new Array<number>(FEATURE_COUNT).fill(0)
    let individual = 0
    let need = 0
    let synergy = 0
    heroes.forEach((hero, i) => {
      const option = open[i].options.find((o) => o.hero === hero)!
      picks[open[i].player.id] = hero
      individual += option.solo
      need += option.need
      option.features.forEach((v, f) => (sums[f] += v))
      for (const other of heroes.slice(0, i)) {
        synergy += options.synergyWeight * withValue(matchups, hero, other)
      }
    })
    return { picks, score, synergy, individual, need, balance: balanceOf(sums, meta) }
  })
}

export interface PickExplanation {
  /** Weighted synergy with each other hero of the line-up, best first. */
  synergies: { hero: HeroId; value: number }[]
  synergy: number
  /** What the hero adds to the team's balance. */
  adds: string[]
}

/** Why a player's hero fits a line-up: its synergies there and what it adds to the balance. */
export function explainPick(
  picks: Record<string, HeroId>,
  players: Player[],
  playerId: string,
  matchups: Matchups,
  meta: HeroMeta,
  synergyWeight: number,
): PickExplanation {
  const team = players
    .filter((p) => picks[p.id] !== undefined)
    .map((p) => ({ id: p.id, hero: picks[p.id], position: p.position }))
  const own = team.find((m) => m.id === playerId)
  if (!own) return { synergies: [], synergy: 0, adds: [] }
  const synergies = team
    .filter((m) => m.id !== playerId)
    .map((m) => ({ hero: m.hero, value: synergyWeight * withValue(matchups, own.hero, m.hero) }))
    .sort((a, b) => b.value - a.value)
  return {
    synergies,
    synergy: synergies.reduce((sum, s) => sum + s.value, 0),
    adds: balanceContributions(meta, own, team),
  }
}

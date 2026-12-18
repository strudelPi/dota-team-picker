import type { HeroId, Position } from './types.ts'

/** How a hero performs in one position, averaged per match over public games. */
export interface PositionProfile {
  matches: number
  /** Share of this hero's games that are played in this position (0..1). */
  share: number
  /** Share of all games in this position that have this hero (0..1). */
  pickRate: number
  /** Win rate minus 50, in percentage points, pulled toward 0 for small samples. */
  winDelta: number
  physical: number
  magical: number
  /** Stun plus other hard-disable time dealt. */
  control: number
  tower: number
}

export interface HeroProfile {
  /** Role levels 0-3, e.g. { CARRY: 3, DURABLE: 1 }. */
  roles: Record<string, number>
  ranged: boolean
  positions: Record<string, PositionProfile>
}

export interface HeroMeta {
  syncedAt: string
  /** What an average team of five adds up to. */
  typical: { control: number; tower: number }
  heroes: Record<string, HeroProfile>
}

/** The hero's numbers in the given position, or in its main position when it is rare there. */
export function positionProfile(
  meta: HeroMeta,
  hero: HeroId,
  position: Position,
): PositionProfile | undefined {
  const positions = meta.heroes[hero]?.positions
  if (!positions) return undefined
  const exact = positions[position]
  if (exact && exact.matches >= 500) return exact
  return Object.values(positions).reduce<PositionProfile | undefined>(
    (best, p) => (!best || p.matches > best.matches ? p : best),
    exact,
  )
}

// Team totals are kept as a plain array so the line-up search can add and remove heroes cheaply.
const PHYSICAL = 0
const MAGICAL = 1
const CONTROL = 2
const TOWER = 3
const DURABLE = 4
const INITIATOR = 5
const CARRY = 6
const RANGED = 7
const COUNT = 8
export const FEATURE_COUNT = 9

export function heroFeatures(meta: HeroMeta, hero: HeroId, position: Position): number[] {
  const profile = meta.heroes[hero]
  const stats = positionProfile(meta, hero, position)
  const features = new Array<number>(FEATURE_COUNT).fill(0)
  features[PHYSICAL] = stats?.physical ?? 0
  features[MAGICAL] = stats?.magical ?? 0
  features[CONTROL] = stats?.control ?? 0
  features[TOWER] = stats?.tower ?? 0
  features[DURABLE] = profile?.roles.DURABLE ?? 0
  features[INITIATOR] = profile?.roles.INITIATOR ?? 0
  features[CARRY] = profile?.roles.CARRY ?? 0
  features[RANGED] = profile?.ranged ? 1 : 0
  features[COUNT] = 1
  return features
}

const percent = (value: number) => `${Math.round(value * 100)}%`
const magicalShare = (t: number[]) => {
  const damage = t[PHYSICAL] + t[MAGICAL]
  return damage > 0 ? t[MAGICAL] / damage : 0.5
}

interface Criterion {
  key: string
  label: string
  /** 0 = missing, 1 = as good as needed. */
  value: (totals: number[], meta: HeroMeta) => number
  hint: (totals: number[], meta: HeroMeta) => string
}

const CRITERIA: Criterion[] = [
  {
    key: 'damage',
    label: 'Damage mix',
    // Full marks when neither damage type is below 35% of the team's damage.
    value: (t) => Math.min(1, Math.min(magicalShare(t), 1 - magicalShare(t)) / 0.35),
    hint: (t) => `${percent(magicalShare(t))} magical, ${percent(1 - magicalShare(t))} physical damage`,
  },
  {
    key: 'control',
    label: 'Control',
    value: (t, meta) => Math.min(1, t[CONTROL] / meta.typical.control),
    hint: (t, meta) => `Stuns and disables: ${percent(t[CONTROL] / meta.typical.control)} of an average team`,
  },
  {
    key: 'push',
    label: 'Push',
    value: (t, meta) => Math.min(1, t[TOWER] / meta.typical.tower),
    hint: (t, meta) => `Tower damage: ${percent(t[TOWER] / meta.typical.tower)} of an average team`,
  },
  {
    key: 'frontline',
    label: 'Frontline',
    value: (t) => Math.min(1, t[DURABLE] / 4),
    hint: (t) => `Durable heroes: ${t[DURABLE]} of 4 role points`,
  },
  {
    key: 'initiation',
    label: 'Initiation',
    value: (t) => Math.min(1, t[INITIATOR] / 4),
    hint: (t) => `Initiators: ${t[INITIATOR]} of 4 role points`,
  },
  {
    key: 'late',
    label: 'Late game',
    value: (t) => Math.min(1, t[CARRY] / 5),
    hint: (t) => `Carry potential: ${t[CARRY]} of 5 role points`,
  },
  {
    key: 'range',
    label: 'Melee / ranged',
    value: (t) => (t[RANGED] >= 2 && t[COUNT] - t[RANGED] >= 1 ? 1 : 0.5),
    hint: (t) => `${t[RANGED]} ranged, ${t[COUNT] - t[RANGED]} melee (wanted: at least 2 ranged and 1 melee)`,
  },
]

export interface BalanceItem {
  key: string
  label: string
  value: number
  hint: string
}

export interface Balance {
  /** Average of all items, 0..1. */
  score: number
  items: BalanceItem[]
}

export function balanceScore(totals: number[], meta: HeroMeta): number {
  let sum = 0
  for (const criterion of CRITERIA) sum += criterion.value(totals, meta)
  return sum / CRITERIA.length
}

export function balanceOf(totals: number[], meta: HeroMeta): Balance {
  return {
    score: balanceScore(totals, meta),
    items: CRITERIA.map((c) => ({
      key: c.key,
      label: c.label,
      value: c.value(totals, meta),
      hint: c.hint(totals, meta),
    })),
  }
}

export function teamBalance(
  meta: HeroMeta,
  members: { hero: HeroId; position: Position }[],
): Balance {
  const totals = new Array<number>(FEATURE_COUNT).fill(0)
  for (const member of members) {
    heroFeatures(meta, member.hero, member.position).forEach((v, i) => (totals[i] += v))
  }
  return balanceOf(totals, meta)
}

/**
 * What one hero adds to a team's balance, as short phrases. `team` includes the hero itself.
 * Empty when the hero stands out in nothing.
 */
export function balanceContributions(
  meta: HeroMeta,
  member: { hero: HeroId; position: Position },
  team: { hero: HeroId; position: Position }[],
): string[] {
  const own = heroFeatures(meta, member.hero, member.position)
  const totals = new Array<number>(FEATURE_COUNT).fill(0)
  for (const m of team) heroFeatures(meta, m.hero, m.position).forEach((v, i) => (totals[i] += v))
  const share = (index: number) => (totals[index] > 0 ? own[index] / totals[index] : 0)

  const lines: string[] = []
  const shares: [number, string][] = [
    [CONTROL, "of the team's stuns and disables"],
    [TOWER, "of the team's tower damage"],
    [MAGICAL, "of the team's magical damage"],
    [PHYSICAL, "of the team's physical damage"],
  ]
  for (const [index, text] of shares) {
    if (team.length > 1 && share(index) >= 0.3) lines.push(`${percent(share(index))} ${text}`)
  }
  const roles: [number, string][] = [
    [DURABLE, 'Frontline'],
    [INITIATOR, 'Initiation'],
    [CARRY, 'Late game'],
  ]
  for (const [index, label] of roles) {
    if (own[index] >= 2) lines.push(`${label}: ${own[index]} of 3 role points`)
  }
  const melee = totals[COUNT] - totals[RANGED]
  if (team.length > 1 && own[RANGED] === 0 && melee === 1) lines.push('The only melee hero')
  if (team.length > 1 && own[RANGED] === 1 && totals[RANGED] <= 2) {
    lines.push(totals[RANGED] === 1 ? 'The only ranged hero' : 'One of two ranged heroes')
  }
  return lines
}

// ---- "We need more of ..." ---------------------------------------------------------------

/** Qualities the user can ask for more of. */
export const NEEDS = [
  { key: 'control', label: 'Stuns', phrase: 'stuns and disables', feature: CONTROL },
  { key: 'initiation', label: 'Initiation', phrase: 'initiation', feature: INITIATOR },
  { key: 'frontline', label: 'Frontline', phrase: 'frontline', feature: DURABLE },
  { key: 'push', label: 'Push', phrase: 'tower damage', feature: TOWER },
  { key: 'late', label: 'Late game', phrase: 'late game', feature: CARRY },
  { key: 'magical', label: 'Magic damage', phrase: 'magical damage', feature: MAGICAL },
  { key: 'physical', label: 'Physical damage', phrase: 'physical damage', feature: PHYSICAL },
] as const

export type NeedKey = (typeof NEEDS)[number]['key']

/** Which needs are switched on, and the data to judge heroes by. */
export interface NeedContext {
  meta: HeroMeta
  keys: NeedKey[]
}

export interface NeedPart {
  key: NeedKey
  phrase: string
  /** Points for this hero: positive when it brings more of the quality than usual. */
  value: number
}

/**
 * Points per "one average team's worth" of a quality. A hero that brings 20% of an average
 * team's stuns more than the usual hero in its position gets 3 points when stuns are needed.
 * Chosen so that one need shifts the picks clearly without overriding counters and comfort.
 */
export const NEED_WEIGHT = 15

interface Averages {
  /** Average hero of each position (index 1-5), weighted by how often heroes are picked there. */
  byPosition: number[][]
  /** The five position averages added up: an average team. */
  team: number[]
}

const averagesCache = new WeakMap<HeroMeta, Averages>()

function averages(meta: HeroMeta): Averages {
  const cached = averagesCache.get(meta)
  if (cached) return cached
  const byPosition: number[][] = []
  const team = new Array<number>(FEATURE_COUNT).fill(0)
  for (const position of [1, 2, 3, 4, 5] as Position[]) {
    const sums = new Array<number>(FEATURE_COUNT).fill(0)
    let weight = 0
    for (const [id, profile] of Object.entries(meta.heroes)) {
      const pickRate = profile.positions[position]?.pickRate ?? 0
      if (pickRate <= 0) continue
      heroFeatures(meta, Number(id), position).forEach((v, i) => (sums[i] += v * pickRate))
      weight += pickRate
    }
    byPosition[position] = sums.map((v) => (weight > 0 ? v / weight : 0))
    byPosition[position].forEach((v, i) => (team[i] += v))
  }
  const result = { byPosition, team }
  averagesCache.set(meta, result)
  return result
}

/**
 * How well a hero answers each switched-on need, compared with the usual hero in that
 * position. The values simply add up over a team.
 */
export function needParts(
  needs: NeedContext | undefined,
  hero: HeroId,
  position: Position,
): NeedPart[] {
  if (!needs || needs.keys.length === 0) return []
  const { byPosition, team } = averages(needs.meta)
  const own = heroFeatures(needs.meta, hero, position)
  return NEEDS.filter((need) => needs.keys.includes(need.key)).map((need) => ({
    key: need.key,
    phrase: need.phrase,
    value:
      team[need.feature] > 0
        ? (NEED_WEIGHT * (own[need.feature] - byPosition[position][need.feature])) / team[need.feature]
        : 0,
  }))
}

export function needValue(needs: NeedContext | undefined, hero: HeroId, position: Position): number {
  return needParts(needs, hero, position).reduce((sum, part) => sum + part.value, 0)
}

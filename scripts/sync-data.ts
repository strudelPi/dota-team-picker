/**
 * Downloads hero and matchup data into public/data.
 *
 *   npm run sync-data                 Stratz if STRATZ_TOKEN is set, otherwise OpenDota (counters only)
 *   npm run sync-data -- --introspect print the Stratz matchup schema (to fix field names after an API change)
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { HeroMeta, HeroProfile } from '../src/domain/balance.ts'
import type { Hero, Matchups, Matrix } from '../src/domain/types.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT_DIR = join(ROOT, 'public', 'data')
const OPENDOTA = 'https://api.opendota.com/api'
const STRATZ = 'https://api.stratz.com/graphql'
const STEAM_CDN = 'https://cdn.cloudflare.steamstatic.com'

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const round = (value: number) => Math.round(value * 100) / 100

async function openDota<T>(path: string): Promise<T> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(OPENDOTA + path)
    if (res.ok) return (await res.json()) as T
    if (res.status !== 429 && res.status < 500) {
      throw new Error(`OpenDota ${path}: HTTP ${res.status}`)
    }
    await sleep(15_000)
  }
  throw new Error(`OpenDota ${path}: still failing after 5 attempts`)
}

interface OpenDotaHero {
  id: number
  localized_name: string
  img: string
  roles: string[]
  primary_attr: string
}

async function fetchHeroes(): Promise<Hero[]> {
  const rows = await openDota<OpenDotaHero[]>('/heroStats')
  return rows
    .map((row) => ({
      id: row.id,
      name: row.localized_name,
      img: STEAM_CDN + row.img.replace(/\?$/, ''),
      roles: row.roles,
      attr: row.primary_attr,
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

// ---- Stratz ----------------------------------------------------------------

async function stratz<T>(token: string, query: string): Promise<T> {
  const res = await fetch(STRATZ, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
      'user-agent': 'STRATZ_API',
    },
    body: JSON.stringify({ query }),
  })
  if (!res.ok) throw new Error(`Stratz: HTTP ${res.status} ${await res.text()}`)
  const body = (await res.json()) as { data?: T; errors?: { message: string }[] }
  if (body.errors?.length) {
    throw new Error(
      'Stratz query failed: ' +
        body.errors.map((e) => e.message).join('; ') +
        '\nThe schema may have changed. Run "npm run sync-data -- --introspect" and adjust PAIR_FIELDS / the query in scripts/sync-data.ts.',
    )
  }
  return body.data as T
}

/** Fields read from each hero pair. `synergy` is the win-rate delta in percentage points. */
const PAIR_FIELDS = 'heroId2 matchCount synergy'
const STRATZ_SHRINK = 500
const STRATZ_BATCH = 10

interface StratzPair {
  heroId2: number
  matchCount: number
  synergy: number
}
interface StratzAdvantage {
  vs: StratzPair[]
  with: StratzPair[]
}
type StratzMatchup = { advantage: StratzAdvantage | StratzAdvantage[] } | null

async function matchupsFromStratz(heroes: Hero[], token: string): Promise<Matchups> {
  const vs: Matrix = {}
  const withMatrix: Matrix = {}
  const toRow = (pairs: StratzPair[] | undefined) => {
    const row: Record<string, number> = {}
    for (const pair of pairs ?? []) {
      const shrink = pair.matchCount / (pair.matchCount + STRATZ_SHRINK)
      row[pair.heroId2] = round(pair.synergy * shrink)
    }
    return row
  }
  for (let i = 0; i < heroes.length; i += STRATZ_BATCH) {
    const batch = heroes.slice(i, i + STRATZ_BATCH)
    const fields = batch
      .map(
        (hero) =>
          `h${hero.id}: heroVsHeroMatchup(heroId: ${hero.id}, take: 300) { advantage { vs { ${PAIR_FIELDS} } with { ${PAIR_FIELDS} } } }`,
      )
      .join('\n')
    const data = await stratz<{ heroStats: Record<string, StratzMatchup> }>(
      token,
      `{ heroStats { ${fields} } }`,
    )
    for (const hero of batch) {
      const advantage = data.heroStats[`h${hero.id}`]?.advantage
      const first = Array.isArray(advantage) ? advantage[0] : advantage
      vs[hero.id] = toRow(first?.vs)
      withMatrix[hero.id] = toRow(first?.with)
    }
    console.log(`Stratz: ${Math.min(i + STRATZ_BATCH, heroes.length)}/${heroes.length} heroes`)
    await sleep(400)
  }
  return { source: 'stratz', syncedAt: new Date().toISOString(), vs, with: withMatrix }
}

// Hero roles and per-position performance, used to judge how balanced a team is.

interface StratzHeroConstant {
  id: number
  roles: { roleId: string; level: number }[] | null
  stats: { attackType: string | null } | null
}
interface StratzPositionStats {
  heroId: number
  position: string
  matchCount: number
  winCount: number
  physicalDamage: number
  magicalDamage: number
  pureDamage: number
  stunDuration: number
  disableDuration: number
  towerDamage: number
}
const WIN_RATE_SHRINK = 2000

async function heroMetaFromStratz(token: string): Promise<HeroMeta> {
  const data = await stratz<{
    constants: { heroes: StratzHeroConstant[] }
    heroStats: { stats: StratzPositionStats[] }
  }>(
    token,
    `{
      constants { heroes { id roles { roleId level } stats { attackType } } }
      heroStats { stats(groupByPosition: true) {
        heroId position matchCount winCount physicalDamage magicalDamage pureDamage
        stunDuration disableDuration towerDamage
      } }
    }`,
  )
  const heroes: Record<string, HeroProfile> = {}
  for (const hero of data.constants.heroes) {
    heroes[hero.id] = {
      roles: Object.fromEntries((hero.roles ?? []).map((r) => [r.roleId, r.level])),
      ranged: hero.stats?.attackType === 'Ranged',
      positions: {},
    }
  }
  const rows = data.heroStats.stats.filter((r) => /^POSITION_[1-5]$/.test(r.position) && r.matchCount > 0)
  const heroTotal: Record<string, number> = {}
  const positionTotal: Record<string, number> = {}
  for (const row of rows) {
    heroTotal[row.heroId] = (heroTotal[row.heroId] ?? 0) + row.matchCount
    positionTotal[row.position] = (positionTotal[row.position] ?? 0) + row.matchCount
  }
  // An average team = the average hero of each of the five positions, added up.
  const typical = { control: 0, tower: 0 }
  for (const row of rows) {
    const profile = heroes[row.heroId]
    if (!profile) continue
    const control = row.stunDuration + row.disableDuration
    const weight = row.matchCount / positionTotal[row.position]
    typical.control += control * weight
    typical.tower += row.towerDamage * weight
    const winDelta = (row.winCount / row.matchCount - 0.5) * 100
    profile.positions[row.position.slice(-1)] = {
      matches: row.matchCount,
      share: round(row.matchCount / heroTotal[row.heroId]),
      pickRate: Math.round(weight * 10000) / 10000,
      winDelta: round(winDelta * (row.matchCount / (row.matchCount + WIN_RATE_SHRINK))),
      physical: Math.round(row.physicalDamage),
      magical: Math.round(row.magicalDamage + row.pureDamage),
      control: Math.round(control),
      tower: Math.round(row.towerDamage),
    }
  }
  return {
    syncedAt: new Date().toISOString(),
    typical: { control: Math.round(typical.control), tower: Math.round(typical.tower) },
    heroes,
  }
}

interface TypeRef {
  name: string | null
  ofType: TypeRef | null
}
interface TypeInfo {
  name: string
  fields: { name: string; args: { name: string }[]; type: TypeRef }[] | null
}

async function introspect(token: string): Promise<void> {
  const typeOf = (ref: TypeRef | null): string | null => (ref ? (ref.name ?? typeOf(ref.ofType)) : null)
  const describe = async (name: string): Promise<TypeInfo> =>
    (
      await stratz<{ __type: TypeInfo }>(
        token,
        `{ __type(name: "${name}") { name fields { name args { name } type { name ofType { name ofType { name ofType { name } } } } } } }`,
      )
    ).__type
  const print = (info: TypeInfo) => {
    console.log(`\n${info.name}`)
    for (const field of info.fields ?? []) {
      const args = field.args.length ? `(${field.args.map((a) => a.name).join(', ')})` : ''
      console.log(`  ${field.name}${args}: ${typeOf(field.type)}`)
    }
  }
  const root = await stratz<{ __schema: { queryType: { name: string } } }>(
    token,
    '{ __schema { queryType { name } } }',
  )
  const query = await describe(root.__schema.queryType.name)
  let next = typeOf(query.fields?.find((f) => f.name === 'heroStats')?.type ?? null)
  let follow = 'heroVsHeroMatchup'
  for (const step of ['advantage', 'vs', '']) {
    if (!next) break
    const info = await describe(next)
    if (follow === 'heroVsHeroMatchup') {
      const only = info.fields?.filter((f) => f.name === follow) ?? []
      print({ name: info.name, fields: only })
    } else {
      print(info)
    }
    next = typeOf(info.fields?.find((f) => f.name === follow)?.type ?? null)
    follow = step
  }
}

// ---- OpenDota fallback -----------------------------------------------------

interface OpenDotaMatchup {
  hero_id: number
  games_played: number
  wins: number
}
const OPENDOTA_SHRINK = 100

async function matchupsFromOpenDota(heroes: Hero[]): Promise<Matchups> {
  const vs: Matrix = {}
  for (const [index, hero] of heroes.entries()) {
    const rows = await openDota<OpenDotaMatchup[]>(`/heroes/${hero.id}/matchups`)
    const games = rows.reduce((sum, r) => sum + r.games_played, 0)
    const wins = rows.reduce((sum, r) => sum + r.wins, 0)
    const base = games > 0 ? wins / games : 0.5
    const row: Record<string, number> = {}
    for (const r of rows) {
      if (r.games_played <= 0) continue
      const delta = (r.wins / r.games_played - base) * 100
      row[r.hero_id] = round(delta * (r.games_played / (r.games_played + OPENDOTA_SHRINK)))
    }
    vs[hero.id] = row
    if ((index + 1) % 10 === 0 || index + 1 === heroes.length) {
      console.log(`OpenDota: ${index + 1}/${heroes.length} heroes`)
    }
    await sleep(1100) // stay under 60 requests per minute
  }
  return { source: 'opendota', syncedAt: new Date().toISOString(), vs, with: {} }
}

// ---- main ------------------------------------------------------------------

async function main() {
  const envFile = join(ROOT, '.env')
  if (existsSync(envFile)) process.loadEnvFile(envFile)
  const token = process.env.STRATZ_TOKEN?.trim()

  if (process.argv.includes('--introspect')) {
    if (!token) throw new Error('--introspect needs STRATZ_TOKEN in .env')
    return introspect(token)
  }

  mkdirSync(OUT_DIR, { recursive: true })
  const heroes = await fetchHeroes()
  writeFileSync(join(OUT_DIR, 'heroes.json'), JSON.stringify(heroes))
  console.log(`Wrote ${heroes.length} heroes`)

  if (!token) {
    console.warn(
      'No STRATZ_TOKEN in .env: using OpenDota pro-match data (counters only, small samples, no synergies).',
    )
  }
  const matchups = token ? await matchupsFromStratz(heroes, token) : await matchupsFromOpenDota(heroes)
  writeFileSync(join(OUT_DIR, 'matchups.json'), JSON.stringify(matchups))
  console.log(`Wrote matchups from ${matchups.source}`)

  const metaFile = join(OUT_DIR, 'hero-meta.json')
  if (token) {
    writeFileSync(metaFile, JSON.stringify(await heroMetaFromStratz(token)))
    console.log('Wrote hero roles and per-position stats')
  } else {
    rmSync(metaFile, { force: true })
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})

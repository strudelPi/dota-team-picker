import { useMemo } from 'react'
import { useGameData } from '../../data/static'
import { needParts } from '../../domain/balance'
import type { HeroMeta } from '../../domain/balance'
import {
  DEFAULT_BALANCE_WEIGHT,
  UNFAMILIAR_BELOW,
  buildSlots,
  explainPick,
  findTeamComps,
} from '../../domain/teamComps'
import type { Candidate, Slot, TeamComp } from '../../domain/teamComps'
import { displayName, positionNote } from '../../domain/types'
import type { HeroId, Player } from '../../domain/types'
import { useCompsStore } from '../../store/comps'
import { useTeamStore } from '../../store/team'
import { signed } from '../format'
import { HeroImg } from '../HeroImg'
import { HeroSearch } from '../HeroSearch'
import { NeedChips } from '../NeedChips'

const COMP_COUNT = 5

const winRate = (c: Candidate) => `${(50 + c.metaDelta).toFixed(0)}%`
const openNote = (c: Candidate) =>
  `open slot — wins ${(50 + c.metaDelta).toFixed(1)}% of public games in this position`

export function CompsScreen() {
  const { meta } = useGameData()
  if (!meta) {
    return (
      <p className="text-sm text-amber-300">
        This tab needs hero role and position data from Stratz. Add a Stratz token to{' '}
        <code>.env</code> and run <code>npm run sync-data</code>.
      </p>
    )
  }
  return <Comps meta={meta} />
}

function Comps({ meta }: { meta: HeroMeta }) {
  const { matchups } = useGameData()
  const allPlayers = useTeamStore((s) => s.players)
  const weights = useTeamStore((s) => s.weights)
  const constraints = useCompsStore((s) => s.constraints)
  const needs = useCompsStore((s) => s.needs)
  const players = useMemo(
    () => [...allPlayers].sort((a, b) => b.position - a.position),
    [allPlayers],
  )

  const { familiar, potential } = useMemo(
    () => buildSlots(players, meta, constraints),
    [players, meta, constraints],
  )
  const familiarComps = useMemo(
    () =>
      findTeamComps(familiar, matchups, meta, {
        synergyWeight: weights.synergy,
        individualWeight: weights.comfort,
        balanceWeight: DEFAULT_BALANCE_WEIGHT,
        count: COMP_COUNT,
        needs,
      }),
    [familiar, matchups, meta, weights, needs],
  )
  const potentialComps = useMemo(
    () =>
      findTeamComps(potential, matchups, meta, {
        synergyWeight: weights.synergy,
        individualWeight: 1,
        balanceWeight: DEFAULT_BALANCE_WEIGHT,
        count: COMP_COUNT,
        needs,
      }),
    [potential, matchups, meta, weights, needs],
  )

  return (
    <div className="space-y-3">
      <ConstraintBar players={players} />
      <div className="grid gap-3 xl:grid-cols-2 xl:items-start">
        <Section
          title="What you play"
          description="Best line-ups from each player's most played heroes in their position, plus their pool."
          individualLabel="comfort"
          individualWeight={weights.comfort}
          synergyWeight={weights.synergy}
          slots={familiar}
          comps={familiarComps}
          candidateNote={(c) =>
            c.open
              ? openNote(c)
              : c.games > 0
              ? `${c.games} games in this position, ${Math.round((c.wins / c.games) * 100)}% won`
              : 'no games recorded in this position'
          }
          candidateLabel={(c) => (c.open ? winRate(c) : c.games > 0 ? `${c.games}g` : '–')}
        />
        <Section
          title="Worth learning"
          description={`Best line-ups from heroes each player has fewer than ${UNFAMILIAR_BELOW} games on, but which win the most in that position in public games right now.`}
          individualLabel="hero strength"
          individualWeight={1}
          synergyWeight={weights.synergy}
          slots={potential}
          comps={potentialComps}
          candidateNote={(c) =>
            c.open
              ? openNote(c)
              : `wins ${(50 + c.metaDelta).toFixed(1)}% of public games in this position — ` +
                (c.games > 0 ? `${c.games} own games` : 'never played here')
          }
          candidateLabel={winRate}
        />
      </div>
    </div>
  )
}

/** Shows and edits what is fixed: one locked hero and any number of avoided heroes per player. */
function ConstraintBar({ players }: { players: Player[] }) {
  const { heroById } = useGameData()
  const { constraints, toggleLock, toggleAvoid, clear } = useCompsStore()
  const name = (hero: HeroId) => heroById.get(hero)?.name ?? `Hero ${hero}`
  const anything = players.some((p) => {
    const c = constraints[p.id]
    return c?.locked !== undefined || (c?.avoided?.length ?? 0) > 0
  })

  return (
    <section className="panel">
      <div className="mb-2 flex items-center gap-3">
        <h2 className="panel-title">Lock or avoid heroes</h2>
        <p className="mr-auto text-xs text-slate-400">
          Click any hero below to lock it for that player; hover it and press ⊘ to avoid it. The
          line-ups are rebuilt around your choices.
        </p>
        <button className="btn" disabled={!anything} onClick={clear}>
          Clear all
        </button>
      </div>
      <div className="mb-3">
        <NeedChips />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {players.map((player) => {
          const { locked, avoided = [] } = constraints[player.id] ?? {}
          return (
            <div key={player.id} className="space-y-1.5">
              <div className="truncate text-sm">
                <span className="font-semibold">{displayName(player)}</span>{' '}
                <span className="text-xs text-slate-400">{positionNote(player)}</span>
              </div>
              {locked !== undefined ? (
                <button
                  className="group flex items-center gap-2"
                  title={`Unlock ${name(locked)}`}
                  onClick={() => toggleLock(player.id, locked)}
                >
                  <HeroImg heroId={locked} className="w-14 ring-2 ring-emerald-500 group-hover:opacity-40" />
                  <span className="truncate text-sm">{name(locked)}</span>
                </button>
              ) : (
                <HeroSearch
                  label={`Lock a hero for ${displayName(player)}`}
                  placeholder="Lock a hero…"
                  onPick={(hero) => toggleLock(player.id, hero)}
                />
              )}
              <div className="flex min-h-6 flex-wrap items-center gap-1">
                <span className="text-[11px] text-slate-500">
                  {avoided.length ? 'Avoiding:' : 'Nothing avoided'}
                </span>
                {avoided.map((hero) => (
                  <button
                    key={hero}
                    title={`Allow ${name(hero)} again`}
                    onClick={() => toggleAvoid(player.id, hero)}
                    className="hover:opacity-50"
                  >
                    <HeroImg heroId={hero} className="w-9 grayscale" />
                  </button>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

/** A hero for one player: click to lock or unlock, hover for the avoid button. */
function HeroTile(props: {
  hero: HeroId
  player: Player
  note?: string
  className: string
  children?: React.ReactNode
}) {
  const { hero, player } = props
  const { heroById } = useGameData()
  const locked = useCompsStore((s) => s.constraints[player.id]?.locked === hero)
  const toggleLock = useCompsStore((s) => s.toggleLock)
  const toggleAvoid = useCompsStore((s) => s.toggleAvoid)
  const name = heroById.get(hero)?.name ?? `Hero ${hero}`
  const action = locked ? `Click to unlock ${name}` : `Click to lock ${name} for ${displayName(player)}`

  return (
    <div className="group relative text-center">
      <button
        className="block rounded hover:ring-2 hover:ring-sky-400"
        title={props.note ? `${name}: ${props.note}\n${action}` : action}
        aria-pressed={locked}
        onClick={() => toggleLock(player.id, hero)}
      >
        <HeroImg heroId={hero} className={`${props.className} ${locked ? 'ring-2 ring-emerald-500' : ''}`} />
      </button>
      <button
        className="absolute -right-1 -top-1 hidden h-4 w-4 items-center justify-center rounded-full bg-red-700 text-[10px] leading-none text-white hover:bg-red-500 group-hover:flex"
        title={`Avoid ${name} for ${displayName(player)}`}
        aria-label={`Avoid ${name} for ${displayName(player)}`}
        onClick={() => toggleAvoid(player.id, hero)}
      >
        ⊘
      </button>
      {props.children}
    </div>
  )
}

/** Hover card: why this hero is in this line-up for this player. */
function PickDetails(props: {
  comp: TeamComp
  players: Player[]
  player: Player
  candidate: Candidate | undefined
  individualLabel: string
  individualWeight: number
  synergyWeight: number
  candidateNote: (c: Candidate) => string
}) {
  const { heroById, matchups, meta } = useGameData()
  const needKeys = useCompsStore((s) => s.needs)
  const { comp, player, candidate } = props
  const hero = comp.picks[player.id]
  const name = (id: HeroId) => heroById.get(id)?.name ?? `Hero ${id}`
  if (!meta) return null
  const why = explainPick(comp.picks, props.players, player.id, matchups, meta, props.synergyWeight)
  const asked = needParts({ meta, keys: needKeys }, hero, player.position)
  const value = (n: number) => (
    <span className={`w-9 shrink-0 text-right font-mono ${n >= 0 ? 'text-emerald-300' : 'text-red-300'}`}>
      {signed(n)}
    </span>
  )
  return (
    <div className="pointer-events-none absolute left-0 top-full z-30 mt-1 hidden w-72 rounded border border-slate-600 bg-slate-950 p-2 text-left text-xs shadow-xl group-hover:block">
      <div className="font-semibold">
        {name(hero)} <span className="font-normal text-slate-400">for {displayName(player)}</span>
      </div>
      {candidate?.locked && <div className="text-emerald-300">Locked by you</div>}

      {candidate && (
        <>
          <div className="mt-1.5 text-[10px] uppercase tracking-wide text-slate-500">
            {props.individualLabel}
          </div>
          <div className="flex gap-2">
            {value(props.individualWeight * candidate.value)}
            <span className="text-slate-300">{props.candidateNote(candidate)}</span>
          </div>
        </>
      )}

      <div className="mt-1.5 text-[10px] uppercase tracking-wide text-slate-500">
        Synergy in this line-up ({signed(why.synergy)})
      </div>
      {why.synergies.map((s) => (
        <div key={s.hero} className="flex gap-2">
          {value(s.value)}
          <span className="text-slate-300">with {name(s.hero)}</span>
        </div>
      ))}

      {asked.length > 0 && (
        <>
          <div className="mt-1.5 text-[10px] uppercase tracking-wide text-slate-500">
            What you asked for
          </div>
          {asked.map((part) => (
            <div key={part.key} className="flex gap-2">
              {value(part.value)}
              <span className="text-slate-300">
                {part.value >= 0 ? 'more' : 'less'} {part.phrase} than usual for this position
              </span>
            </div>
          ))}
        </>
      )}

      <div className="mt-1.5 text-[10px] uppercase tracking-wide text-slate-500">Adds to the balance</div>
      {why.adds.length === 0 && <div className="text-slate-400">Nothing that stands out</div>}
      {why.adds.map((line) => (
        <div key={line} className="text-slate-300">
          {line}
        </div>
      ))}
    </div>
  )
}

function Section(props: {
  title: string
  description: string
  individualLabel: string
  individualWeight: number
  synergyWeight: number
  slots: Slot[]
  comps: TeamComp[]
  candidateNote: (c: Candidate) => string
  candidateLabel: (c: Candidate) => string
}) {
  return (
    <section className="panel">
      <h2 className="text-base font-semibold">{props.title}</h2>
      <p className="mb-3 text-xs text-slate-400">{props.description}</p>

      {props.comps.length === 0 ? (
        <p className="text-sm text-slate-500">
          No heroes to work with yet. Load player stats or fill the pools on the Team tab.
        </p>
      ) : (
        <ol className="space-y-2">
          {props.comps.map((comp, i) => (
            <CompCard
              key={i}
              comp={comp}
              slots={props.slots}
              individualLabel={props.individualLabel}
              individualWeight={props.individualWeight}
              synergyWeight={props.synergyWeight}
              candidateNote={props.candidateNote}
            />
          ))}
        </ol>
      )}

      <h3 className="panel-title mb-1 mt-4">Heroes considered</h3>
      <div className="divide-y divide-slate-700/70">
        {props.slots.map(({ player, candidates }) => (
          <div key={player.id} className="flex items-center gap-2 py-1">
            <span className="w-24 shrink-0 truncate text-xs">
              <span className="font-semibold">{displayName(player)}</span>
              <span className="block text-slate-400">
                {candidates.some((c) => c.open) ? 'open slot' : positionNote(player)}
              </span>
            </span>
            {candidates.length === 0 && <span className="text-xs text-slate-500">none</span>}
            <ul className="flex flex-wrap gap-1">
              {candidates.map((c) => (
                <li key={c.hero}>
                  <HeroTile
                    hero={c.hero}
                    player={player}
                    className="w-10"
                    note={c.locked ? `locked — ${props.candidateNote(c)}` : props.candidateNote(c)}
                  >
                    <span className="block font-mono text-[10px] leading-4 text-slate-400">
                      {c.locked ? 'locked' : props.candidateLabel(c)}
                    </span>
                  </HeroTile>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  )
}

function CompCard(props: {
  comp: TeamComp
  slots: Slot[]
  individualLabel: string
  individualWeight: number
  synergyWeight: number
  candidateNote: (c: Candidate) => string
}) {
  const { comp } = props
  const players = props.slots.map((s) => s.player)
  const balancePoints = comp.score - comp.synergy - comp.individual - comp.need
  const needsActive = useCompsStore((s) => s.needs.length > 0)
  return (
    <li className="rounded border border-slate-700 bg-slate-900/50 p-2">
      <div className="flex items-start gap-3">
        <div className="flex gap-1">
          {players.map((player) => {
            const hero = comp.picks[player.id]
            return (
              <div key={player.id} className="w-14">
                {hero === undefined ? (
                  <span className="block aspect-video rounded bg-slate-800" />
                ) : (
                  <HeroTile hero={hero} player={player} className="w-14">
                    <PickDetails
                      comp={comp}
                      players={players}
                      player={player}
                      candidate={props.slots
                        .find((s) => s.player.id === player.id)
                        ?.candidates.find((c) => c.hero === hero)}
                      individualLabel={props.individualLabel}
                      individualWeight={props.individualWeight}
                      synergyWeight={props.synergyWeight}
                      candidateNote={props.candidateNote}
                    />
                  </HeroTile>
                )}
                <span className="block truncate text-center text-[10px] leading-4 text-slate-400">
                  {displayName(player)}
                </span>
              </div>
            )
          })}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-sm text-emerald-300">{signed(comp.score)}</span>
            <span className="text-xs text-slate-400">
              balance {Math.round(comp.balance.score * 100)}% ({signed(balancePoints)}) · synergy{' '}
              {signed(comp.synergy)} · {props.individualLabel} {signed(comp.individual)}
              {needsActive && ` · asked for ${signed(comp.need)}`}
            </span>
          </div>
          <ul className="mt-1 flex flex-wrap gap-1">
            {comp.balance.items.map((item) => (
              <li
                key={item.key}
                title={item.hint}
                className={`rounded px-1.5 py-0.5 text-[11px] ${
                  item.value >= 0.85
                    ? 'bg-emerald-900/50 text-emerald-200'
                    : item.value >= 0.6
                      ? 'bg-amber-900/50 text-amber-200'
                      : 'bg-red-900/60 text-red-200'
                }`}
              >
                {item.label} {Math.round(item.value * 100)}%
              </li>
            ))}
          </ul>
        </div>
      </div>
    </li>
  )
}

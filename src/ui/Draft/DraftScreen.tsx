import { useMemo, useState } from 'react'
import { useGameData } from '../../data/static'
import { bestComps } from '../../domain/comp'
import { fillOpenSlots, isOpenSlot } from '../../domain/openSlot'
import { rankPool, scoreHero, unavailableHeroes } from '../../domain/scoring'
import type { HeroScore } from '../../domain/scoring'
import { TEAM_SIZE, displayName, positionNote } from '../../domain/types'
import type { HeroId, Player, Weights } from '../../domain/types'
import { useDraftStore } from '../../store/draft'
import { useTeamStore } from '../../store/team'
import { signed } from '../format'
import { HeroImg } from '../HeroImg'
import { NeedChips } from '../NeedChips'
import { useNeedContext } from '../useNeedContext'

/** Where a click on the hero grid goes: enemy pick, ban, or a pick for one of our players. */
type Target = 'enemy' | 'ban' | string

export function DraftScreen() {
  const { heroes, heroById, matchups, meta } = useGameData()
  const needContext = useNeedContext()
  const allPlayers = useTeamStore((s) => s.players)
  const weights = useTeamStore((s) => s.weights)
  const setWeights = useTeamStore((s) => s.setWeights)
  const useBans = useTeamStore((s) => s.useBans)
  const setUseBans = useTeamStore((s) => s.setUseBans)
  const { draft, history, addEnemy, addBan, pickFor, remove, clearBans, undo, reset } = useDraftStore()
  const [chosenTarget, setTarget] = useState<Target>('enemy')
  const [search, setSearch] = useState('')
  const [showWeights, setShowWeights] = useState(false)
  const target = !useBans && chosenTarget === 'ban' ? 'enemy' : chosenTarget

  // Supports are usually picked first, so they come first everywhere: position 5 down to 1.
  // Open slots (empty pool) are played by a stand-in that can pick any hero of the position.
  const players = useMemo(
    () => fillOpenSlots([...allPlayers].sort((a, b) => b.position - a.position), meta),
    [allPlayers, meta],
  )
  const openIds = useMemo(
    () => new Set(allPlayers.filter(isOpenSlot).map((p) => p.id)),
    [allPlayers],
  )
  const taken = useMemo(() => unavailableHeroes(draft), [draft])
  const comps = useMemo(
    () => bestComps(players, draft, matchups, weights, 3, needContext),
    [players, draft, matchups, weights, needContext],
  )
  const draftDone = players.every((p) => draft.picks[p.id] !== undefined)
  const query = search.trim().toLowerCase()
  const visible = query ? heroes.filter((h) => h.name.toLowerCase().includes(query)) : heroes
  const enemyFull = draft.enemy.length >= TEAM_SIZE

  const clickHero = (hero: HeroId) => {
    if (target === 'enemy') addEnemy(hero)
    else if (target === 'ban') addBan(hero)
    else pickFor(target, hero)
    setSearch('')
  }
  const toggleBans = () => {
    if (useBans) clearBans()
    setUseBans(!useBans)
  }

  const name = (hero: HeroId) => heroById.get(hero)?.name ?? `Hero ${hero}`

  return (
    <div className="grid gap-3 lg:grid-cols-[42rem_minmax(0,1fr)] lg:items-start">
      <div className="space-y-3">
        <section className="panel">
          <div className="mb-2 flex items-center gap-2">
            <h2 className="panel-title mr-auto">Enemy picks</h2>
            <button
              className="btn"
              aria-pressed={useBans}
              onClick={toggleBans}
              title={useBans ? 'Hide the bans and ignore them' : 'Track banned heroes too'}
            >
              {useBans ? 'Ignore bans' : 'Use bans'}
            </button>
            <button className="btn" disabled={history.length === 0} onClick={undo}>
              Undo
            </button>
            <button className="btn" disabled={taken.size === 0} onClick={reset}>
              New draft
            </button>
          </div>
          <div className="flex gap-1.5">
            {Array.from({ length: TEAM_SIZE }, (_, i) => {
              const hero = draft.enemy[i]
              return hero === undefined ? (
                <span key={i} className="aspect-video w-16 rounded border border-dashed border-slate-600" />
              ) : (
                <RemovableHero key={i} hero={hero} onRemove={remove} className="w-16" />
              )
            })}
          </div>
          {useBans && (
            <div className="mt-2 flex min-h-7 flex-wrap items-center gap-1.5">
              <h2 className="panel-title">Bans</h2>
              {draft.bans.length === 0 && <span className="text-xs text-slate-500">none</span>}
              {draft.bans.map((hero) => (
                <RemovableHero key={hero} hero={hero} onRemove={remove} className="w-10 grayscale" />
              ))}
            </div>
          )}
        </section>

        <section className="panel">
          <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2 className="panel-title mr-auto" title="Hover a hero for details">
              Your team
            </h2>
            <NeedChips />
          </div>
          <div className="divide-y divide-slate-700/70">
            {players.map((player) => (
              <PlayerRow
                key={player.id}
                player={player}
                open={openIds.has(player.id)}
                active={target === player.id}
                onSelect={() => setTarget(target === player.id ? 'enemy' : player.id)}
              />
            ))}
          </div>
        </section>

        <section className="panel">
          <div className="mb-2 flex items-center">
            <h2 className="panel-title mr-auto">Best line-ups from here</h2>
            <button
              className="text-xs text-sky-400 hover:underline"
              aria-expanded={showWeights}
              onClick={() => setShowWeights(!showWeights)}
            >
              {showWeights ? 'Hide weights' : 'Adjust weights'}
            </button>
          </div>
          {showWeights && <WeightSliders weights={weights} onChange={setWeights} />}
          {comps.length === 0 && (
            <p className="text-sm text-slate-500">Add heroes to your players' pools on the Team tab first.</p>
          )}
          <ol className="space-y-1.5">
            {comps.map((comp, i) => (
              <li key={i} className="flex items-center gap-1.5">
                <span className="w-12 text-right font-mono text-sm text-emerald-300">
                  {signed(comp.score)}
                </span>
                {players.map((p) => {
                  const hero = comp.picks[p.id]
                  const locked = draft.picks[p.id] !== undefined
                  if (hero === undefined) {
                    return (
                      <span
                        key={p.id}
                        className="flex aspect-video w-12 items-center justify-center rounded bg-slate-900 text-xs text-slate-600"
                        title={`${displayName(p)}: no free hero in pool`}
                      >
                        –
                      </span>
                    )
                  }
                  // Scored as part of this line-up: against the enemy and with the other four.
                  const inLineUp = scoreHero(
                    p,
                    hero,
                    { ...draft, picks: comp.picks },
                    matchups,
                    weights,
                    needContext,
                  )
                  return (
                    <div key={p.id} className="group relative">
                      <button
                        disabled={locked}
                        onClick={() => pickFor(p.id, hero)}
                        aria-label={locked ? `${displayName(p)}: ${name(hero)} (picked)` : `Pick ${name(hero)} for ${displayName(p)}`}
                        className={`block rounded ${locked ? 'ring-2 ring-emerald-500' : 'hover:ring-2 hover:ring-sky-400'}`}
                      >
                        <HeroImg heroId={hero} className="w-12" />
                      </button>
                      <ScoreDetails
                        score={{ ...inLineUp, available: true }}
                        player={p}
                        weights={weights}
                        name={name}
                        above
                        subtitle={`for ${displayName(p)}${locked ? ' (picked)' : ' — click to pick'}`}
                      />
                    </div>
                  )
                })}
                {i === 0 && comps.length > 0 && (
                  <span className="ml-2 text-xs text-slate-500">
                    {draftDone ? 'your line-up' : 'position 5 → 1, click to pick'}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </section>
      </div>

      <section className="panel flex flex-col lg:sticky lg:top-3 lg:max-h-[calc(100vh-4.5rem)]">
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          <span className="text-sm text-slate-400">A click adds a hero as:</span>
          <TargetButton active={target === 'enemy'} onClick={() => setTarget('enemy')}>
            Enemy pick
          </TargetButton>
          {useBans && (
            <TargetButton active={target === 'ban'} onClick={() => setTarget('ban')}>
              Ban
            </TargetButton>
          )}
          {players.map((p) => (
            <TargetButton key={p.id} active={target === p.id} onClick={() => setTarget(p.id)}>
              {displayName(p)}
            </TargetButton>
          ))}
          <input
            className="field ml-auto w-44"
            placeholder="Search heroes…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {target === 'enemy' && enemyFull && (
          <p className="mb-2 text-xs text-amber-400">The enemy team already has five heroes.</p>
        )}
        <div className="grid min-h-0 grid-cols-[repeat(auto-fill,minmax(4.25rem,1fr))] gap-1.5 overflow-y-auto p-0.5">
          {visible.map((hero) => (
            <button
              key={hero.id}
              disabled={taken.has(hero.id) || (target === 'enemy' && enemyFull)}
              onClick={() => clickHero(hero.id)}
              className="rounded hover:ring-2 hover:ring-sky-400 disabled:opacity-25 disabled:hover:ring-0"
            >
              <HeroImg heroId={hero.id} className="w-full" />
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}

function RemovableHero(props: { hero: HeroId; onRemove: (hero: HeroId) => void; className: string }) {
  return (
    <button className="group relative" onClick={() => props.onRemove(props.hero)}>
      <HeroImg heroId={props.hero} className={`${props.className} group-hover:opacity-40`} />
      <span className="absolute inset-0 hidden items-center justify-center text-lg font-bold text-red-300 group-hover:flex">
        ×
      </span>
    </button>
  )
}

function TargetButton(props: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={props.onClick}
      aria-pressed={props.active}
      className={`max-w-28 truncate rounded border px-2 py-1 text-xs ${
        props.active ? 'border-sky-400 bg-sky-900/60 text-sky-100' : 'border-slate-600 hover:border-slate-400'
      }`}
    >
      {props.children}
    </button>
  )
}

/** How many suggestions an open slot shows; it has dozens of heroes to choose from. */
const OPEN_SLOT_TILES = 10

function PlayerRow(props: { player: Player; open: boolean; active: boolean; onSelect: () => void }) {
  const { player } = props
  const { heroById, matchups } = useGameData()
  const needContext = useNeedContext()
  const weights = useTeamStore((s) => s.weights)
  const draft = useDraftStore((s) => s.draft)
  const pickFor = useDraftStore((s) => s.pickFor)
  const remove = useDraftStore((s) => s.remove)
  const picked = draft.picks[player.id]
  const ranked = useMemo(
    () => rankPool(player, draft, matchups, weights, needContext),
    [player, draft, matchups, weights, needContext],
  )
  const name = (hero: HeroId) => heroById.get(hero)?.name ?? `Hero ${hero}`

  return (
    <div className="flex items-center gap-2 py-1.5">
      <button
        onClick={props.onSelect}
        aria-pressed={props.active}
        title="Pick a hero outside the pool: select this player, then click a hero in the grid"
        className={`w-28 shrink-0 rounded border px-1.5 py-0.5 text-left ${
          props.active ? 'border-sky-400 bg-sky-900/40' : 'border-transparent hover:border-slate-600'
        }`}
      >
        <span className="block truncate text-sm font-semibold">{displayName(player)}</span>
        <span className="block truncate text-[11px] text-slate-400">
          {props.open ? 'open slot · any hero' : positionNote(player)}
        </span>
      </button>
      {picked !== undefined ? (
        <button className="group flex items-center gap-2" onClick={() => remove(picked)} title="Remove pick">
          <HeroImg heroId={picked} className="w-16 ring-2 ring-emerald-500 group-hover:opacity-40" />
          <span className="text-sm">{name(picked)}</span>
        </button>
      ) : ranked.length === 0 ? (
        <p className="text-sm text-slate-500">Empty pool.</p>
      ) : (
        <ul className="flex gap-1">
          {(props.open
            ? ranked.filter((score) => score.available).slice(0, OPEN_SLOT_TILES)
            : ranked
          ).map((score) => (
            <li key={score.heroId} className="group relative">
              <button
                disabled={!score.available}
                onClick={() => pickFor(player.id, score.heroId)}
                className="block rounded text-center hover:ring-2 hover:ring-sky-400 disabled:opacity-25 disabled:hover:ring-0"
              >
                <HeroImg heroId={score.heroId} className="w-11" />
                <span
                  className={`block font-mono text-[11px] leading-4 ${score.total >= 0 ? 'text-emerald-300' : 'text-red-300'}`}
                >
                  {score.available ? signed(score.total) : '—'}
                </span>
              </button>
              <ScoreDetails score={score} player={player} weights={weights} name={name} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Hover card that explains a score. Values are weighted, so the lines add up to the total. */
function ScoreDetails(props: {
  score: HeroScore
  player: Player
  weights: Weights
  name: (hero: HeroId) => string
  /** Open upwards, for rows near the bottom of the page. */
  above?: boolean
  subtitle?: string
}) {
  const { score, player, weights, name } = props
  const stat = player.stats[score.heroId]
  const lines = score.parts
    .map((part) => ({
      value: part.value * (part.kind === 'vs' ? weights.counter : weights.synergy),
      text: `${part.kind} ${name(part.heroId)}`,
    }))
    .sort((a, b) => b.value - a.value)
  for (const need of score.needs) {
    lines.push({ value: need.value, text: `${need.phrase} (needed)` })
  }
  if (player.strength && Math.abs(score.comfort * weights.comfort) >= 0.05) {
    lines.push({
      value: score.comfort * weights.comfort,
      text: `hero strength: wins ${(50 + score.comfort).toFixed(1)}% of public games in this position`,
    })
  }
  if (stat && stat.games > 0) {
    lines.push({
      value: score.comfort * weights.comfort,
      text: `comfort: ${stat.games} games, ${Math.round((stat.wins / stat.games) * 100)}% won`,
    })
  }
  return (
    <div
      className={`pointer-events-none absolute left-0 z-20 hidden w-60 rounded border border-slate-600 bg-slate-950 p-2 text-xs shadow-xl group-hover:block ${
        props.above ? 'bottom-full mb-1' : 'top-full mt-1'
      }`}
    >
      <div className="mb-1 flex justify-between font-semibold">
        <span>{name(score.heroId)}</span>
        <span>{score.available ? signed(score.total) : 'taken'}</span>
      </div>
      {props.subtitle && <div className="-mt-1 mb-1 text-slate-400">{props.subtitle}</div>}
      {lines.length === 0 && <div className="text-slate-400">No picks to compare with yet.</div>}
      {lines.map((line) => (
        <div key={line.text} className="flex gap-2">
          <span className={`w-9 shrink-0 text-right font-mono ${line.value >= 0 ? 'text-emerald-300' : 'text-red-300'}`}>
            {signed(line.value)}
          </span>
          <span className="text-slate-300">{line.text}</span>
        </div>
      ))}
    </div>
  )
}

function WeightSliders(props: { weights: Weights; onChange: (weights: Weights) => void }) {
  const rows: { key: keyof Weights; label: string }[] = [
    { key: 'counter', label: 'Counters' },
    { key: 'synergy', label: 'Synergy' },
    { key: 'comfort', label: 'Player comfort' },
  ]
  return (
    <div className="mb-2 grid grid-cols-3 gap-3">
      {rows.map(({ key, label }) => (
        <label key={key} className="text-xs text-slate-400">
          {label} ×{props.weights[key].toFixed(1)}
          <input
            type="range"
            min={0}
            max={2}
            step={0.1}
            value={props.weights[key]}
            onChange={(e) => props.onChange({ ...props.weights, [key]: Number(e.target.value) })}
            className="block w-full"
          />
        </label>
      ))}
    </div>
  )
}

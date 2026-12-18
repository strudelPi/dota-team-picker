import { useMemo, useState } from 'react'
import { dotabuffUrl, parseAccountId } from '../../data/opendota'
import { loadPlayerStats } from '../../data/player'
import { useGameData } from '../../data/static'
import { suggestPool } from '../../domain/pool'
import { MAX_POOL, POSITION_LABELS, hasName } from '../../domain/types'
import type { Player, Position } from '../../domain/types'
import { useCompsStore } from '../../store/comps'
import { useDraftStore } from '../../store/draft'
import { useTeamStore } from '../../store/team'
import { HeroImg } from '../HeroImg'

export function PlayerCard({ player }: { player: Player }) {
  const { heroes, heroById } = useGameData()
  const updatePlayer = useTeamStore((s) => s.updatePlayer)
  const toggleHero = useTeamStore((s) => s.toggleHero)
  const [status, setStatus] = useState<{ kind: 'idle' | 'loading' | 'error' | 'info'; text: string }>({
    kind: 'idle',
    text: '',
  })
  const [search, setSearch] = useState('')
  const [confirmReset, setConfirmReset] = useState(false)
  const { meta } = useGameData()
  const isEmpty =
    !player.name && !player.accountId && player.pool.length === 0 && Object.keys(player.stats).length === 0

  // Empties the spot: name, account, pool and stats go, the position stays. Anything fixed for
  // this player on the other tabs goes too.
  const reset = () => {
    updatePlayer(player.id, { name: '', accountId: '', pool: [], stats: {}, statsPosition: undefined })
    const picked = useDraftStore.getState().draft.picks[player.id]
    if (picked !== undefined) useDraftStore.getState().remove(picked)
    useCompsStore.getState().clearPlayer(player.id)
    setStatus({ kind: 'idle', text: '' })
    setConfirmReset(false)
  }

  const accountId = parseAccountId(player.accountId)
  const candidates = useMemo(() => suggestPool(player.stats), [player.stats])
  const poolFull = player.pool.length >= MAX_POOL
  const stale = player.statsPosition != null && player.statsPosition !== player.position
  const matches = search.trim()
    ? heroes
        .filter((h) => h.name.toLowerCase().includes(search.trim().toLowerCase()))
        .filter((h) => !player.pool.includes(h.id))
        .slice(0, 8)
    : []

  const suggest = async () => {
    if (!accountId) return
    setStatus({ kind: 'loading', text: 'Loading stats…' })
    try {
      const { stats, statsPosition, username } = await loadPlayerStats(accountId, player.position)
      // Take over the Steam name unless the player was already named by hand.
      const name = !hasName(player) && username ? username : player.name
      const top = suggestPool(stats)
      if (top.length === 0) {
        updatePlayer(player.id, { stats, statsPosition, name })
        setStatus({
          kind: 'error',
          text: statsPosition
            ? `No games found as position ${statsPosition}. Either this player does not play that position, the profile is private ("Expose Public Match Data" is off in Dota) or the ID is wrong. You can still pick heroes by hand.`
            : 'No matches found. The profile is probably private ("Expose Public Match Data" is off in Dota) or the ID is wrong. You can still pick heroes by hand.',
        })
        return
      }
      const pool = player.pool.length ? player.pool : top.slice(0, MAX_POOL).map((c) => c.heroId)
      updatePlayer(player.id, { stats, statsPosition, pool, name })
      setStatus({
        kind: 'info',
        text: player.pool.length
          ? 'Stats updated. The existing pool was kept; adjust it below.'
          : `Pool filled with the top ${pool.length} heroes. Adjust it below.`,
      })
    } catch (e) {
      setStatus({ kind: 'error', text: e instanceof Error ? e.message : 'Loading failed.' })
    }
  }

  return (
    <section className="space-y-3 rounded-lg border border-slate-700 bg-slate-800/60 p-4">
      <div className="flex flex-wrap gap-2">
        <input
          className="field w-36"
          aria-label="Player name"
          placeholder={`${POSITION_LABELS[player.position]} (name)`}
          value={hasName(player) ? player.name : ''}
          onChange={(e) => updatePlayer(player.id, { name: e.target.value })}
        />
        <select
          className="field"
          aria-label="Position"
          value={player.position}
          onChange={(e) => updatePlayer(player.id, { position: Number(e.target.value) as Position })}
        >
          {([1, 2, 3, 4, 5] as Position[]).map((pos) => (
            <option key={pos} value={pos}>
              {pos} · {POSITION_LABELS[pos]}
            </option>
          ))}
        </select>
        <input
          className="field min-w-40 flex-1"
          aria-label="Steam account ID or profile link"
          placeholder="Steam ID or Dotabuff / OpenDota link"
          value={player.accountId}
          onChange={(e) => updatePlayer(player.id, { accountId: e.target.value })}
        />
        <button
          className="btn btn-primary"
          disabled={!accountId || status.kind === 'loading'}
          onClick={() => void suggest()}
        >
          {Object.keys(player.stats).length ? 'Refresh stats' : 'Suggest pool'}
        </button>
        {confirmReset ? (
          <>
            <button className="btn border-red-500 text-red-200 hover:border-red-300" onClick={reset}>
              Yes, clear this spot
            </button>
            <button className="btn" onClick={() => setConfirmReset(false)}>
              Cancel
            </button>
          </>
        ) : (
          <button
            className="btn"
            disabled={isEmpty}
            title="Remove this player: clears the name, account, pool and stats, keeps the position"
            onClick={() => setConfirmReset(true)}
          >
            Reset
          </button>
        )}
      </div>

      {player.accountId && !accountId && (
        <p className="text-xs text-amber-400">That does not look like a Steam ID or a profile link.</p>
      )}
      {accountId && (
        <a
          className="text-xs text-sky-400 hover:underline"
          href={dotabuffUrl(accountId)}
          target="_blank"
          rel="noreferrer"
        >
          Open on Dotabuff
        </a>
      )}
      {status.text && (
        <p className={`text-xs ${status.kind === 'error' ? 'text-red-400' : 'text-slate-400'}`}>
          {status.text}
        </p>
      )}

      <div>
        <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">
          Pool {player.pool.length}/{MAX_POOL}
        </h3>
        <div className="flex flex-wrap gap-1.5">
          {player.pool.map((heroId) => (
            <button
              key={heroId}
              className="group relative"
              title={`Remove ${heroById.get(heroId)?.name ?? heroId}`}
              onClick={() => toggleHero(player.id, heroId)}
            >
              <HeroImg heroId={heroId} className="w-16 group-hover:opacity-40" />
              <span className="absolute inset-0 hidden items-center justify-center text-lg font-bold text-red-300 group-hover:flex">
                ×
              </span>
            </button>
          ))}
          {player.pool.length === 0 && (
            <span className="text-sm text-slate-400">
              {meta
                ? `Open slot: with no heroes in the pool, the Draft and Team comps tabs use every hero commonly played as ${POSITION_LABELS[player.position].toLowerCase()}.`
                : 'No heroes yet.'}
            </span>
          )}
        </div>
      </div>

      <div className="relative">
        <input
          className="field w-full"
          placeholder={poolFull ? 'Pool is full — remove a hero to add another' : 'Add a hero by name…'}
          disabled={poolFull}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {matches.length > 0 && !poolFull && (
          <ul className="absolute z-10 mt-1 w-full rounded border border-slate-600 bg-slate-900 shadow-lg">
            {matches.map((hero) => (
              <li key={hero.id}>
                <button
                  className="flex w-full items-center gap-2 px-2 py-1 text-left text-sm hover:bg-slate-700"
                  onClick={() => {
                    toggleHero(player.id, hero.id)
                    setSearch('')
                  }}
                >
                  <HeroImg heroId={hero.id} className="w-10" />
                  {hero.name}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {stale && (
        <p className="text-xs text-amber-400">
          The stats below are for position {player.statsPosition}. Press "Refresh stats" to load
          position {player.position}.
        </p>
      )}
      {candidates.length > 0 && (
        <div>
          <div className="mb-1 flex items-center gap-2">
            <h3 className="mr-auto text-xs font-semibold uppercase tracking-wide text-slate-400">
              Most played and best performing
              {player.statsPosition
                ? ` as position ${player.statsPosition}`
                : ' (all positions — no Stratz token)'}
            </h3>
            <button
              className="text-xs text-sky-400 hover:underline"
              onClick={() =>
                updatePlayer(player.id, { pool: candidates.slice(0, MAX_POOL).map((c) => c.heroId) })
              }
            >
              Replace pool with top {Math.min(MAX_POOL, candidates.length)}
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {candidates.map((c) => {
              const inPool = player.pool.includes(c.heroId)
              return (
                <button
                  key={c.heroId}
                  disabled={!inPool && poolFull}
                  onClick={() => toggleHero(player.id, c.heroId)}
                  title={`${c.games} games${player.statsPosition ? ` as position ${player.statsPosition}` : ''}, ${c.recentGames} in the last 90 days`}
                  className={`flex items-center gap-1.5 rounded border px-1.5 py-1 text-xs disabled:opacity-40 ${
                    inPool
                      ? 'border-emerald-500 bg-emerald-900/40'
                      : 'border-slate-600 bg-slate-900 hover:border-slate-400'
                  }`}
                >
                  <HeroImg heroId={c.heroId} className="w-8" />
                  <span>
                    {heroById.get(c.heroId)?.name ?? c.heroId}
                    <span className="ml-1 text-slate-400">
                      {c.games}g {Math.round((c.wins / c.games) * 100)}%
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </section>
  )
}

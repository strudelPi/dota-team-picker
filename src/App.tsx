import { useEffect, useState } from 'react'
import { GameDataContext, loadGameData } from './data/static'
import type { GameData } from './data/static'
import { CompsScreen } from './ui/Comps/CompsScreen'
import { DraftScreen } from './ui/Draft/DraftScreen'
import { TeamSetup } from './ui/TeamSetup/TeamSetup'

type Tab = 'team' | 'draft' | 'comps'
const TAB_LABELS: Record<Tab, string> = { team: 'Team', draft: 'Draft', comps: 'Team comps' }

export default function App() {
  const [data, setData] = useState<GameData | null>(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<Tab>('team')

  useEffect(() => {
    loadGameData()
      .then(setData)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not load hero data.'))
  }, [])

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100">
      <header className="flex flex-wrap items-center gap-4 border-b border-slate-700 px-4 py-2">
        <h1 className="text-lg font-bold">Dota Team Picker</h1>
        <nav className="flex gap-1">
          {(Object.keys(TAB_LABELS) as Tab[]).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`rounded px-3 py-1 text-sm ${tab === t ? 'bg-sky-700' : 'hover:bg-slate-700'}`}
            >
              {TAB_LABELS[t]}
            </button>
          ))}
        </nav>
        {data && (
          <span className="ml-auto text-xs text-slate-500">
            Matchup data: {data.matchups.source === 'stratz' ? 'Stratz' : 'OpenDota'}, synced{' '}
            {new Date(data.matchups.syncedAt).toLocaleDateString()}
          </span>
        )}
      </header>

      {data?.matchups.source === 'opendota' && (
        <p className="border-b border-amber-700 bg-amber-950 px-4 py-2 text-sm text-amber-200">
          Low-quality matchup data: counters come from a small sample of pro matches and there is no
          synergy data. Add a Stratz token to <code>.env</code> and run <code>npm run sync-data</code>.
        </p>
      )}

      <main className="p-3">
        {error && <p className="text-red-400">{error}</p>}
        {!data && !error && <p className="text-slate-400">Loading hero data…</p>}
        {data && (
          <GameDataContext.Provider value={data}>
            {tab === 'team' && <TeamSetup />}
            {tab === 'draft' && <DraftScreen />}
            {tab === 'comps' && <CompsScreen />}
          </GameDataContext.Provider>
        )}
      </main>
    </div>
  )
}

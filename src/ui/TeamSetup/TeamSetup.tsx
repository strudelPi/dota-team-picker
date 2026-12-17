import { useRef, useState } from 'react'
import { parseTeam, useTeamStore } from '../../store/team'
import { PlayerCard } from './PlayerCard'

export function TeamSetup() {
  const players = useTeamStore((s) => s.players)
  const setPlayers = useTeamStore((s) => s.setPlayers)
  const fileInput = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')

  const exportTeam = () => {
    const blob = new Blob([JSON.stringify({ players }, null, 2)], { type: 'application/json' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = 'dota-team.json'
    link.click()
    URL.revokeObjectURL(link.href)
  }

  const importTeam = async (file: File | undefined) => {
    if (!file) return
    try {
      setPlayers(parseTeam(await file.text()))
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read the file.')
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm text-slate-400">
          Set a position and a pool of up to 10 heroes for each player. Everything is saved in this
          browser.
        </p>
        <button className="btn" onClick={exportTeam}>
          Export team
        </button>
        <button className="btn" onClick={() => fileInput.current?.click()}>
          Import team
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            void importTeam(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </div>
      {error && <p className="text-sm text-red-400">{error}</p>}
      <div className="grid gap-4 xl:grid-cols-2">
        {players.map((player) => (
          <PlayerCard key={player.id} player={player} />
        ))}
      </div>
    </div>
  )
}

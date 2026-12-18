import { useState } from 'react'
import { useGameData } from '../data/static'
import type { HeroId } from '../domain/types'
import { HeroImg } from './HeroImg'

interface Props {
  placeholder: string
  label: string
  onPick: (hero: HeroId) => void
  exclude?: HeroId[]
}

/** Text box that finds a hero by name and reports the chosen one. */
export function HeroSearch({ placeholder, label, onPick, exclude = [] }: Props) {
  const { heroes } = useGameData()
  const [text, setText] = useState('')
  const query = text.trim().toLowerCase()
  const matches = query
    ? heroes
        .filter((h) => h.name.toLowerCase().includes(query) && !exclude.includes(h.id))
        .slice(0, 6)
    : []
  const pick = (hero: HeroId) => {
    onPick(hero)
    setText('')
  }
  return (
    <div className="relative">
      <input
        className="field w-full"
        aria-label={label}
        placeholder={placeholder}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && matches.length > 0) pick(matches[0].id)
          if (e.key === 'Escape') setText('')
        }}
      />
      {matches.length > 0 && (
        <ul className="absolute z-30 mt-1 w-full min-w-44 rounded border border-slate-600 bg-slate-900 shadow-lg">
          {matches.map((hero) => (
            <li key={hero.id}>
              <button
                className="flex w-full items-center gap-2 px-2 py-1 text-left text-sm hover:bg-slate-700"
                onClick={() => pick(hero.id)}
              >
                <HeroImg heroId={hero.id} className="w-10" />
                {hero.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

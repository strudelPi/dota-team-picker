import { useGameData } from '../data/static'
import { NEEDS } from '../domain/balance'
import { useCompsStore } from '../store/comps'

/** Toggles for "we need more of ...". The choice is shared by the Draft and Team comps tabs. */
export function NeedChips() {
  const { meta } = useGameData()
  const needs = useCompsStore((s) => s.needs)
  const toggleNeed = useCompsStore((s) => s.toggleNeed)
  if (!meta) return null
  return (
    <div className="flex flex-wrap items-center gap-1">
      <span className="mr-1 text-xs text-slate-400">Need more:</span>
      {NEEDS.map((need) => {
        const active = needs.includes(need.key)
        return (
          <button
            key={need.key}
            aria-pressed={active}
            onClick={() => toggleNeed(need.key)}
            title={`${active ? 'Stop favouring' : 'Favour'} heroes with more ${need.phrase} than usual for their position`}
            className={`rounded border px-1.5 py-0.5 text-[11px] ${
              active
                ? 'border-amber-400 bg-amber-900/60 text-amber-100'
                : 'border-slate-600 text-slate-300 hover:border-slate-400'
            }`}
          >
            {need.label}
          </button>
        )
      })}
    </div>
  )
}

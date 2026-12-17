import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { unavailableHeroes } from '../domain/scoring'
import { TEAM_SIZE } from '../domain/types'
import type { DraftState, HeroId } from '../domain/types'

const EMPTY: DraftState = { enemy: [], bans: [], picks: {} }

interface DraftStore {
  draft: DraftState
  history: DraftState[]
  addEnemy: (hero: HeroId) => void
  addBan: (hero: HeroId) => void
  pickFor: (playerId: string, hero: HeroId) => void
  remove: (hero: HeroId) => void
  clearBans: () => void
  undo: () => void
  reset: () => void
}

export const useDraftStore = create<DraftStore>()(
  persist(
    (set) => {
      const change = (next: (draft: DraftState) => DraftState | null) =>
        set((s) => {
          const draft = next(s.draft)
          return draft ? { draft, history: [...s.history, s.draft] } : s
        })
      const free = (draft: DraftState, hero: HeroId) => !unavailableHeroes(draft).has(hero)
      return {
        draft: EMPTY,
        history: [],
        addEnemy: (hero) =>
          change((d) =>
            free(d, hero) && d.enemy.length < TEAM_SIZE ? { ...d, enemy: [...d.enemy, hero] } : null,
          ),
        addBan: (hero) => change((d) => (free(d, hero) ? { ...d, bans: [...d.bans, hero] } : null)),
        pickFor: (playerId, hero) =>
          change((d) => (free(d, hero) ? { ...d, picks: { ...d.picks, [playerId]: hero } } : null)),
        remove: (hero) =>
          change((d) => ({
            enemy: d.enemy.filter((h) => h !== hero),
            bans: d.bans.filter((h) => h !== hero),
            picks: Object.fromEntries(Object.entries(d.picks).filter(([, h]) => h !== hero)),
          })),
        // Bans are also removed from the undo history, so an undo cannot bring back bans that
        // are hidden. Steps that only added a ban disappear from the history.
        clearBans: () =>
          set((s) => {
            const steps = [...s.history, s.draft].map((d) => ({ ...d, bans: [] }))
            const distinct = steps.filter(
              (d, i) => i === 0 || JSON.stringify(d) !== JSON.stringify(steps[i - 1]),
            )
            return { draft: distinct[distinct.length - 1], history: distinct.slice(0, -1) }
          }),
        undo: () =>
          set((s) =>
            s.history.length
              ? { draft: s.history[s.history.length - 1], history: s.history.slice(0, -1) }
              : s,
          ),
        reset: () => change((d) => (unavailableHeroes(d).size ? EMPTY : null)),
      }
    },
    {
      name: 'dota-team-picker/draft',
      version: 1,
      partialize: (s) => ({ draft: s.draft, history: s.history }),
    },
  ),
)

import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { NeedKey } from '../domain/balance'
import type { Constraint } from '../domain/teamComps'
import type { HeroId } from '../domain/types'

type Constraints = Record<string, Constraint | undefined>

interface CompsStore {
  /** player id -> hero fixed for that player and heroes to leave out for that player */
  constraints: Constraints
  /** Locks the hero for the player, or unlocks it when it is already locked there. */
  toggleLock: (playerId: string, hero: HeroId) => void
  /** Avoids the hero for the player, or allows it again when it is already avoided. */
  toggleAvoid: (playerId: string, hero: HeroId) => void
  clear: () => void
  /** Forgets what was locked and avoided for one player. */
  clearPlayer: (playerId: string) => void
  /** Qualities the team wants more of; used on the Draft and Team comps tabs. */
  needs: NeedKey[]
  toggleNeed: (key: NeedKey) => void
}

export const useCompsStore = create<CompsStore>()(
  persist(
    (set) => ({
      constraints: {},
      toggleLock: (playerId, hero) =>
        set((s) => {
          const next: Constraints = {}
          // A hero can be locked for one player only.
          for (const [id, c] of Object.entries(s.constraints)) {
            next[id] = c?.locked === hero ? { ...c, locked: undefined } : c
          }
          const own = s.constraints[playerId]
          if (own?.locked !== hero) {
            next[playerId] = { locked: hero, avoided: (own?.avoided ?? []).filter((h) => h !== hero) }
          }
          return { constraints: next }
        }),
      toggleAvoid: (playerId, hero) =>
        set((s) => {
          const own = s.constraints[playerId]
          const avoided = own?.avoided ?? []
          return {
            constraints: {
              ...s.constraints,
              [playerId]: avoided.includes(hero)
                ? { ...own, avoided: avoided.filter((h) => h !== hero) }
                : { locked: own?.locked === hero ? undefined : own?.locked, avoided: [...avoided, hero] },
            },
          }
        }),
      clear: () => set({ constraints: {} }),
      clearPlayer: (playerId) =>
        set((s) => ({ constraints: { ...s.constraints, [playerId]: undefined } })),
      needs: [],
      toggleNeed: (key) =>
        set((s) => ({
          needs: s.needs.includes(key) ? s.needs.filter((k) => k !== key) : [...s.needs, key],
        })),
    }),
    { name: 'dota-team-picker/comps', version: 1 },
  ),
)

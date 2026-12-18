import { useMemo } from 'react'
import { useGameData } from '../data/static'
import type { NeedContext } from '../domain/balance'
import { useCompsStore } from '../store/comps'

/** The qualities the user asked for, ready for scoring. Undefined when there is nothing to apply. */
export function useNeedContext(): NeedContext | undefined {
  const { meta } = useGameData()
  const keys = useCompsStore((s) => s.needs)
  return useMemo(() => (meta && keys.length > 0 ? { meta, keys } : undefined), [meta, keys])
}

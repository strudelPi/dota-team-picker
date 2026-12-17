import { useGameData } from '../data/static'
import type { HeroId } from '../domain/types'

interface Props {
  heroId: HeroId
  className?: string
}

/** Hero portrait (16:9). Falls back to the hero name when the image cannot load. */
export function HeroImg({ heroId, className = 'w-16' }: Props) {
  const hero = useGameData().heroById.get(heroId)
  const name = hero?.name ?? `Hero ${heroId}`
  return (
    <img
      src={hero?.img}
      alt={name}
      title={name}
      loading="lazy"
      className={`aspect-video rounded bg-slate-700 object-cover text-[10px] leading-tight ${className}`}
    />
  )
}

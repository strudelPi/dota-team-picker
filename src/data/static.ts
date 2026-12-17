import { createContext, useContext } from 'react'
import type { Hero, HeroId, Matchups } from '../domain/types'

export interface GameData {
  heroes: Hero[]
  heroById: Map<HeroId, Hero>
  matchups: Matchups
}

async function loadJson<T>(file: string): Promise<T> {
  const res = await fetch(`${import.meta.env.BASE_URL}data/${file}`)
  if (!res.ok || !res.headers.get('content-type')?.includes('json')) {
    throw new Error(`Missing data/${file}. Run "npm run sync-data" first.`)
  }
  return (await res.json()) as T
}

export async function loadGameData(): Promise<GameData> {
  const [heroes, matchups] = await Promise.all([
    loadJson<Hero[]>('heroes.json'),
    loadJson<Matchups>('matchups.json'),
  ])
  return { heroes, heroById: new Map(heroes.map((h) => [h.id, h])), matchups }
}

export const GameDataContext = createContext<GameData | null>(null)

export function useGameData(): GameData {
  const data = useContext(GameDataContext)
  if (!data) throw new Error('Game data is not loaded')
  return data
}

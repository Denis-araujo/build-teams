import { getActiveGame, saveGameState } from '../../src/server/games'
import type { DrawState } from '../../src/shared/types'

async function current(db: D1Database) {
  const g = await getActiveGame(db)
  if (!g) throw new Error('sem jogo ativo')
  return g
}

/** Marca jogadores como confirmados no jogo ativo, mantendo o sorteio. */
export async function pay(db: D1Database, ...ids: string[]) {
  const g = await current(db)
  return saveGameState(db, { gameId: g.id, revision: g.revision }, [...g.paid, ...ids], g.draw)
}

/** Grava o sorteio no jogo ativo, mantendo as confirmações. */
export async function setDraw(db: D1Database, draw: DrawState) {
  const g = await current(db)
  return saveGameState(db, { gameId: g.id, revision: g.revision }, g.paid, draw)
}

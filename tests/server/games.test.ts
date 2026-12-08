import { describe, expect, it } from 'vitest'
import { createTestDb } from '../helpers/testDb'
import { ConflictError, NotFoundError, ValidationError } from '../../src/server/errors'
import { archivePlayer, createPlayer } from '../../src/server/players'
import {
  archivePlayerInGame,
  createGame,
  deleteActiveGame,
  getActiveGame,
  getSetting,
  isUniqueViolation,
  saveGameState,
  setSetting,
  updateGameDate,
} from '../../src/server/games'
import type { DrawState } from '../../src/shared/types'

const now = new Date('2026-10-19T15:00:00Z')

/** Salva confirmações e sorteio no jogo ativo, na revisão atual (como o painel faz). */
async function save(db: D1Database, paid: string[], draw: DrawState | null = null) {
  const g = (await getActiveGame(db))!
  return saveGameState(db, { gameId: g.id, revision: g.revision }, paid, draw)
}

async function setup() {
  const db = createTestDb()
  const a = await createPlayer(db, { name: 'Ana', rating: 3 })
  const b = await createPlayer(db, { name: 'Bia', rating: 4 })
  const c = await createPlayer(db, { name: 'Cris', rating: 2 })
  const game = await createGame(db, '2026-10-20', now)
  return { db, a, b, c, game }
}

describe('games', () => {
  it('has no active game initially', async () => {
    expect(await getActiveGame(createTestDb())).toBeNull()
  })

  it('creates a game with no payments and no draw', async () => {
    const { db, game } = await setup()
    expect(game).toMatchObject({ date: '2026-10-20', paid: [], draw: null })
    expect(await getActiveGame(db)).toEqual(game)
  })

  it('rejects a past or invalid date', async () => {
    const db = createTestDb()
    await expect(createGame(db, '2026-10-18', now)).rejects.toThrow(ValidationError)
    await expect(createGame(db, 'abc', now)).rejects.toThrow(ValidationError)
    await expect(createGame(db, '2026-13-40', now)).rejects.toThrow('Data inválida')
  })

  it('defaults the time to 19:00 and stores an explicit one', async () => {
    const { game } = await setup()
    expect(game.time).toBe('19:00')
    const db = createTestDb()
    const g = await createGame(db, '2026-10-20', now, '20:30')
    expect(g.time).toBe('20:30')
    expect((await getActiveGame(db))?.time).toBe('20:30')
  })

  it('rejects an invalid time', async () => {
    const db = createTestDb()
    await expect(createGame(db, '2026-10-20', now, '25:00')).rejects.toThrow('Hora inválida')
    await expect(createGame(db, '2026-10-20', now, '')).rejects.toThrow('Hora inválida')
  })

  it('rejects a moment that already passed', async () => {
    const db = createTestDb()
    // 15:00Z = 12:00 em Brasília
    await expect(createGame(db, '2026-10-19', now, '11:59')).rejects.toThrow(
      'Escolha um dia e uma hora que ainda não passaram.',
    )
    expect((await createGame(db, '2026-10-19', now, '12:00')).time).toBe('12:00')
  })

  it('updateGameDate with time changes the hour, without keeps it', async () => {
    const { db, a } = await setup()
    await save(db, [a.id])
    const g1 = await updateGameDate(db, '2026-10-20', now, '21:15')
    expect(g1).toMatchObject({ date: '2026-10-20', time: '21:15', paid: [a.id] })
    const g2 = await updateGameDate(db, '2026-10-25', now)
    expect(g2).toMatchObject({ date: '2026-10-25', time: '21:15' })
    await expect(updateGameDate(db, '2026-10-25', now, '99:99')).rejects.toThrow('Hora inválida')
  })

  it('updateGameDate without time validates the moment with the stored time', async () => {
    const db = createTestDb()
    await createGame(db, '2026-10-20', now, '10:00')
    // 2026-10-19 10:00 já passou às 12:00 de Brasília
    await expect(updateGameDate(db, '2026-10-19', now)).rejects.toThrow(
      'Escolha um dia e uma hora que ainda não passaram.',
    )
    expect((await getActiveGame(db))?.date).toBe('2026-10-20')
    expect((await updateGameDate(db, '2026-10-19', now, '13:00')).time).toBe('13:00')
  })

  it('rejects a second active game', async () => {
    const { db } = await setup()
    await expect(createGame(db, '2026-10-21', now)).rejects.toThrow('Já existe um jogo ativo')
  })

  it('updates the date keeping paid and draw', async () => {
    const { db, a } = await setup()
    await save(db, [a.id])
    const g = await updateGameDate(db, '2026-10-25', now)
    expect(g.date).toBe('2026-10-25')
    expect(g.paid).toEqual([a.id])
    await expect(updateGameDate(db, '2026-10-01', now)).rejects.toThrow(ValidationError)
    await expect(updateGameDate(db, '25/10/2026', now)).rejects.toThrow('Data inválida')
  })

  it('update date without active game is not found', async () => {
    await expect(updateGameDate(createTestDb(), '2026-10-25', now)).rejects.toThrow(NotFoundError)
  })

  it('deleteActiveGame removes payments and writes no history', async () => {
    const { db, a } = await setup()
    await save(db, [a.id])
    await deleteActiveGame(db)
    expect(await getActiveGame(db)).toBeNull()
    const paid = await db.prepare('SELECT COUNT(*) AS n FROM game_paid').first<{ n: number }>()
    const hist = await db.prepare('SELECT COUNT(*) AS n FROM history').first<{ n: number }>()
    expect(paid!.n).toBe(0)
    expect(hist!.n).toBe(0)
    await createGame(db, '2026-10-22', now)
  })

  it('settings default to false and upsert', async () => {
    const db = createTestDb()
    expect(await getSetting(db, 'member_sees_stars')).toBe(false)
    await setSetting(db, 'member_sees_stars', true)
    expect(await getSetting(db, 'member_sees_stars')).toBe(true)
    await setSetting(db, 'member_sees_stars', false)
    expect(await getSetting(db, 'member_sees_stars')).toBe(false)
  })

  it('only translates unique-constraint failures', () => {
    expect(isUniqueViolation(new Error('UNIQUE constraint failed: games.state'))).toBe(true)
    expect(isUniqueViolation(new Error('FOREIGN KEY constraint failed'))).toBe(false)
    expect(isUniqueViolation('x')).toBe(false)
  })

  it('archivePlayerInGame removes the player from paid, teams, reserves and locks', async () => {
    const { db, a, b, c } = await setup()
    await save(db, [a.id, b.id, c.id], {
      teamCount: 2,
      teamSize: 1,
      teams: [[a.id], [b.id]],
      reserves: [c.id],
      locks: { [a.id]: 0, [c.id]: 1 },
    })
    await archivePlayerInGame(db, a.id)
    const g = await archivePlayerInGame(db, c.id)
    expect(g).toEqual(await getActiveGame(db))
    expect(g?.paid).toEqual([b.id])
    expect(g?.draw?.teams).toEqual([[], [b.id]])
    expect(g?.draw?.reserves).toEqual([])
    expect(g?.draw?.locks).toEqual({})
    const { results } = await db.prepare('SELECT id FROM players WHERE archived = 1 ORDER BY name').all()
    expect(results).toHaveLength(2)
  })

  it('archivePlayerInGame works with no active game and still 404s unknown players', async () => {
    const db = createTestDb()
    const a = await createPlayer(db, { name: 'Ana', rating: 3 })
    expect(await archivePlayerInGame(db, a.id)).toBeNull()
    const row = await db.prepare('SELECT archived FROM players WHERE id = ?').bind(a.id).first<{ archived: number }>()
    expect(row?.archived).toBe(1)
    await expect(archivePlayerInGame(db, 'nope')).rejects.toThrow(NotFoundError)
  })

  it('a corrupt draw_json yields a game with draw null instead of throwing', async () => {
    const { db, game } = await setup()
    await db.prepare('UPDATE games SET draw_json = ? WHERE id = ?').bind('{not json', game.id).run()
    expect(await getActiveGame(db)).toMatchObject({ id: game.id, draw: null })
    await db.prepare('UPDATE games SET draw_json = ? WHERE id = ?').bind('{"teams":1}', game.id).run()
    expect((await getActiveGame(db))?.draw).toBeNull()
  })
})

describe('saveGameState', () => {
  const state = (teams: string[][], reserves: string[] = [], locks: Record<string, number> = {}): DrawState => ({
    teamCount: 2,
    teamSize: 2,
    teams,
    reserves,
    locks,
  })

  it('grava pagamentos e sorteio de uma vez e devolve o jogo salvo', async () => {
    const { db, a, b, c } = await setup()
    const draw = state([[a.id, b.id], []], [c.id], { [a.id]: 0 })
    const g = await save(db, [a.id, b.id, c.id], draw)
    expect([...g.paid].sort()).toEqual([a.id, b.id, c.id].sort())
    expect(g.draw).toEqual(draw)
    expect(await getActiveGame(db)).toEqual(g)
  })

  it('substitui os pagamentos anteriores e aceita sorteio nulo', async () => {
    const { db, a, b } = await setup()
    await save(db, [a.id, b.id], state([[a.id], [b.id]]))
    const g = await save(db, [b.id], null)
    expect(g.paid).toEqual([b.id])
    expect(g.draw).toBeNull()
  })

  it('ids repetidos em paid não quebram', async () => {
    const { db, a } = await setup()
    const g = await save(db, [a.id, a.id], null)
    expect(g.paid).toEqual([a.id])
  })

  it('sorteio com jogador fora de paid é recusado e nada muda', async () => {
    const { db, a, b } = await setup()
    await save(db, [a.id], state([[a.id], []]))
    await expect(save(db, [a.id], state([[a.id], [b.id]]))).rejects.toThrow(ValidationError)
    const g = (await getActiveGame(db))!
    expect(g.paid).toEqual([a.id])
    expect(g.draw).toEqual(state([[a.id], []]))
  })

  it('jogador desconhecido ou arquivado em paid é recusado', async () => {
    const { db, a, b } = await setup()
    await expect(save(db, ['nope'], null)).rejects.toThrow(ValidationError)
    await archivePlayer(db, b.id)
    await expect(save(db, [a.id, b.id], null)).rejects.toThrow(ValidationError)
    expect((await getActiveGame(db))!.paid).toEqual([])
  })

  it('sem jogo ativo é not found', async () => {
    await expect(saveGameState(createTestDb(), { gameId: 'x', revision: 0 }, [], null)).rejects.toThrow(NotFoundError)
  })

  it('revisão antiga é conflito e nada muda (outra aba salvou antes)', async () => {
    const { db, a, b, game } = await setup()
    await save(db, [a.id])
    await expect(saveGameState(db, { gameId: game.id, revision: game.revision }, [b.id], null)).rejects.toThrow(
      ConflictError,
    )
    expect((await getActiveGame(db))!.paid).toEqual([a.id])
  })

  it('rascunho de outro jogo é conflito, mesmo na mesma revisão', async () => {
    const { db, a, game } = await setup()
    await deleteActiveGame(db)
    const other = await createGame(db, '2026-10-21', now)
    expect(other.revision).toBe(game.revision)
    await expect(saveGameState(db, { gameId: game.id, revision: game.revision }, [a.id], null)).rejects.toThrow(
      ConflictError,
    )
    expect((await getActiveGame(db))!.paid).toEqual([])
  })

  it('escrita concorrente entre a leitura e o lote aborta o lote inteiro', async () => {
    const { db, a, b, game } = await setup()
    await save(db, [a.id])
    const before = (await getActiveGame(db))!
    // Outra escrita acontece logo antes do lote: a trava dentro da transação deve recusar tudo.
    const racy = new Proxy(db, {
      get: (t, k) =>
        k === 'batch'
          ? async (stmts: D1PreparedStatement[]) => {
              await t.prepare('UPDATE games SET revision = revision + 1 WHERE id = ?').bind(game.id).run()
              return t.batch(stmts)
            }
          : (t as never)[k],
    })
    await expect(
      saveGameState(racy, { gameId: before.id, revision: before.revision }, [b.id], null),
    ).rejects.toThrow(ConflictError)
    expect((await getActiveGame(db))!.paid).toEqual([a.id])
  })

  it('cada salvamento avança a revisão', async () => {
    const { db, a, game } = await setup()
    const g = await save(db, [a.id])
    expect(g.revision).toBeGreaterThan(game.revision)
  })
})

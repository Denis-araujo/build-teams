import type { DrawState, Game } from '../shared/types'
import { isGameMomentAllowed, isValidCalendarDate, isValidGameTime } from '../shared/dates'
import { validateDrawState } from '../shared/drawValidation'
import { ConflictError, NotFoundError, ValidationError } from './errors'
import { safeParseDraw } from './draw-json'
import { archivePlayer } from './players'

export type { Game }

type GameRow = { id: string; date: string; game_time: string; draw_json: string | null; revision: number }
type Loaded = Game

const NO_ACTIVE = 'Não há jogo ativo'
const DEFAULT_TEAM_COUNT = 2
const DEFAULT_TEAM_SIZE = 6

async function loadActive(db: D1Database): Promise<Loaded | null> {
  const row = await db
    .prepare("SELECT id, date, game_time, draw_json, revision FROM games WHERE state = 'active'")
    .first<GameRow>()
  if (!row) return null
  const { results } = await db
    .prepare('SELECT player_id FROM game_paid WHERE game_id = ?')
    .bind(row.id)
    .all<{ player_id: string }>()
  return {
    id: row.id,
    date: row.date,
    time: row.game_time,
    revision: row.revision,
    paid: results.map((r) => r.player_id),
    draw: safeParseDraw(row.draw_json),
  }
}

async function requireActive(db: D1Database): Promise<Loaded> {
  const game = await loadActive(db)
  if (!game) throw new NotFoundError(NO_ACTIVE)
  return game
}

function publicGame({ id, date, time, revision, paid, draw }: Loaded): Game {
  return { id, date, time, revision, paid, draw }
}

export async function getActiveGame(db: D1Database): Promise<Game | null> {
  const g = await loadActive(db)
  return g && publicGame(g)
}

export function isUniqueViolation(err: unknown): boolean {
  return err instanceof Error && /UNIQUE constraint failed/i.test(err.message)
}

const DEFAULT_TIME = '19:00'

function assertMoment(date: string, time: string, now: Date): void {
  if (!isValidCalendarDate(date)) throw new ValidationError('Data inválida')
  if (!isValidGameTime(time)) throw new ValidationError('Hora inválida')
  if (!isGameMomentAllowed(date, time, now)) {
    throw new ValidationError('Escolha um dia e uma hora que ainda não passaram.')
  }
}

export async function createGame(
  db: D1Database,
  date: string,
  now: Date,
  time: string = DEFAULT_TIME,
): Promise<Game> {
  assertMoment(date, time, now)
  if (await loadActive(db)) throw new ValidationError('Já existe um jogo ativo')
  try {
    await db
      .prepare(
        "INSERT INTO games (id, date, game_time, state, team_count, team_size) VALUES (?, ?, ?, 'active', ?, ?)",
      )
      .bind(crypto.randomUUID(), date, time, DEFAULT_TEAM_COUNT, DEFAULT_TEAM_SIZE)
      .run()
  } catch (err) {
    // O índice único parcial é a rede de segurança contra corrida.
    if (isUniqueViolation(err)) {
      throw new ValidationError('Já existe um jogo ativo')
    }
    throw err
  }
  return publicGame(await requireActive(db))
}

export async function updateGameDate(
  db: D1Database,
  date: string,
  now: Date,
  time?: string,
): Promise<Game> {
  const game = await requireActive(db)
  const nextTime = time ?? game.time
  assertMoment(date, nextTime, now)
  await db
    .prepare('UPDATE games SET date = ?, game_time = ?, revision = revision + 1 WHERE id = ?')
    .bind(date, nextTime, game.id)
    .run()
  return publicGame(await requireActive(db))
}

export async function deleteActiveGame(db: D1Database): Promise<void> {
  const game = await loadActive(db)
  if (!game) return
  await db.batch([
    db.prepare('DELETE FROM game_paid WHERE game_id = ?').bind(game.id),
    db.prepare('DELETE FROM games WHERE id = ?').bind(game.id),
  ])
}

function withoutPlayer(d: DrawState | null, playerId: string): DrawState | null {
  if (!d) return null
  const locks = { ...d.locks }
  delete locks[playerId]
  return {
    ...d,
    teams: d.teams.map((t) => t.filter((id) => id !== playerId)),
    reserves: d.reserves.filter((id) => id !== playerId),
    locks,
  }
}

/**
 * Primeira instrução de um lote: aborta o lote inteiro (D1 roda o lote numa transação) se o jogo
 * não estiver mais ativo na revisão esperada. `json('conflito')` é a forma de lançar erro em SQL puro;
 * o valor depende da linha, então o SQLite não o avalia de antemão.
 */
function revisionGuard(db: D1Database, gameId: string, revision: number): D1PreparedStatement {
  return db
    .prepare(
      "SELECT json(CASE WHEN EXISTS (SELECT 1 FROM games WHERE id = ? AND state = 'active' AND revision = ?) THEN '1' ELSE 'conflito' END)",
    )
    .bind(gameId, revision)
}

const isGuardFailure = (err: unknown) => err instanceof Error && /malformed JSON/i.test(err.message)

async function batchGuarded(db: D1Database, statements: D1PreparedStatement[]): Promise<boolean> {
  try {
    await db.batch(statements)
    return true
  } catch (err) {
    if (isGuardFailure(err)) return false
    throw err
  }
}

const MAX_ATTEMPTS = 3

// Arquiva o jogador e, no mesmo lote, o tira do jogo ativo (confirmação, times, reservas, travas).
// Devolve o jogo ativo atualizado (ou null), para o painel trocar o que tem salvo.
export async function archivePlayerInGame(db: D1Database, id: string): Promise<Game | null> {
  const player = await db.prepare('SELECT id FROM players WHERE id = ?').bind(id).first()
  if (!player) throw new NotFoundError()
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const game = await loadActive(db)
    if (!game) {
      await archivePlayer(db, id)
      return null
    }
    const draw = withoutPlayer(game.draw, id)
    const ok = await batchGuarded(db, [
      revisionGuard(db, game.id, game.revision),
      db.prepare('DELETE FROM game_paid WHERE game_id = ? AND player_id = ?').bind(game.id, id),
      db
        .prepare('UPDATE games SET draw_json = ?, revision = revision + 1 WHERE id = ?')
        .bind(draw ? JSON.stringify(draw) : null, game.id),
      db.prepare('UPDATE players SET archived = 1 WHERE id = ?').bind(id),
    ])
    if (ok) return getActiveGame(db)
  }
  throw new ConflictError()
}

/**
 * Salva de uma vez o que o painel editou localmente: quem vai jogar e o sorteio. Um único lote (transação)
 * que só vale se o jogo ainda for o mesmo, na mesma revisão, que o painel carregou; senão, ConflictError.
 */
export async function saveGameState(
  db: D1Database,
  expected: { gameId: string; revision: number },
  paid: string[],
  draw: DrawState | null,
): Promise<Game> {
  const game = await requireActive(db)
  if (game.id !== expected.gameId || game.revision !== expected.revision) throw new ConflictError()
  const ids = [...new Set(paid)]
  const { results } = await db.prepare('SELECT id FROM players WHERE archived = 0').all<{ id: string }>()
  const known = new Set(results.map((r) => r.id))
  if (ids.some((id) => !known.has(id))) throw new ValidationError('Jogador desconhecido na lista.')
  if (draw) {
    const error = validateDrawState(draw, new Set(ids))
    if (error) throw new ValidationError(error)
  }
  const update = draw
    ? db
        .prepare('UPDATE games SET draw_json = ?, team_count = ?, team_size = ?, revision = revision + 1 WHERE id = ?')
        .bind(JSON.stringify(draw), draw.teamCount, draw.teamSize, game.id)
    : db.prepare('UPDATE games SET draw_json = NULL, revision = revision + 1 WHERE id = ?').bind(game.id)
  const ok = await batchGuarded(db, [
    revisionGuard(db, game.id, game.revision),
    db.prepare('DELETE FROM game_paid WHERE game_id = ?').bind(game.id),
    ...ids.map((id) => db.prepare('INSERT INTO game_paid (game_id, player_id) VALUES (?, ?)').bind(game.id, id)),
    update,
  ])
  if (!ok) throw new ConflictError()
  return publicGame(await requireActive(db))
}

export async function getSetting(db: D1Database, key: 'member_sees_stars'): Promise<boolean> {
  const row = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first<{ value: string }>()
  return row?.value === 'true'
}

export async function setSetting(
  db: D1Database,
  key: 'member_sees_stars',
  value: boolean,
): Promise<void> {
  await db
    .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .bind(key, value ? 'true' : 'false')
    .run()
}

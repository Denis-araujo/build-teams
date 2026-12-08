import { Hono } from 'hono'
import type { Context } from 'hono'
import type { DrawState } from '../shared/types'
import {
  bumpSessionGeneration,
  clearFailedLogins,
  clearSessionCookie,
  getSessionGeneration,
  isLoginBlocked,
  readSessionCookie,
  recordFailedLogin,
  sessionCookie,
  signSession,
  verifyPassword,
  verifySession,
} from './auth'
import { ConflictError, NotFoundError, ValidationError } from './errors'
import { finalizeIfExpired } from './finalize'
import {
  archivePlayerInGame,
  createGame,
  deleteActiveGame,
  getActiveGame,
  getSetting,
  saveGameState,
  setSetting,
  updateGameDate,
} from './games'
import { createPlayer, listPlayers, updatePlayer } from './players'
import { getPublicGame } from './publicGame'

type Env = { Bindings: { DB: D1Database; ADMIN_PASSWORD: string; SESSION_SECRET: string } }
type Ctx = Context<Env>

const BAD_BODY = 'Corpo inválido'
const MAX_TEAMS = 8
const MAX_IDS = 100
const MAX_LOCKS = 200
const bad = () => new ValidationError(BAD_BODY)

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const isStringArray = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === 'string')

async function readBody(c: Ctx): Promise<Record<string, unknown>> {
  let raw: unknown
  try {
    raw = await c.req.json()
  } catch {
    throw bad()
  }
  if (!isObject(raw)) throw bad()
  return raw
}

function parseDraw(b: Record<string, unknown>): DrawState {
  const { teamCount, teamSize, teams, reserves, locks } = b
  if (typeof teamCount !== 'number' || typeof teamSize !== 'number') throw bad()
  if (!Array.isArray(teams) || !teams.every(isStringArray)) throw bad()
  if (teams.length > MAX_TEAMS || teams.some((t) => t.length > MAX_IDS)) throw bad()
  if (!isStringArray(reserves) || reserves.length > MAX_IDS) throw bad()
  if (!isObject(locks) || Object.keys(locks).length > MAX_LOCKS) throw bad()
  if (!Object.values(locks).every((v) => Number.isInteger(v))) throw bad()
  return { teamCount, teamSize, teams, reserves, locks: locks as Record<string, number> }
}

export function createApp(opts: { now?: () => Date } = {}) {
  const now = opts.now ?? (() => new Date())
  const app = new Hono<Env>().basePath('/api')

  app.use('*', async (c, next) => {
    await next()
    c.header('Cache-Control', 'no-store')
  })

  // Hono só encaminha `instanceof Error` ao onError; normaliza qualquer outro throw.
  app.use('*', async (_c, next) => {
    try {
      await next()
    } catch (e) {
      throw e instanceof Error ? e : new Error(String(e))
    }
  })

  app.onError((err, c) => {
    if (err instanceof ValidationError) return c.json({ error: err.message }, 400)
    if (err instanceof NotFoundError) return c.json({ error: err.message }, 404)
    if (err instanceof ConflictError) return c.json({ error: err.message }, 409)
    console.error(err)
    return c.json({ error: 'Erro interno' }, 500)
  })

  // Sessão obrigatória em /admin/* (menos o login). Sem segredos configurados, recusa.
  app.use('/admin/*', async (c, next) => {
    if (c.req.path === '/api/admin/login') return next()
    const { ADMIN_PASSWORD, SESSION_SECRET, DB } = c.env
    const token = readSessionCookie(c.req.header('Cookie'))
    const ok =
      !!ADMIN_PASSWORD &&
      !!SESSION_SECRET &&
      token !== null &&
      (await verifySession(token, SESSION_SECRET, now(), await getSessionGeneration(DB)))
    if (!ok) return c.json({ error: 'Não autorizado' }, 401)
    return next()
  })

  // Escritas exigem JSON (logout não tem corpo e fica de fora).
  app.use('/admin/*', async (c, next) => {
    const m = c.req.method
    if ((m === 'POST' || m === 'PUT' || m === 'PATCH') && c.req.path !== '/api/admin/logout') {
      const type = (c.req.header('Content-Type') ?? '').split(';')[0]!.trim().toLowerCase()
      if (type !== 'application/json') {
        return c.json({ error: 'Content-Type deve ser application/json' }, 415)
      }
    }
    return next()
  })

  // A primeira requisição que lê ou escreve o jogo depois do fim dele o finaliza.
  // (GET /game finaliza dentro de getPublicGame.)
  const finalize = async (c: Ctx, next: () => Promise<void>) => {
    await finalizeIfExpired(c.env.DB, now())
    return next()
  }
  for (const path of ['/admin/bootstrap', '/admin/game', '/admin/game/*', '/admin/players/:id']) {
    app.use(path, finalize)
  }

  app.get('/game', async (c) => c.json(await getPublicGame(c.env.DB, now())))

  app.post('/admin/login', async (c) => {
    const { ADMIN_PASSWORD, SESSION_SECRET, DB } = c.env
    if (!ADMIN_PASSWORD || !SESSION_SECRET) {
      return c.json({ error: 'Servidor sem senha configurada' }, 503)
    }
    const ip = c.req.header('CF-Connecting-IP') || 'unknown'
    if (await isLoginBlocked(DB, ip, now())) {
      return c.json({ error: 'Muitas tentativas. Tente de novo em alguns minutos.' }, 429)
    }
    const { password } = await readBody(c)
    if (typeof password !== 'string') throw bad()
    if (!(await verifyPassword(password, ADMIN_PASSWORD))) {
      await recordFailedLogin(DB, ip, now())
      return c.json({ error: 'Senha incorreta' }, 401)
    }
    await clearFailedLogins(DB, ip)
    const generation = await getSessionGeneration(DB)
    c.header('Set-Cookie', sessionCookie(await signSession(SESSION_SECRET, now(), generation)))
    return c.json({ ok: true })
  })

  // Sai de todos os aparelhos: os cookies emitidos antes deixam de valer.
  app.post('/admin/logout', async (c) => {
    await bumpSessionGeneration(c.env.DB)
    c.header('Set-Cookie', clearSessionCookie())
    return c.json({ ok: true })
  })

  app.get('/admin/me', (c) => c.json({ ok: true }))

  app.post('/admin/players', async (c) => {
    const { name, rating } = await readBody(c)
    if (typeof name !== 'string' || typeof rating !== 'number') throw bad()
    return c.json(await createPlayer(c.env.DB, { name, rating }), 201)
  })

  app.patch('/admin/players/:id', async (c) => {
    const { name, rating } = await readBody(c)
    if (name !== undefined && typeof name !== 'string') throw bad()
    if (rating !== undefined && typeof rating !== 'number') throw bad()
    return c.json(await updatePlayer(c.env.DB, c.req.param('id'), { name, rating }))
  })

  // Devolve o jogo ativo já sem o jogador (ou null), para o painel atualizar o que tem salvo.
  app.delete('/admin/players/:id', async (c) =>
    c.json({ game: await archivePlayerInGame(c.env.DB, c.req.param('id')) }),
  )

  app.get('/admin/game', async (c) => c.json(await getActiveGame(c.env.DB)))

  app.post('/admin/game', async (c) => {
    const { date, time } = await readBody(c)
    if (typeof date !== 'string' || (time !== undefined && typeof time !== 'string')) throw bad()
    return c.json(await createGame(c.env.DB, date, now(), time), 201)
  })

  app.patch('/admin/game', async (c) => {
    const { date, time } = await readBody(c)
    if (typeof date !== 'string' || (time !== undefined && typeof time !== 'string')) throw bad()
    return c.json(await updateGameDate(c.env.DB, date, now(), time))
  })

  app.delete('/admin/game', async (c) => {
    await deleteActiveGame(c.env.DB)
    return c.body(null, 204)
  })

  app.put('/admin/game/state', async (c) => {
    const { gameId, revision, paid, draw } = await readBody(c)
    if (typeof gameId !== 'string' || !Number.isInteger(revision)) throw bad()
    if (!isStringArray(paid) || paid.length > MAX_IDS) throw bad()
    if (draw !== null && !isObject(draw)) throw bad()
    const expected = { gameId, revision: revision as number }
    return c.json(await saveGameState(c.env.DB, expected, paid, draw === null ? null : parseDraw(draw)))
  })

  // Carga inicial do painel numa requisição só (jogo, configurações e jogadores).
  app.get('/admin/bootstrap', async (c) => {
    const db = c.env.DB
    const [game, memberSeesStars, players] = await Promise.all([
      getActiveGame(db),
      getSetting(db, 'member_sees_stars'),
      listPlayers(db),
    ])
    return c.json({ game, settings: { memberSeesStars }, players })
  })

  app.patch('/admin/settings', async (c) => {
    const { memberSeesStars } = await readBody(c)
    if (typeof memberSeesStars !== 'boolean') throw bad()
    await setSetting(c.env.DB, 'member_sees_stars', memberSeesStars)
    return c.json({ memberSeesStars })
  })

  return app
}

import { describe, expect, it } from 'vitest'
import { createTestDb } from '../helpers/testDb'
import { createApp } from '../../src/server/app'

const NOW = new Date('2026-10-19T15:00:00Z')
const TODAY = '2026-10-19'
const JSON_H = { 'Content-Type': 'application/json' }

function setup(over: Record<string, unknown> = {}) {
  let current = NOW
  const setNow = (d: Date) => {
    current = d
  }
  const app = createApp({ now: () => current })
  const env = { DB: createTestDb(), ADMIN_PASSWORD: 'segredo', SESSION_SECRET: 'chave-longa', ...over }
  const call = (path: string, init: RequestInit = {}) => app.request(`/api${path}`, init, env)
  const send = async (method: string, path: string, body?: unknown, cookie?: string, ip?: string) =>
    call(path, {
      method,
      headers: {
        ...JSON_H,
        ...(cookie ? { Cookie: cookie } : {}),
        ...(ip ? { 'CF-Connecting-IP': ip } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  const login = async (password = 'segredo', ip?: string) => send('POST', '/admin/login', { password }, undefined, ip)
  const session = async () => {
    const res = await login()
    return (res.headers.get('Set-Cookie') ?? '').split(';')[0]!
  }
  /** PUT /admin/game/state na revisão atual do jogo ativo (como o painel faz). */
  const saveState = async (cookie: string, body: Record<string, unknown>) => {
    const g = (await (await send('GET', '/admin/game', undefined, cookie)).json()) as { id: string; revision: number } | null
    return send('PUT', '/admin/game/state', { gameId: g?.id ?? 'x', revision: g?.revision ?? 0, ...body }, cookie)
  }
  return { env, call, send, login, session, saveState, setNow, app }
}

const ADMIN_ROUTES: [string, string][] = [
  ['POST', '/admin/logout'],
  ['GET', '/admin/me'],
  ['POST', '/admin/players'],
  ['PATCH', '/admin/players/x'],
  ['DELETE', '/admin/players/x'],
  ['GET', '/admin/game'],
  ['POST', '/admin/game'],
  ['PATCH', '/admin/game'],
  ['DELETE', '/admin/game'],
  ['PUT', '/admin/game/state'],
  ['GET', '/admin/bootstrap'],
  ['PATCH', '/admin/settings'],
]

describe('auth', () => {
  it.each(ADMIN_ROUTES)('%s %s sem cookie -> 401', async (method, path) => {
    const { send } = setup()
    const res = await send(method, path, method === 'GET' ? undefined : {})
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'Não autorizado' })
  })

  it('cookie com assinatura adulterada -> 401', async () => {
    const { send, session } = setup()
    const cookie = await session()
    const bad = cookie.slice(0, -1) + (cookie.endsWith('0') ? '1' : '0')
    expect((await send('GET', '/admin/me', undefined, bad)).status).toBe(401)
    expect((await send('GET', '/admin/me', undefined, cookie)).status).toBe(200)
  })

  it('login correto define cookie seguro', async () => {
    const { login } = setup()
    const res = await login()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    const c = res.headers.get('Set-Cookie')!
    expect(c).toContain('HttpOnly')
    expect(c).toContain('Secure')
    expect(c).toContain('SameSite=Strict')
  })

  it('senha errada -> 401', async () => {
    const { login } = setup()
    const res = await login('errada')
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'Senha incorreta' })
  })

  it('após 5 erros o 6º, mesmo certo, -> 429', async () => {
    const { login } = setup()
    for (let i = 0; i < 5; i++) expect((await login('errada', '1.1.1.1')).status).toBe(401)
    const res = await login('segredo', '1.1.1.1')
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({ error: 'Muitas tentativas. Tente de novo em alguns minutos.' })
    expect((await login('segredo', '2.2.2.2')).status).toBe(200)
  })

  it('login com sucesso zera o contador', async () => {
    const { login } = setup()
    for (let i = 0; i < 4; i++) await login('errada', '1.1.1.1')
    expect((await login('segredo', '1.1.1.1')).status).toBe(200)
    for (let i = 0; i < 4; i++) expect((await login('errada', '1.1.1.1')).status).toBe(401)
    expect((await login('segredo', '1.1.1.1')).status).toBe(200)
  })

  it('segredos ausentes falham fechado', async () => {
    const noPass = setup({ ADMIN_PASSWORD: '' })
    const res = await noPass.login('')
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'Servidor sem senha configurada' })

    const good = setup()
    const cookie = await good.session()
    const noSecret = createApp({ now: () => NOW })
    const r = await noSecret.request(
      '/api/admin/me',
      { headers: { Cookie: cookie } },
      { ...good.env, SESSION_SECRET: '' },
    )
    expect(r.status).toBe(401)
    const r2 = await noSecret.request(
      '/api/admin/login',
      { method: 'POST', headers: JSON_H, body: JSON.stringify({ password: 'segredo' }) },
      { ...good.env, SESSION_SECRET: undefined },
    )
    expect(r2.status).toBe(503)
  })

  it('logout limpa o cookie', async () => {
    const { send, session } = setup()
    const res = await send('POST', '/admin/logout', undefined, await session())
    expect(res.status).toBe(200)
    expect(res.headers.get('Set-Cookie')).toContain('Max-Age=0')
  })

  it('logout derruba as sessões de todos os aparelhos', async () => {
    const { send, session } = setup()
    const celular = await session()
    const computador = await session()
    expect((await send('GET', '/admin/me', undefined, computador)).status).toBe(200)
    await send('POST', '/admin/logout', undefined, celular)
    expect((await send('GET', '/admin/me', undefined, celular)).status).toBe(401)
    expect((await send('GET', '/admin/me', undefined, computador)).status).toBe(401)
    expect((await send('GET', '/admin/me', undefined, await session())).status).toBe(200)
  })
})

describe('transporte', () => {
  it('Cache-Control: no-store em toda resposta', async () => {
    const { call, send } = setup()
    expect((await call('/game')).headers.get('Cache-Control')).toBe('no-store')
    expect((await send('GET', '/admin/me')).headers.get('Cache-Control')).toBe('no-store')
  })

  it('corpo que não é JSON -> 415 (login incluso)', async () => {
    const { call, session } = setup()
    const login = await call('/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ password: 'segredo' }),
    })
    expect(login.status).toBe(415)
    expect(await login.json()).toEqual({ error: 'Content-Type deve ser application/json' })
    const cookie = await session()
    const res = await call('/admin/players', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain', Cookie: cookie },
      body: '{}',
    })
    expect(res.status).toBe(415)
  })

  it('JSON malformado -> 400', async () => {
    const { call, session } = setup()
    const res = await call('/admin/players', {
      method: 'POST',
      headers: { ...JSON_H, Cookie: await session() },
      body: '{oops',
    })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'Corpo inválido' })
  })
})

describe('jogadores e jogo', () => {
  it('jogador inválido -> 400, inexistente -> 404', async () => {
    const { send, session } = setup()
    const cookie = await session()
    expect((await send('POST', '/admin/players', { name: '', rating: 3 }, cookie)).status).toBe(400)
    expect((await send('POST', '/admin/players', { name: 'A', rating: 'x' }, cookie)).status).toBe(400)
    expect((await send('PATCH', '/admin/players/nope', { name: 'B' }, cookie)).status).toBe(404)
    expect((await send('DELETE', '/admin/players/nope', undefined, cookie)).status).toBe(404)
  })

  it('GET /game sem jogo -> 200 null', async () => {
    const { call } = setup()
    const res = await call('/game')
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('null')
  })

  it('fluxo completo e leitura pública dos times', async () => {
    const { send, call, session, saveState } = setup()
    const cookie = await session()
    const ids: string[] = []
    for (const [name, rating] of [['Ana', 4], ['Bia', 3], ['Caio', 5]] as const) {
      const res = await send('POST', '/admin/players', { name, rating }, cookie)
      expect(res.status).toBe(201)
      ids.push(((await res.json()) as { id: string }).id)
    }
    const boot = (await (await send('GET', '/admin/bootstrap', undefined, cookie)).json()) as { players: unknown[] }
    expect(boot.players).toHaveLength(3)

    expect((await send('GET', '/admin/game', undefined, cookie).then((r) => r.json()))).toBeNull()
    const created = await send('POST', '/admin/game', { date: TODAY }, cookie)
    expect(created.status).toBe(201)
    expect(((await created.json()) as { date: string }).date).toBe(TODAY)
    expect((await send('PATCH', '/admin/game', { date: '2026-10-21' }, cookie)).status).toBe(200)

    const draw = {
      teamCount: 2,
      teamSize: 2,
      teams: [[ids[0]!, ids[1]!], [ids[2]!]],
      reserves: [],
      locks: {},
    }
    const put = await saveState(cookie, { paid: ids, draw })
    expect(put.status).toBe(200)

    const pub = await call('/game')
    expect(pub.status).toBe(200)
    const body = (await pub.json()) as { teams: string[][] }
    expect(body.teams.flat().sort()).toEqual([...ids].sort())

    expect((await send('DELETE', '/admin/game', undefined, cookie)).status).toBe(204)
    expect(await (await call('/game')).text()).toBe('null')
  })

  it('PUT state com sorteio que tem jogador não confirmado -> 400', async () => {
    const { send, session, saveState } = setup()
    const cookie = await session()
    const p = (await (await send('POST', '/admin/players', { name: 'Ana', rating: 3 }, cookie)).json()) as { id: string }
    await send('POST', '/admin/game', { date: TODAY }, cookie)
    const res = await saveState(cookie, {
      paid: [],
      draw: { teamCount: 2, teamSize: 2, teams: [[p.id], []], reserves: [], locks: {} },
    })
    expect(res.status).toBe(400)
  })

  it.each([
    { teamCount: 2, teamSize: 2, teams: 'x', reserves: [], locks: {} },
    { teamCount: 2, teamSize: 2, teams: [[]], reserves: [], locks: [] },
    { teamCount: '2', teamSize: 2, teams: [[]], reserves: [], locks: {} },
    { teamCount: 2, teamSize: 2, teams: [[1]], reserves: [], locks: {} },
    { teamCount: 2, teamSize: 2, teams: [[]], reserves: 'a', locks: {} },
    { teamCount: 2, teamSize: 2, teams: [[]], reserves: [], locks: { a: 1.5 } },
    [],
  ])('PUT state com sorteio de forma inválida -> 400 (%#)', async (bad) => {
    const { send, session, saveState } = setup()
    const cookie = await session()
    await send('POST', '/admin/game', { date: TODAY }, cookie)
    const res = await saveState(cookie, { paid: [], draw: bad })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'Corpo inválido' })
  })

  it('corpos com tipos errados -> 400', async () => {
    const { send, session } = setup()
    const cookie = await session()
    expect((await send('POST', '/admin/game', { date: 5 }, cookie)).status).toBe(400)
    const state = { paid: [], draw: null }
    expect((await send('PUT', '/admin/game/state', { ...state, gameId: 1, revision: 0 }, cookie)).status).toBe(400)
    expect((await send('PUT', '/admin/game/state', { ...state, gameId: 'a', revision: '0' }, cookie)).status).toBe(400)
    expect((await send('PUT', '/admin/game/state', { ...state, gameId: 'a', revision: 1.5 }, cookie)).status).toBe(400)
    expect((await send('PATCH', '/admin/settings', { memberSeesStars: 'true' }, cookie)).status).toBe(400)
    expect((await send('POST', '/admin/login', { password: 1 })).status).toBe(400)
  })
})

describe('configurações', () => {
  const settingsOf = async (send: ReturnType<typeof setup>['send'], cookie: string) =>
    ((await (await send('GET', '/admin/bootstrap', undefined, cookie)).json()) as { settings: unknown }).settings

  it('PATCH settings, e estrelas ocultas não vazam rating', async () => {
    const { send, call, session } = setup()
    const cookie = await session()
    expect(await settingsOf(send, cookie)).toEqual({ memberSeesStars: false })
    await send('POST', '/admin/players', { name: 'Ana', rating: 4 }, cookie)
    await send('POST', '/admin/game', { date: TODAY }, cookie)
    expect(await (await call('/game')).text()).not.toContain('"rating"')

    expect((await send('PATCH', '/admin/settings', { memberSeesStars: true }, cookie)).status).toBe(200)
    expect(await settingsOf(send, cookie)).toEqual({ memberSeesStars: true })
    expect(await (await call('/game')).text()).toContain('"rating"')
  })
})

const AFTER_END = new Date('2026-10-20T03:00:00Z')
const historyCount = async (db: D1Database) =>
  (await db.prepare('SELECT COUNT(*) AS n FROM history').first<{ n: number }>())!.n

describe('finalização', () => {
  async function withGame() {
    const s = setup()
    const cookie = await s.session()
    await s.send('POST', '/admin/game', { date: TODAY }, cookie)
    return { ...s, cookie }
  }

  it('antes do fim o jogo fica intacto', async () => {
    const { send, cookie, env } = await withGame()
    expect(((await (await send('GET', '/admin/game', undefined, cookie)).json()) as { date: string }).date).toBe(TODAY)
    expect(await historyCount(env.DB)).toBe(0)
  })

  it('depois do fim, POST /admin/game cria novo jogo e o antigo vai para o histórico', async () => {
    const { send, cookie, setNow, env } = await withGame()
    setNow(AFTER_END)
    expect((await send('POST', '/admin/game', { date: '2026-10-25' }, cookie)).status).toBe(201)
    const row = await env.DB.prepare('SELECT game_date FROM history').first<{ game_date: string }>()
    expect(row?.game_date).toBe(TODAY)
  })

  it('depois do fim, salvar um rascunho do jogo antigo -> 404', async () => {
    const { send, cookie, setNow } = await withGame()
    const p = (await (await send('POST', '/admin/players', { name: 'Ana', rating: 3 }, cookie)).json()) as { id: string }
    const g = (await (await send('GET', '/admin/game', undefined, cookie)).json()) as { id: string; revision: number }
    setNow(AFTER_END)
    const body = { gameId: g.id, revision: g.revision, paid: [p.id], draw: null }
    expect((await send('PUT', '/admin/game/state', body, cookie)).status).toBe(404)
    expect(await (await send('GET', '/admin/game', undefined, cookie)).json()).toBeNull()
  })

  it('a página pública (sem login) também finaliza', async () => {
    const { call, setNow, env } = await withGame()
    setNow(AFTER_END)
    expect(await (await call('/game')).text()).toBe('null')
    expect(await historyCount(env.DB)).toBe(1)
  })

  it('rotas que não tocam o jogo não finalizam', async () => {
    const { send, cookie, setNow, env } = await withGame()
    setNow(AFTER_END)
    expect((await send('GET', '/admin/me', undefined, cookie)).status).toBe(200)
    expect((await send('GET', '/admin/me')).status).toBe(401)
    expect(await historyCount(env.DB)).toBe(0)
  })
})

describe('robustez', () => {
  it('throw que não é Error -> 500 genérico com no-store', async () => {
    const { app, env } = setup()
    const db = {
      prepare: () => {
        throw 'boom'
      },
    } as unknown as D1Database
    const res = await app.request('/api/game', {}, { ...env, DB: db })
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'Erro interno' })
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })

  it('draw acima dos limites -> 400', async () => {
    const { send, session, saveState } = setup()
    const cookie = await session()
    await send('POST', '/admin/game', { date: TODAY }, cookie)
    const base = { teamCount: 2, teamSize: 2, teams: [[]], reserves: [], locks: {} }
    const locks = Object.fromEntries(Array.from({ length: 201 }, (_, i) => [`k${i}`, 1]))
    for (const body of [
      { ...base, locks },
      { ...base, teams: Array.from({ length: 9 }, () => []) },
      { ...base, teams: [Array.from({ length: 101 }, (_, i) => `p${i}`)] },
      { ...base, reserves: Array.from({ length: 101 }, (_, i) => `p${i}`) },
    ]) {
      const res = await saveState(cookie, { paid: [], draw: body })
      expect(res.status).toBe(400)
      expect(await res.json()).toEqual({ error: 'Corpo inválido' })
    }
  })

  it('cookie válido com ADMIN_PASSWORD vazio ou ausente -> 401', async () => {
    const { app, env, session } = setup()
    const cookie = await session()
    for (const pw of ['', undefined]) {
      const res = await app.request('/api/admin/me', { headers: { Cookie: cookie } }, { ...env, ADMIN_PASSWORD: pw })
      expect(res.status).toBe(401)
    }
  })

  it('PATCH /admin/players/:id com sucesso', async () => {
    const { send, session } = setup()
    const cookie = await session()
    const p = (await (await send('POST', '/admin/players', { name: 'Ana', rating: 3 }, cookie)).json()) as { id: string }
    const res = await send('PATCH', `/admin/players/${p.id}`, { name: 'Ana Maria', rating: 4.5 }, cookie)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ id: p.id, name: 'Ana Maria', rating: 4.5 })
  })

  it('bloqueio 429 expira após 15 minutos', async () => {
    const { login, setNow } = setup()
    for (let i = 0; i < 5; i++) await login('errada', '1.1.1.1')
    expect((await login('segredo', '1.1.1.1')).status).toBe(429)
    setNow(new Date(NOW.getTime() + 15 * 60_000 + 1000))
    expect((await login('segredo', '1.1.1.1')).status).toBe(200)
  })
})

describe('game time routes', () => {
  it('POST accepts a time and returns it; GET includes it', async () => {
    const { send, session } = setup()
    const cookie = await session()
    const res = await send('POST', '/admin/game', { date: TODAY, time: '20:30' }, cookie)
    expect(res.status).toBe(201)
    expect(((await res.json()) as { time: string }).time).toBe('20:30')
    const got = await send('GET', '/admin/game', undefined, cookie)
    expect(((await got.json()) as { time: string }).time).toBe('20:30')
  })

  it('POST without time defaults to 19:00', async () => {
    const { send, session } = setup()
    const cookie = await session()
    const res = await send('POST', '/admin/game', { date: TODAY }, cookie)
    expect(((await res.json()) as { time: string }).time).toBe('19:00')
  })

  it('rejects an invalid, non-string or past time with 400', async () => {
    const { send, session } = setup()
    const cookie = await session()
    const invalid = await send('POST', '/admin/game', { date: TODAY, time: '25:00' }, cookie)
    expect(invalid.status).toBe(400)
    expect(((await invalid.json()) as { error: string }).error).toBe('Hora inválida')
    const nonString = await send('POST', '/admin/game', { date: TODAY, time: 1900 }, cookie)
    expect(nonString.status).toBe(400)
    expect(((await nonString.json()) as { error: string }).error).toBe('Corpo inválido')
    const past = await send('POST', '/admin/game', { date: TODAY, time: '11:00' }, cookie)
    expect(past.status).toBe(400)
    expect(((await past.json()) as { error: string }).error).toBe(
      'Escolha um dia e uma hora que ainda não passaram.',
    )
  })

  it('PATCH updates the hour and validates it', async () => {
    const { send, session } = setup()
    const cookie = await session()
    await send('POST', '/admin/game', { date: TODAY }, cookie)
    const ok = await send('PATCH', '/admin/game', { date: TODAY, time: '21:00' }, cookie)
    expect(((await ok.json()) as { time: string }).time).toBe('21:00')
    expect((await send('PATCH', '/admin/game', { date: TODAY, time: '7:5' }, cookie)).status).toBe(400)
    expect((await send('PATCH', '/admin/game', { date: TODAY, time: null }, cookie)).status).toBe(400)
  })
})

describe('estado do jogo e bootstrap', () => {
  it('bootstrap devolve jogo, configurações e jogadores numa resposta', async () => {
    const { send, session } = setup()
    const cookie = await session()
    const empty = await send('GET', '/admin/bootstrap', undefined, cookie)
    expect(empty.status).toBe(200)
    expect(await empty.json()).toEqual({ game: null, settings: { memberSeesStars: false }, players: [] })
    const p = (await (await send('POST', '/admin/players', { name: 'Ana', rating: 3 }, cookie)).json()) as { id: string }
    await send('POST', '/admin/game', { date: TODAY }, cookie)
    const body = (await (await send('GET', '/admin/bootstrap', undefined, cookie)).json()) as {
      game: { date: string; paid: string[] }
      players: { id: string }[]
    }
    expect(body.game).toMatchObject({ date: TODAY, paid: [] })
    expect(body.players.map((x) => x.id)).toEqual([p.id])
  })

  it('PUT /admin/game/state salva confirmações e sorteio juntos', async () => {
    const { send, session, call, saveState } = setup()
    const cookie = await session()
    const ids: string[] = []
    for (const name of ['Ana', 'Bia']) {
      ids.push(((await (await send('POST', '/admin/players', { name, rating: 3 }, cookie)).json()) as { id: string }).id)
    }
    await send('POST', '/admin/game', { date: TODAY }, cookie)
    const draw = { teamCount: 2, teamSize: 1, teams: [[ids[0]!], [ids[1]!]], reserves: [], locks: {} }
    const res = await saveState(cookie, { paid: ids, draw })
    expect(res.status).toBe(200)
    expect(((await res.json()) as { paid: string[] }).paid.sort()).toEqual([...ids].sort())
    const pub = (await (await call('/game')).json()) as { teams: string[][] }
    expect(pub.teams.flat().sort()).toEqual([...ids].sort())
  })

  it('valida o corpo: 400 e 404', async () => {
    const { send, session, saveState } = setup()
    const cookie = await session()
    expect((await saveState(cookie, { paid: [], draw: null })).status).toBe(404)
    await send('POST', '/admin/game', { date: TODAY }, cookie)
    expect((await saveState(cookie, { paid: 'x', draw: null })).status).toBe(400)
    expect((await saveState(cookie, { paid: [] })).status).toBe(400)
    expect((await saveState(cookie, { paid: ['nope'], draw: null })).status).toBe(400)
    expect((await send('PUT', '/admin/game/state', { paid: [], draw: null }, cookie)).status).toBe(400)
    expect((await saveState(cookie, { paid: [], draw: null })).status).toBe(200)
  })

  it('revisão antiga -> 409 e nada muda', async () => {
    const { send, session, saveState } = setup()
    const cookie = await session()
    const p = (await (await send('POST', '/admin/players', { name: 'Ana', rating: 3 }, cookie)).json()) as { id: string }
    const g = (await (await send('POST', '/admin/game', { date: TODAY }, cookie)).json()) as { id: string; revision: number }
    expect((await saveState(cookie, { paid: [p.id], draw: null })).status).toBe(200)
    const stale = await send('PUT', '/admin/game/state', { gameId: g.id, revision: g.revision, paid: [], draw: null }, cookie)
    expect(stale.status).toBe(409)
    const now = (await (await send('GET', '/admin/game', undefined, cookie)).json()) as { paid: string[] }
    expect(now.paid).toEqual([p.id])
  })

  it('DELETE /admin/players/:id devolve o jogo ativo já sem o jogador', async () => {
    const { send, session, saveState } = setup()
    const cookie = await session()
    const p = (await (await send('POST', '/admin/players', { name: 'Ana', rating: 3 }, cookie)).json()) as { id: string }
    const empty = await send('DELETE', `/admin/players/${p.id}`, undefined, cookie)
    expect(await empty.json()).toEqual({ game: null })
    const q = (await (await send('POST', '/admin/players', { name: 'Bia', rating: 3 }, cookie)).json()) as { id: string }
    await send('POST', '/admin/game', { date: TODAY }, cookie)
    await saveState(cookie, { paid: [q.id], draw: null })
    const res = await send('DELETE', `/admin/players/${q.id}`, undefined, cookie)
    expect(res.status).toBe(200)
    expect(((await res.json()) as { game: { paid: string[] } }).game.paid).toEqual([])
  })
})

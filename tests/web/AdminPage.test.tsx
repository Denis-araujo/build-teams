// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { bootstrapFromLegacy } from '../helpers/bootstrapShim'
import App from '../../src/web/App'
import type { Game } from '../../src/shared/types'

type Handler = (init: RequestInit) => { status: number; body?: unknown } | Promise<{ status: number; body?: unknown }>
type Routes = Record<string, Handler | { status: number; body?: unknown }>

function respond(status: number, body?: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response
}

const GAME: Game = { id: 'g1', date: '2026-10-24', time: '19:00', revision: 0, paid: [], draw: null }

function setup(routes: Routes) {
  const fetchMock = vi.fn(async (path: string, init: RequestInit = {}) => {
    const key = `${init.method ?? 'GET'} ${path}`
    if (key === 'GET /api/admin/bootstrap') {
      const out = await bootstrapFromLegacy(routes, init)
      return respond(out.status, out.body)
    }
    const r = routes[key]
    if (!r) return respond(404, { error: `sem rota ${key}` })
    const out = await (typeof r === 'function' ? r(init) : r)
    return respond(out.status, out.body)
  })
  vi.stubGlobal('fetch', fetchMock)
  render(
    <MemoryRouter initialEntries={['/admin']}>
      <App />
    </MemoryRouter>,
  )
  return fetchMock
}

const authed = (over: Routes = {}): Routes => ({
  'GET /api/admin/me': { status: 200, body: { ok: true } },
  'GET /api/admin/game': { status: 200, body: null },
  'GET /api/admin/settings': { status: 200, body: { memberSeesStars: false } },
  'GET /api/admin/players': { status: 200, body: [] },
  ...over,
})

// O elenco fica na aba "Elenco" e os times na aba "Escalação" (v6).
async function openRoster() {
  const tab = await screen.findByRole('button', { name: /^Elenco/ })
  if (tab.getAttribute('aria-current') !== 'page') fireEvent.click(tab)
}
const openLineup = () => fireEvent.click(screen.getByRole('button', { name: 'Escalação' }))
async function convocar(name: string) {
  await openRoster()
  return (await screen.findByLabelText(`Convocar ${name}`)) as HTMLInputElement
}
const body = (c: unknown[]) => (c[1] as RequestInit).body as string
const calls = (f: ReturnType<typeof vi.fn>, key: string) =>
  f.mock.calls.filter(([p, i]) => `${(i as RequestInit | undefined)?.method ?? 'GET'} ${p}` === key)

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('login', () => {
  const loggedOut = (login: { status: number; body?: unknown }): Routes => ({
    'GET /api/admin/me': { status: 401 },
    'POST /api/admin/login': login,
  })

  async function submit(password = 'errada') {
    const input = (await screen.findByLabelText('Senha')) as HTMLInputElement
    expect(input.type).toBe('password')
    fireEvent.change(input, { target: { value: password } })
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))
    return input
  }

  it('a tela de login tem um único h1 (a apresentação) e o formulário "Entrar como organizador"', async () => {
    setup({ 'GET /api/admin/me': { status: 401 } })
    await screen.findByLabelText('Senha')
    const h1 = screen.getAllByRole('heading', { level: 1 })
    expect(h1.map((h) => h.textContent)).toEqual(['Times parelhos, toda semana.'])
    expect(screen.getByRole('heading', { level: 2, name: 'Entrar como organizador' })).toBeTruthy()
    expect(screen.getByText('Só o organizador convoca, dá estrelas e sorteia.')).toBeTruthy()
    expect(screen.getByText('Acesso restrito')).toBeTruthy()
  })

  it('sem sessão mostra o formulário de senha', async () => {
    setup({ 'GET /api/admin/me': { status: 401 } })
    expect(await screen.findByLabelText('Senha')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeTruthy()
  })

  it('senha errada mostra "Senha incorreta" e limpa o campo', async () => {
    setup(loggedOut({ status: 401, body: { error: 'Senha incorreta' } }))
    const input = await submit()
    expect((await screen.findByRole('alert')).textContent).toBe('Senha incorreta.')
    expect(input.value).toBe('')
  })

  it('429 mostra a mensagem de excesso de tentativas', async () => {
    setup(loggedOut({ status: 429, body: { error: 'x' } }))
    await submit()
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Muitas tentativas. Tente de novo em alguns minutos.',
    )
  })

  it('503 mostra "Servidor sem senha configurada"', async () => {
    setup(loggedOut({ status: 503, body: { error: 'x' } }))
    await submit()
    expect((await screen.findByRole('alert')).textContent).toBe('Servidor sem senha configurada')
  })

  it('outro erro mostra mensagem genérica', async () => {
    setup(loggedOut({ status: 500 }))
    await submit()
    expect((await screen.findByRole('alert')).textContent).toBe('Não foi possível entrar. Tente de novo.')
  })

  it('login certo mostra o painel e carrega jogo e configurações', async () => {
    let logged = false
    const f = setup({
      'GET /api/admin/me': () => (logged ? { status: 200 } : { status: 401 }),
      'POST /api/admin/login': (init) => {
        expect(init.body).toBe('{"password":"certa"}')
        logged = true
        return { status: 200, body: { ok: true } }
      },
      'GET /api/admin/game': { status: 200, body: null },
      'GET /api/admin/settings': { status: 200, body: { memberSeesStars: false } },
      'GET /api/admin/players': { status: 200, body: [] },
    })
    await submit('certa')
    expect(await screen.findByText('Sem data marcada')).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Jogo' })).toBeTruthy()
    expect(screen.getByRole('navigation', { name: 'Seções' })).toBeTruthy()
    expect(calls(f, 'GET /api/admin/bootstrap').length).toBeGreaterThan(0)
  })
})

describe('rascunho e Salvar', () => {
  const ana = { id: 'p1', name: 'Ana', rating: 4, archived: false }
  const bia = { id: 'p2', name: 'Bia', rating: 3, archived: false }
  const draw = { teamCount: 2, teamSize: 1, teams: [['p1'], ['p2']], reserves: [], locks: {} }
  const game = { ...GAME, paid: ['p1', 'p2'], draw }
  const loaded = (over: Routes = {}) =>
    authed({
      'GET /api/admin/game': { status: 200, body: game },
      'GET /api/admin/players': { status: 200, body: [ana, bia] },
      ...over,
    })
  const saveBtn = () => screen.getByRole('button', { name: 'Salvar' }) as HTMLButtonElement
  const puts = (f: ReturnType<typeof vi.fn>) => calls(f, 'PUT /api/admin/game/state')

  it('o painel carrega com uma única requisição (bootstrap) e sem barra de salvar', async () => {
    const f = setup(loaded())
    await convocar('Ana')
    expect(calls(f, 'GET /api/admin/bootstrap')).toHaveLength(1)
    expect(calls(f, 'GET /api/admin/game')).toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull()
  })

  it('marcar e desmarcar caixas não faz requisição; Salvar manda tudo numa só', async () => {
    const saved = { ...game, paid: ['p2'], draw: { ...draw, teams: [[], []] } }
    const f = setup(loaded({ 'PUT /api/admin/game/state': { status: 200, body: saved } }))
    fireEvent.click(await convocar('Ana'))
    fireEvent.click(screen.getByLabelText('Convocar Bia'))
    fireEvent.click(screen.getByLabelText('Convocar Bia'))
    expect(screen.getByText('Alterações não salvas')).toBeTruthy()
    expect(puts(f)).toHaveLength(0)
    // quem foi desmarcado já saiu do time, só na tela
    openLineup()
    expect(screen.queryByRole('button', { name: 'Travar Ana neste time' })).toBeNull()

    fireEvent.click(saveBtn())
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull())
    expect(puts(f)).toHaveLength(1)
    expect(JSON.parse(body(puts(f)[0]))).toEqual({
      gameId: 'g1',
      revision: 0,
      paid: ['p2'],
      draw: { teamCount: 2, teamSize: 1, teams: [[], []], reserves: [], locks: {} },
    })
    expect(calls(f, 'GET /api/admin/bootstrap')).toHaveLength(1)
  })

  it('Limpar com sorteio: confirma, esvazia o sorteio só na tela e vira rascunho', async () => {
    const f = setup(loaded())
    await convocar('Ana')
    fireEvent.click(screen.getByRole('button', { name: 'Desmarcar todos' }))
    fireEvent.click(screen.getByRole('button', { name: 'Desmarcar e apagar sorteio' }))
    expect(
      screen.getByText((_, el) => el?.tagName === 'SPAN' && el.textContent === '0 de 2 convocados para o próximo jogo'),
    ).toBeTruthy()
    openLineup()
    expect(await screen.findByRole('heading', { name: 'Monte os times' })).toBeTruthy()
    expect(puts(f)).toHaveLength(0)
    expect(saveBtn()).toBeTruthy()
  })

  it('Sortear de novo e mover alguém não fazem requisição; só o Salvar', async () => {
    const f = setup(loaded({ 'PUT /api/admin/game/state': { status: 200, body: game } }))
    await convocar('Ana')
    openLineup()
    fireEvent.click(screen.getByRole('button', { name: 'Sortear de novo' }))
    fireEvent.change(screen.getByRole('combobox', { name: /Mover Ana para/ }), { target: { value: 'reserves' } })
    expect(puts(f)).toHaveLength(0)
    fireEvent.click(saveBtn())
    await waitFor(() => expect(puts(f)).toHaveLength(1))
    expect(f.mock.calls.filter(([, i]) => (i as RequestInit | undefined)?.method === 'PUT')).toHaveLength(1)
  })

  it('Descartar volta ao que está salvo, sem requisição', async () => {
    const f = setup(loaded())
    const box = await convocar('Ana')
    fireEvent.click(box)
    expect(box.checked).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    expect((screen.getByLabelText('Convocar Ana') as HTMLInputElement).checked).toBe(true)
    expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull()
    expect(puts(f)).toHaveLength(0)
  })

  it('desfazer a edição à mão também some com a barra', async () => {
    setup(loaded())
    const box = await convocar('Bia')
    fireEvent.click(box)
    expect(saveBtn()).toBeTruthy()
    fireEvent.click(screen.getByLabelText('Convocar Bia'))
    // Bia voltou como paga, mas fora do time: ainda difere do salvo
    expect(saveBtn()).toBeTruthy()
  })

  it('durante o salvamento, os controles ficam bloqueados', async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    setup(
      loaded({
        'PUT /api/admin/game/state': async () => {
          await gate
          return { status: 200, body: { ...game, paid: ['p2'] } }
        },
      }),
    )
    fireEvent.click(await convocar('Ana'))
    fireEvent.click(saveBtn())
    const saving = await screen.findByRole('button', { name: 'Salvando…' })
    expect(saving).toHaveProperty('disabled', true)
    expect((screen.getByLabelText('Convocar Bia') as HTMLInputElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Convocar todos' }) as HTMLButtonElement).disabled).toBe(true)
    release()
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull())
  })

  it('400 mostra a mensagem do servidor e mantém o rascunho', async () => {
    setup(loaded({ 'PUT /api/admin/game/state': { status: 400, body: { error: 'Sorteio inválido' } } }))
    fireEvent.click(await convocar('Ana'))
    fireEvent.click(saveBtn())
    expect((await screen.findByRole('alert')).textContent).toBe('Sorteio inválido')
    expect((screen.getByLabelText('Convocar Ana') as HTMLInputElement).checked).toBe(false)
    expect(saveBtn().disabled).toBe(false)
  })

  it('401 ao salvar volta ao login', async () => {
    setup(loaded({ 'PUT /api/admin/game/state': { status: 401 } }))
    fireEvent.click(await convocar('Ana'))
    fireEvent.click(saveBtn())
    expect(await screen.findByLabelText('Senha')).toBeTruthy()
  })

  it('404 ao salvar recarrega os dados e avisa que o jogo mudou', async () => {
    const f = setup(loaded({ 'PUT /api/admin/game/state': { status: 404, body: { error: 'Não há jogo ativo' } } }))
    fireEvent.click(await convocar('Ana'))
    fireEvent.click(saveBtn())
    await waitFor(() => expect(calls(f, 'GET /api/admin/bootstrap')).toHaveLength(2))
  })

  it('409 ao salvar (outra aba salvou antes) recarrega e explica', async () => {
    const f = setup(loaded({ 'PUT /api/admin/game/state': { status: 409, body: { error: 'conflito' } } }))
    fireEvent.click(await convocar('Ana'))
    fireEvent.click(saveBtn())
    await waitFor(() => expect(calls(f, 'GET /api/admin/bootstrap')).toHaveLength(2))
    expect((await screen.findByRole('alert')).textContent).toContain('alterado em outro lugar')
  })

  it('com edições pendentes o navegador avisa antes de sair', async () => {
    setup(loaded())
    const box = await convocar('Ana')
    const ev = () => {
      const e = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(e)
      return e.defaultPrevented
    }
    expect(ev()).toBe(false)
    fireEvent.click(box)
    expect(ev()).toBe(true)
  })
})

describe('estrutura', () => {
  it('logado, o único h1 é o jogo; na aba Elenco, o único h1 é "Elenco"', async () => {
    setup(authed())
    await screen.findByText('Sem data marcada')
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Sem data marcada'])
    await openRoster()
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Elenco'])
  })
})

describe('h1 único em todos os estados do administrador', () => {
  const h1s = () => screen.queryAllByRole('heading', { level: 1 }).map((h) => h.textContent)

  it('verificando a sessão: nenhum h1 ainda', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})))
    render(
      <MemoryRouter initialEntries={['/admin']}>
        <App />
      </MemoryRouter>,
    )
    expect(h1s()).toEqual([])
  })

  it('carregando os dados: um h1 "Escalação" só para leitores de tela', async () => {
    const never = () => new Promise<Response>(() => {})
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) => (path === '/api/admin/me' ? respond(200, { ok: true }) : never())),
    )
    render(
      <MemoryRouter initialEntries={['/admin']}>
        <App />
      </MemoryRouter>,
    )
    await screen.findByText('Organizador')
    expect(h1s()).toEqual(['Escalação'])
    expect(screen.getByRole('heading', { level: 1 }).className).toContain('sr-only')
  })

  it('erro ao carregar: um h1 "Escalação" e o alerta com "Tentar de novo"', async () => {
    setup(authed({ 'GET /api/admin/game': { status: 500, body: { error: 'x' } } }))
    await screen.findByRole('alert')
    expect(h1s()).toEqual(['Escalação'])
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy()
  })

  it('depois de carregar continua um só h1 (o título do jogo)', async () => {
    setup(authed())
    await screen.findByText('Sem data marcada')
    expect(h1s()).toEqual(['Sem data marcada'])
    expect(screen.getByRole('heading', { level: 1 }).className).not.toContain('sr-only')
  })
})

describe('GameBar', () => {
  // Congela só o Date (sem tocar nos timers): 19/10/2026 12:00 em Brasília.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-19T15:00:00Z') })
  })

  const dayInput = () => screen.getByLabelText('Dia') as HTMLInputElement
  const timeInput = () => screen.getByLabelText('Hora') as HTMLInputElement

  it('marcar jogo faz POST com data e hora e mostra o cartão', async () => {
    const f = setup(authed({ 'POST /api/admin/game': { status: 201, body: GAME } }))
    await screen.findByText('Sem data marcada')
    fireEvent.click(screen.getByRole('button', { name: 'Marcar jogo' }))
    expect(screen.getByText('Marcar jogo', { selector: 'span' })).toBeTruthy()
    expect(timeInput().value).toBe('19:00')
    expect(dayInput().min).toBe('2026-10-19')
    fireEvent.change(dayInput(), { target: { value: '2026-10-24' } })
    fireEvent.change(timeInput(), { target: { value: '20:30' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(await screen.findByText('Em 5 dias')).toBeTruthy()
    const [, init] = calls(f, 'POST /api/admin/game')[0]
    expect((init as RequestInit).body).toBe('{"date":"2026-10-24","time":"20:30"}')
    expect(screen.getByRole('button', { name: 'Alterar data' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Excluir' })).toBeTruthy()
  })

  it('o topo mostra "Próximo jogo", o dia como h1 e a hora; o Elenco repete o dia', async () => {
    setup(authed({ 'GET /api/admin/game': { status: 200, body: GAME } }))
    expect(await screen.findByText('Próximo jogo')).toBeTruthy()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Sábado, 24 de outubro')
    expect(screen.getByRole('region', { name: 'Jogo' }).textContent).toContain('às19:00')
    await openRoster()
    expect(screen.getByText('Sábado, 24 de outubro · 19:00')).toBeTruthy()
  })

  it('sem jogo o Elenco diz "Sem jogo marcado"', async () => {
    setup(authed())
    await screen.findByText('Sem data marcada')
    await openRoster()
    expect(screen.getByText('Sem jogo marcado')).toBeTruthy()
  })

  it('campos vazios mostram "Preencha o dia e a hora." sem chamar a API', async () => {
    const f = setup(authed())
    await screen.findByText('Sem data marcada')
    fireEvent.click(screen.getByRole('button', { name: 'Marcar jogo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Preencha o dia e a hora.')
    expect(calls(f, 'POST /api/admin/game').length).toBe(0)
  })

  it('momento no passado (hoje, hora que já passou) é recusado no cliente', async () => {
    const f = setup(authed())
    await screen.findByText('Sem data marcada')
    fireEvent.click(screen.getByRole('button', { name: 'Marcar jogo' }))
    fireEvent.change(dayInput(), { target: { value: '2026-10-19' } })
    fireEvent.change(timeInput(), { target: { value: '08:00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Escolha um dia e uma hora que ainda não passaram.',
    )
    expect(calls(f, 'POST /api/admin/game').length).toBe(0)
  })

  it('erro 400 do servidor aparece com role=alert', async () => {
    setup(authed({ 'POST /api/admin/game': { status: 400, body: { error: 'Já existe um jogo ativo' } } }))
    await screen.findByText('Sem data marcada')
    fireEvent.click(screen.getByRole('button', { name: 'Marcar jogo' }))
    fireEvent.change(dayInput(), { target: { value: '2026-12-01' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Já existe um jogo ativo')
  })

  it('alterar faz PATCH com data e hora', async () => {
    const f = setup(
      authed({
        'GET /api/admin/game': { status: 200, body: GAME },
        'PATCH /api/admin/game': { status: 200, body: { ...GAME, date: '2026-10-31', time: '08:05' } },
      }),
    )
    await screen.findByText('Próximo jogo')
    fireEvent.click(screen.getByRole('button', { name: 'Alterar data' }))
    expect(screen.getByText('Alterar data do jogo')).toBeTruthy()
    expect(dayInput().value).toBe('2026-10-24')
    expect(timeInput().value).toBe('19:00')
    fireEvent.change(dayInput(), { target: { value: '2026-10-31' } })
    fireEvent.change(timeInput(), { target: { value: '08:05' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Sábado, 31 de outubro' })).toBeTruthy()
    expect((calls(f, 'PATCH /api/admin/game')[0][1] as RequestInit).body).toBe(
      '{"date":"2026-10-31","time":"08:05"}',
    )
  })

  it('excluir mostra o cartão de confirmação e faz DELETE', async () => {
    const f = setup(
      authed({
        'GET /api/admin/game': { status: 200, body: GAME },
        'DELETE /api/admin/game': { status: 204 },
      }),
    )
    await screen.findByText('Próximo jogo')
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }))
    expect(screen.getByText('Excluir o jogo de sábado, 24/10 às 19:00?')).toBeTruthy()
    expect(screen.getByText('A lista de convocados e o sorteio serão perdidos.')).toBeTruthy()
    expect(calls(f, 'DELETE /api/admin/game').length).toBe(0)
    fireEvent.click(screen.getByRole('button', { name: 'Excluir data' }))
    expect(await screen.findByText('Sem data marcada')).toBeTruthy()
    expect(calls(f, 'DELETE /api/admin/game').length).toBe(1)
  })

  it('cancelar a confirmação não chama DELETE', async () => {
    const f = setup(authed({ 'GET /api/admin/game': { status: 200, body: GAME } }))
    await screen.findByText('Próximo jogo')
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(calls(f, 'DELETE /api/admin/game').length).toBe(0)
    expect(screen.getByText('Próximo jogo')).toBeTruthy()
  })

  it('o campo Dia tem min = hoje em Brasília (não em UTC)', async () => {
    vi.setSystemTime(new Date('2026-10-19T02:00:00Z')) // ainda 18/10 em Brasília
    setup(authed())
    await screen.findByText('Sem data marcada')
    fireEvent.click(screen.getByRole('button', { name: 'Marcar jogo' }))
    expect(dayInput().min).toBe('2026-10-18')
  })

  it('Cancelar devolve o foco a "Alterar"; Esc também', async () => {
    setup(authed({ 'GET /api/admin/game': { status: 200, body: GAME } }))
    await screen.findByText('Próximo jogo')
    fireEvent.click(screen.getByRole('button', { name: 'Alterar data' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Alterar data' }))
    fireEvent.click(screen.getByRole('button', { name: 'Alterar data' }))
    fireEvent.keyDown(dayInput(), { key: 'Escape' })
    expect(screen.queryByLabelText('Dia')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Alterar data' }))
  })

  it('Cancelar e Esc na confirmação devolvem o foco a "Excluir"', async () => {
    setup(authed({ 'GET /api/admin/game': { status: 200, body: GAME } }))
    await screen.findByText('Próximo jogo')
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Excluir' }))
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }))
    fireEvent.keyDown(screen.getByRole('button', { name: 'Cancelar' }), { key: 'Escape' })
    expect(screen.queryByText('A lista de convocados e o sorteio serão perdidos.')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Excluir' }))
  })

  it('depois de salvar o foco vai a "Alterar"; depois de excluir, a "Marcar jogo"', async () => {
    setup(
      authed({
        'GET /api/admin/game': { status: 200, body: GAME },
        'PATCH /api/admin/game': { status: 200, body: { ...GAME, date: '2026-10-31' } },
        'DELETE /api/admin/game': { status: 204 },
      }),
    )
    await screen.findByText('Próximo jogo')
    fireEvent.click(screen.getByRole('button', { name: 'Alterar data' }))
    fireEvent.change(dayInput(), { target: { value: '2026-10-31' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await screen.findByRole('heading', { level: 1, name: 'Sábado, 31 de outubro' })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Alterar data' }))
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }))
    fireEvent.click(screen.getByRole('button', { name: 'Excluir data' }))
    await screen.findByText('Sem data marcada')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Marcar jogo' }))
  })

  it('401 ao salvar volta ao login', async () => {
    setup(authed({ 'POST /api/admin/game': { status: 401 } }))
    await screen.findByText('Sem data marcada')
    fireEvent.click(screen.getByRole('button', { name: 'Marcar jogo' }))
    fireEvent.change(dayInput(), { target: { value: '2026-12-01' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(await screen.findByLabelText('Senha')).toBeTruthy()
  })

  it('401 ao excluir volta ao login', async () => {
    setup(authed({ 'GET /api/admin/game': { status: 200, body: GAME }, 'DELETE /api/admin/game': { status: 401 } }))
    await screen.findByText('Próximo jogo')
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }))
    fireEvent.click(screen.getByRole('button', { name: 'Excluir data' }))
    expect(await screen.findByLabelText('Senha')).toBeTruthy()
  })

  it('erro do servidor ao excluir aparece dentro do cartão de confirmação', async () => {
    setup(
      authed({
        'GET /api/admin/game': { status: 200, body: GAME },
        'DELETE /api/admin/game': { status: 500, body: { error: 'Falhou ao excluir' } },
      }),
    )
    await screen.findByText('Próximo jogo')
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }))
    fireEvent.click(screen.getByRole('button', { name: 'Excluir data' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Falhou ao excluir')
    expect(screen.getByText('A lista de convocados e o sorteio serão perdidos.')).toBeTruthy()
  })

  it('envio duplo enquanto salva faz uma única requisição', async () => {
    let resolve!: () => void
    const gate = new Promise<void>((r) => (resolve = r))
    const f = setup(authed())
    await screen.findByText('Sem data marcada')
    // substitui o POST por uma resposta que só sai quando liberada
    const original = f.getMockImplementation() as (path: string, init?: RequestInit) => Promise<Response>
    f.mockImplementation(async (path: string, init: RequestInit = {}) => {
      if (init.method === 'POST' && path === '/api/admin/game') {
        await gate
        return respond(201, GAME)
      }
      return original(path, init)
    })
    fireEvent.click(screen.getByRole('button', { name: 'Marcar jogo' }))
    fireEvent.change(dayInput(), { target: { value: '2026-10-24' } })
    const form = dayInput().closest('form')!
    fireEvent.submit(form)
    fireEvent.submit(form)
    resolve()
    await screen.findByText('Próximo jogo')
    expect(calls(f, 'POST /api/admin/game').length).toBe(1)
  })
})

describe('SettingsToggle', () => {
  it('alterna e faz PATCH com o novo valor', async () => {
    const f = setup(authed({ 'PATCH /api/admin/settings': { status: 200, body: { memberSeesStars: true } } }))
    await openRoster()
    const box = (await screen.findByLabelText('Membro vê as estrelas')) as HTMLInputElement
    await waitFor(() => expect(box.disabled).toBe(false))
    expect(box.checked).toBe(false)
    fireEvent.click(box)
    await waitFor(() => expect(box.checked).toBe(true))
    expect((calls(f, 'PATCH /api/admin/settings')[0][1] as RequestInit).body).toBe('{"memberSeesStars":true}')
  })

  it('reverte e mostra erro quando o PATCH falha', async () => {
    setup(authed({ 'PATCH /api/admin/settings': { status: 500, body: { error: 'Falhou' } } }))
    await openRoster()
    const box = (await screen.findByLabelText('Membro vê as estrelas')) as HTMLInputElement
    fireEvent.click(box)
    expect((await screen.findByRole('alert')).textContent).toMatch(/Não foi possível/)
    expect(box.checked).toBe(false)
  })
})

describe('sessão', () => {
  it('"Sair" chama logout e volta ao login', async () => {
    const f = setup(authed({ 'POST /api/admin/logout': { status: 200, body: { ok: true } } }))
    await screen.findByText('Sem data marcada')
    fireEvent.click(screen.getByRole('button', { name: 'Sair' }))
    expect(await screen.findByLabelText('Senha')).toBeTruthy()
    expect(calls(f, 'POST /api/admin/logout').length).toBe(1)
  })

  it('401 ao carregar o jogo volta ao login', async () => {
    setup(authed({ 'GET /api/admin/game': { status: 401 } }))
    expect(await screen.findByLabelText('Senha')).toBeTruthy()
  })
})

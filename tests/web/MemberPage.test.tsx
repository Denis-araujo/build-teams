// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from '../../src/web/App'
import type { PublicGame } from '../../src/shared/types'

function respond(body: unknown, ok = true, status = 200) {
  return { ok, status, json: async () => body } as Response
}

function game(over: Partial<PublicGame> = {}): PublicGame {
  return {
    date: '2026-10-17',
    time: '19:00',
    showStars: false,
    players: [
      { id: 'p1', name: 'Rafael', paid: true },
      { id: 'p2', name: 'Bruno', paid: false },
    ],
    teams: [],
    reserves: [],
    ...over,
  }
}

function setup(body: unknown) {
  const fetchMock = vi.fn(async () => respond(body))
  vi.stubGlobal('fetch', fetchMock)
  render(
    <MemoryRouter initialEntries={['/']}>
      <App />
    </MemoryRouter>,
  )
  return fetchMock
}

const STARS = '[aria-label$="estrelas"], [aria-label$="estrela"]'
const DAY = 'Sábado, 17 de outubro'
// A lista de jogadores fica na aba "Elenco" (v6).
const openRoster = async () => fireEvent.click(await screen.findByRole('button', { name: /^Elenco/ }))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('MemberPage', () => {
  it('enquanto carrega mostra só o loading; jogo e jogadores entram juntos quando a resposta chega', async () => {
    let release!: (r: Response) => void
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((res) => (release = res))))
    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    )
    expect(screen.getByRole('status').textContent).toBe('Carregando a escalação…')
    expect(screen.queryByText('Sem data marcada')).toBeNull()
    expect(screen.queryByRole('button', { name: /^Elenco/ })).toBeNull()
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Escalação'])

    await act(async () => release(respond(game())))
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(DAY)
    await openRoster()
    expect(screen.getByText('Rafael')).toBeTruthy()
  })

  it('sem jogo: o loading some e aparece "Sem data marcada"', async () => {
    setup(null)
    expect(screen.getByRole('status')).toBeTruthy()
    expect(await screen.findByText('Sem data marcada')).toBeTruthy()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('sem jogo: "Sem data marcada" é o h1, com o aviso de que os times não foram sorteados', async () => {
    setup(null)
    expect(await screen.findByText('Sem data marcada')).toBeTruthy()
    expect(screen.getByText('O organizador ainda não definiu o dia e a hora.')).toBeTruthy()
    expect(screen.getByText('Os times ainda não foram sorteados')).toBeTruthy()
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Sem data marcada'])
  })

  it('erro na primeira busca (sem dados) ainda tem um único h1', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => respond({ error: 'x' }, false, 500)))
    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    )
    await screen.findByRole('status')
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Escalação'])
  })

  it('primeira busca falha: avisa que tenta de novo e não diz que não há jogo; o próximo poll recupera', async () => {
    vi.useFakeTimers()
    let n = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => (n++ === 0 ? respond({ error: 'x' }, false, 500) : respond(game()))),
    )
    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    )
    await act(async () => {})
    expect(screen.getByRole('status').textContent).toBe('Não foi possível carregar a escalação. Tentando de novo…')
    expect(screen.queryByText('Sem data marcada')).toBeNull()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30000)
    })
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(DAY)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('mostra o dia, a hora e o elenco com "fora" para quem não pagou, sem botões de admin', async () => {
    setup(game())
    expect(await screen.findByText('Próximo jogo')).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Jogo' }).textContent).toContain(`${DAY}às19:00`)
    expect(screen.queryByRole('button', { name: 'Alterar data' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Excluir' })).toBeNull()
    expect(screen.getByText('Os times ainda não foram sorteados')).toBeTruthy()
    await openRoster()
    expect(screen.getByText('Sábado, 17 de outubro · 19:00')).toBeTruthy()
    expect(screen.getByText('Rafael')).toBeTruthy()
    expect(screen.getByText('Bruno')).toBeTruthy()
    expect(
      screen.getByText((_, el) => el?.tagName === 'SPAN' && el.textContent === '1 de 2 convocados para o próximo jogo'),
    ).toBeTruthy()
    expect(screen.getAllByText('fora')).toHaveLength(1)
    expect(screen.getByText('Bruno').className).toContain('opacity-50')
    expect(screen.getByText('Rafael').className).not.toContain('opacity-50')
    expect(screen.getByText('Bruno').closest('li')!.className).not.toContain('opacity-50')
    expect(screen.queryByText('Pago')).toBeNull()
    expect(screen.queryByText('Aguardando')).toBeNull()
  })

  it('sem rating na resposta não há estrelas na tela', async () => {
    setup(game())
    await openRoster()
    await screen.findByText('Rafael')
    expect(document.querySelector(STARS)).toBeNull()
  })

  it('com rating mostra as estrelas', async () => {
    setup(
      game({
        showStars: true,
        players: [{ id: 'p1', name: 'Rafael', paid: true, rating: 4.5 }],
      }),
    )
    await openRoster()
    await screen.findByText('Rafael')
    expect(screen.getByLabelText('4,5 estrelas')).toBeTruthy()
  })

  it('depois do sorteio mostra times (por id) e reservas', async () => {
    setup(
      game({
        players: [
          { id: 'p1', name: 'Rafael', paid: true },
          { id: 'p2', name: 'Bruno', paid: true },
          { id: 'p3', name: 'Caio', paid: false },
        ],
        teams: [['p1'], ['p2']],
        reserves: ['p3'],
      }),
    )
    expect(await screen.findByRole('heading', { name: 'Time A' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Time B' })).toBeTruthy()
    expect(screen.getAllByText('1 jogador')).toHaveLength(2)
    expect(screen.getByRole('heading', { name: 'Banco · 1' })).toBeTruthy()
    const cardA = screen.getByRole('heading', { name: 'Time A' }).closest('section')!
    expect(cardA.textContent).toContain('Rafael')
    expect(cardA.textContent).not.toContain('p1')
    const reserves = screen.getByRole('heading', { name: 'Banco · 1' }).closest('section')!
    expect(reserves.textContent).toContain('Caio')
    expect(document.body.textContent).not.toMatch(/p[123]/)
    expect(screen.queryByText('Os times ainda não foram sorteados')).toBeNull()
  })

  it('o rótulo "fora" não é atenuado e usa o texto secundário (contraste >= 4,5:1)', async () => {
    setup(game())
    await openRoster()
    const fora = await screen.findByText('fora')
    expect(fora.closest('.opacity-50')).toBeNull()
    expect(fora.className).toContain('text-muted')
    expect(fora.className).toContain('bg-line')
    expect(fora.className).toContain('text-[11px]')
  })

  describe('números do topo', () => {
    const drawn = {
      players: [
        { id: 'p1', name: 'Rafael', paid: true },
        { id: 'p2', name: 'Bruno', paid: true },
      ],
      teams: [['p1'], ['p2']],
    }

    it('com times: em quadra, no banco e o formato', async () => {
      setup(game({ ...drawn, teamCount: 2, teamSize: 6 }))
      expect(await screen.findByText('2×6')).toBeTruthy()
      expect(screen.getByText('Em quadra')).toBeTruthy()
      expect(screen.getByText('No banco')).toBeTruthy()
    })

    it('sem times: convocados e o formato', async () => {
      setup(game({ teamCount: 2, teamSize: 6 }))
      await screen.findByText('Os times ainda não foram sorteados')
      expect(screen.getByText('Convocados')).toBeTruthy()
      expect(screen.getByText('2×6')).toBeTruthy()
    })

    it('sem o formato na resposta, o número "Formato" some', async () => {
      setup(game(drawn))
      await screen.findByRole('heading', { name: 'Time A' })
      expect(screen.queryByText('Formato')).toBeNull()
    })
  })

  it('nomes repetidos: cada card mostra as próprias estrelas', async () => {
    setup(
      game({
        showStars: true,
        players: [
          { id: 'p1', name: 'João', paid: true, rating: 2 },
          { id: 'p2', name: 'João', paid: true, rating: 4.5 },
        ],
        teams: [['p1'], ['p2']],
      }),
    )
    const a = (await screen.findByRole('heading', { name: 'Time A' })).closest('section')!
    const b = screen.getByRole('heading', { name: 'Time B' }).closest('section')!
    expect(a.querySelector('[aria-label="2 estrelas"]')).not.toBeNull()
    expect(a.querySelector('[aria-label="4,5 estrelas"]')).toBeNull()
    expect(b.querySelector('[aria-label="4,5 estrelas"]')).not.toBeNull()
  })

  it('id desconhecido num time não quebra a tela', async () => {
    setup(
      game({
        players: [{ id: 'p1', name: 'Rafael', paid: true }],
        teams: [['p1', 'zzz']],
        reserves: ['yyy'],
      }),
    )
    const card = (await screen.findByRole('heading', { name: 'Time A' })).closest('section')!
    expect(card.textContent).toContain('Rafael')
    expect(card.textContent).toContain('1 jogador')
    expect(document.body.textContent).not.toContain('zzz')
    expect(screen.queryByRole('heading', { name: /^Banco/ })).toBeNull()
  })

  it('o único h1 é o dia do jogo; na aba Elenco, o único h1 é "Elenco"', async () => {
    setup(game())
    expect(await screen.findByRole('heading', { level: 1, name: DAY })).toBeTruthy()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    await openRoster()
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Elenco'])
  })

  it('estrelas dentro dos cards quando há rating', async () => {
    setup(
      game({
        showStars: true,
        players: [{ id: 'p1', name: 'Rafael', paid: true, rating: 3.5 }],
        teams: [['p1']],
      }),
    )
    const card = (await screen.findByRole('heading', { name: 'Time A' })).closest('section')!
    expect(card.querySelector('[aria-label="3,5 estrelas"]')).not.toBeNull()
  })

  describe('sem jogo x sem elenco', () => {
    const IMG_ALT = 'Ilustração de uma jogadora de vôlei triste ao lado de uma bola, com a quadra vazia'

    it('sem jogo: "Sem data marcada" e nenhuma ilustração', async () => {
      setup(null)
      expect(await screen.findByText('Sem data marcada')).toBeTruthy()
      expect(screen.queryByRole('img', { name: IMG_ALT })).toBeNull()
      expect(document.querySelector('img')).toBeNull()
    })

    it('jogo sem nenhum jogador: tela "sem elenco" com a ilustração, o título e a pílula do jogo', async () => {
      setup(game({ players: [] }))
      const img = (await screen.findByRole('img', { name: IMG_ALT })) as HTMLImageElement
      expect(img.getAttribute('src')).toBe('/images/membro-elenco-vazio.webp')
      expect(img.getAttribute('width')).toBe('720')
      expect(img.getAttribute('height')).toBe('540')
      expect(img.getAttribute('loading')).toBe('eager')
      expect(img.className).toContain('object-cover')
      expect(img.parentElement!.className).toContain('max-w-[400px]')
      expect(img.parentElement!.className).toContain('aspect-[4/3]')
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('A lista de jogadores ainda está vazia')
      expect(
        screen.getByText(
          'O organizador ainda não cadastrou ninguém. Quando o elenco estiver pronto e os times forem sorteados, a escalação aparece aqui.',
        ),
      ).toBeTruthy()
      // A pílula tem ícone, rótulo e data: o texto completo é o do elemento.
      expect(
        screen.getByText((_, el) => el?.tagName === 'SPAN' && el.textContent === 'Próximo jogo Sábado, 17 de outubro · 19:00'),
      ).toBeTruthy()
      // o cabeçalho continua; o cartão do jogo, o aviso de times e o elenco não aparecem
      expect(screen.getByText('Membro')).toBeTruthy()
      expect(screen.queryByRole('region', { name: 'Jogo' })).toBeNull()
      expect(screen.queryByText('Sem data marcada')).toBeNull()
      expect(screen.queryByText('Os times ainda não foram sorteados')).toBeNull()
      expect(screen.queryByRole('button', { name: /^Elenco/ })).toBeNull()
    })

    it('sem elenco tem um único h1 (o da própria tela)', async () => {
      setup(game({ players: [] }))
      await screen.findByRole('img')
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    })

    it('com elenco e sem sorteio: aviso dos times, sem ilustração', async () => {
      setup(game())
      expect(await screen.findByText('Os times ainda não foram sorteados')).toBeTruthy()
      expect(document.querySelector('img')).toBeNull()
      expect(screen.getByRole('region', { name: 'Jogo' })).toBeTruthy()
    })

    it('times só com listas vazias ou ids desconhecidos contam como sem sorteio', async () => {
      setup(game({ teams: [[], ['zzz']], reserves: [] }))
      expect(await screen.findByText('Os times ainda não foram sorteados')).toBeTruthy()
      expect(screen.queryByRole('heading', { name: 'Time A' })).toBeNull()
    })
  })

  describe('Equilíbrio', () => {
    const drawn = (over: Partial<PublicGame> = {}) =>
      game({
        showStars: true,
        players: [
          { id: 'p1', name: 'Rafael', paid: true, rating: 4 },
          { id: 'p2', name: 'Bruno', paid: true, rating: 3.5 },
        ],
        teams: [['p1'], ['p2']],
        ...over,
      })

    it('com times e estrelas visíveis mostra a tag, a diferença e a barra', async () => {
      setup(drawn())
      expect(await screen.findByText('Equilibrado')).toBeTruthy()
      expect(screen.getByText('Diferença de 0,5 ★')).toBeTruthy()
      expect(Array.from(screen.getByTestId('balance-bar').children).map((c) => c.textContent)).toEqual(['A4 ★', 'B3,5 ★'])
    })

    it('estrelas escondidas: sem equilíbrio e sem nenhuma nota na tela', async () => {
      setup(game({ teams: [['p1'], ['p2']] }))
      await screen.findByRole('heading', { name: 'Time A' })
      expect(screen.queryByText('Equilibrado')).toBeNull()
      expect(screen.queryByTestId('balance-bar')).toBeNull()
      expect(document.querySelector(STARS)).toBeNull()
      expect(document.body.textContent).not.toMatch(/★|Diferença/)
    })

    it('estrelas visíveis mas sem sorteio: sem equilíbrio', async () => {
      setup(drawn({ teams: [] }))
      await screen.findByText('Os times ainda não foram sorteados')
      expect(screen.queryByTestId('balance-bar')).toBeNull()
    })
  })

  describe('atualização automática', () => {
    beforeEach(() => {
      vi.useFakeTimers()
    })

    it('busca de novo depois de 30 segundos', async () => {
      const fetchMock = setup(game())
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0)
      })
      expect(fetchMock).toHaveBeenCalledTimes(1)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30000)
      })
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it('mantém os dados antigos quando a atualização falha', async () => {
      const fetchMock = setup(game())
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0)
      })
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(DAY)
      fetchMock.mockImplementation(async () => respond({}, false, 500))
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30000)
      })
      expect(fetchMock).toHaveBeenCalledTimes(2)
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(DAY)
    })

    it('resposta antiga não sobrescreve a mais nova', async () => {
      const resolvers: ((r: Response) => void)[] = []
      const fetchMock = vi.fn(() => new Promise<Response>((res) => resolvers.push(res)))
      vi.stubGlobal('fetch', fetchMock)
      render(
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>,
      )
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'))
      })
      expect(resolvers).toHaveLength(2)
      const newer = game({ players: [{ id: 'p9', name: 'Novo', paid: true }] })
      const older = game({ players: [{ id: 'p8', name: 'Antigo', paid: true }] })
      await act(async () => {
        resolvers[1](respond(newer))
        await vi.advanceTimersByTimeAsync(0)
      })
      await act(async () => {
        resolvers[0](respond(older))
        await vi.advanceTimersByTimeAsync(0)
      })
      fireEvent.click(screen.getByRole('button', { name: /^Elenco/ }))
      expect(screen.getByText('Novo')).toBeTruthy()
      expect(screen.queryByText('Antigo')).toBeNull()
    })

    it('ao desmontar, não busca mais', async () => {
      const fetchMock = setup(game())
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0)
      })
      cleanup()
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'))
        await vi.advanceTimersByTimeAsync(90000)
      })
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it('busca de novo quando a aba volta a ficar visível', async () => {
      const fetchMock = setup(game())
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0)
      })
      expect(fetchMock).toHaveBeenCalledTimes(1)
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'))
        await vi.advanceTimersByTimeAsync(0)
      })
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it('não busca no intervalo enquanto a aba está escondida', async () => {
      const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
      try {
        const fetchMock = setup(game())
        await act(async () => {
          await vi.advanceTimersByTimeAsync(0)
        })
        expect(fetchMock).toHaveBeenCalledTimes(1)
        await act(async () => {
          await vi.advanceTimersByTimeAsync(90000)
        })
        expect(fetchMock).toHaveBeenCalledTimes(1)
        state.mockReturnValue('visible')
        await act(async () => {
          await vi.advanceTimersByTimeAsync(30000)
        })
        expect(fetchMock).toHaveBeenCalledTimes(2)
      } finally {
        state.mockRestore()
      }
    })
  })
})

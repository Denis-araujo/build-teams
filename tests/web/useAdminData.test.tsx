// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { useAdminData } from '../../src/web/hooks/useAdminData'
import type { Game } from '../../src/shared/types'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const res = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as Response
const OLD: Game = { id: 'g1', date: '2026-10-24', time: '19:00', revision: 0, paid: [], draw: null }
const FRESH: Game = { ...OLD, paid: ['p1'] }

it('um reload antigo não sobrescreve o estado definido por uma mutação mais nova', async () => {
  let release: () => void = () => {}
  let slow = false
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) => {
      if (path === '/api/admin/bootstrap') {
        if (slow) await new Promise<void>((r) => (release = r))
        return res({ game: OLD, settings: { memberSeesStars: false }, players: [] })
      }
      throw new Error(path)
    }),
  )
  const { result } = renderHook(() => useAdminData())
  await waitFor(() => expect(result.current.status).toBe('ready'))
  slow = true
  let pending: Promise<void> = Promise.resolve()
  act(() => {
    pending = result.current.reload()
  })
  act(() => result.current.setGame(FRESH))
  await act(async () => {
    release()
    await pending
  })
  expect(result.current.game).toEqual(FRESH)
})

it('mutação de jogadores durante uma recarga em voo não é perdida (a recarga é descartada)', async () => {
  let release: () => void = () => {}
  let slow = false
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) => {
      if (path === '/api/admin/bootstrap') {
        if (slow) await new Promise<void>((r) => (release = r))
        return res({ game: OLD, settings: { memberSeesStars: false }, players: [] })
      }
      throw new Error(path)
    }),
  )
  const { result } = renderHook(() => useAdminData())
  await waitFor(() => expect(result.current.status).toBe('ready'))
  slow = true
  let pending: Promise<void> = Promise.resolve()
  act(() => {
    pending = result.current.reload()
  })
  const ana = { id: 'p1', name: 'Ana', rating: 3, archived: false }
  act(() => result.current.setPlayers([ana]))
  act(() => result.current.setSettings({ memberSeesStars: true }))
  await act(async () => {
    release()
    await pending
  })
  expect(result.current.players).toEqual([ana])
  expect(result.current.settings).toEqual({ memberSeesStars: true })
})

it('playerArchived troca o jogo salvo e tira o jogador também do rascunho', async () => {
  const saved: Game = { ...OLD, paid: ['p1', 'p2'], revision: 3 }
  const draw = { teamCount: 2, teamSize: 1, teams: [['p1'], ['p2']], reserves: [], locks: { p1: 0 } }
  const puts: unknown[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      if (path === '/api/admin/bootstrap') return res({ game: saved, settings: { memberSeesStars: false }, players: [] })
      if (path === '/api/admin/game/state') {
        puts.push(JSON.parse(init!.body as string))
        return res({ ...saved, revision: 5 })
      }
      throw new Error(path)
    }),
  )
  const { result } = renderHook(() => useAdminData())
  await waitFor(() => expect(result.current.status).toBe('ready'))
  act(() => result.current.editGame({ ...saved, draw }))
  expect(result.current.dirty).toBe(true)
  act(() => result.current.playerArchived({ ...saved, paid: ['p2'], revision: 4 }, 'p1'))
  expect(result.current.game?.paid).toEqual(['p2'])
  expect(result.current.game?.draw).toEqual({ ...draw, teams: [[], ['p2']], locks: {} })
  await act(() => result.current.save())
  expect(puts).toEqual([{ gameId: 'g1', revision: 4, paid: ['p2'], draw: { ...draw, teams: [[], ['p2']], locks: {} } }])
})

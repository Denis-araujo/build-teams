// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { GameCard, heroStats, HeroStats } from '../../src/web/components/GameCard'

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-19T15:00:00Z') }))
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const game = (date: string) => ({ date, time: '19:00' })

it('o jogo é o h1 da página, com a hora logo abaixo', () => {
  render(<GameCard game={game('2026-10-24')} />)
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Sábado, 24 de outubro')
  expect(screen.getByText('19:00')).toBeTruthy()
})

it.each([
  ['2026-10-19', 'Hoje'],
  ['2026-10-20', 'Amanhã'],
  ['2026-10-24', 'Em 5 dias'],
])('chip de %s (%s) usa o tom de destaque', (date, text) => {
  render(<GameCard game={game(date)} />)
  const chip = screen.getByText(text)
  expect(chip.className).toContain('bg-acc-tint')
  expect(chip.className).toContain('text-acc-ink')
})

it('chip "Já aconteceu" usa o estilo neutro', () => {
  render(<GameCard game={game('2026-10-18')} />)
  const chip = screen.getByText('Já aconteceu')
  expect(chip.className).toContain('bg-line')
  expect(chip.className).not.toContain('bg-acc-tint')
})

it('sem jogo: "Sem data marcada" e, sem ações, o texto do Membro', () => {
  render(<GameCard game={null} />)
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Sem data marcada')
  expect(screen.getByText('O organizador ainda não definiu o dia e a hora.')).toBeTruthy()
  expect(screen.queryByRole('button')).toBeNull()
})

it('números do topo: com times, em quadra/no banco/formato; sem, convocados e formato', () => {
  const base = { playing: 12, bench: 2, convoked: 14, total: 16, teamCount: 2, teamSize: 6 }
  expect(heroStats({ ...base, hasTeams: true })).toEqual([
    { label: 'Em quadra', value: '12' },
    { label: 'No banco', value: '2' },
    { label: 'Formato', value: '2×6' },
  ])
  expect(heroStats({ ...base, hasTeams: false })).toEqual([
    { label: 'Convocados', value: '14', unit: ' /16' },
    { label: 'Formato', value: '2×6' },
  ])
  render(<HeroStats stats={heroStats({ ...base, hasTeams: false })} />)
  expect(screen.getByText('Convocados')).toBeTruthy()
  expect(screen.getByText('2×6')).toBeTruthy()
})

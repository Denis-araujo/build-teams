// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { BalanceStrip, BalanceSummary } from '../../src/web/components/BalanceCard'

afterEach(cleanup)

const R = new Map([['a', 4], ['b', 3.5], ['c', 2], ['d', 5]])

describe('BalanceSummary', () => {
  it('tamanhos iguais: diferença das somas e tag', () => {
    render(<BalanceSummary teams={[['a', 'c'], ['b', 'd']]} ratingById={R} />)
    // totais 6 e 8,5 → diferença 2,5 → Desequilibrado (tol 0,5; 3·tol = 1,5)
    expect(screen.getByText('Diferença de 2,5 ★')).toBeTruthy()
    expect(screen.getByText('Desequilibrado')).toBeTruthy()
  })

  it('tamanhos diferentes: texto "na média por jogador"', () => {
    render(<BalanceSummary teams={[['a', 'b', 'c'], ['d']]} ratingById={R} />)
    expect(screen.getByText('Diferença de 1,8 ★ na média por jogador')).toBeTruthy()
  })

  it('os 3 tons mudam o estilo da tag', () => {
    const { rerender } = render(<BalanceSummary teams={[['a'], ['b']]} ratingById={R} />)
    // 4 vs 3,5 → 0,5 → Equilibrado (verde)
    expect(screen.getByText('Equilibrado').className).toContain('bg-good-tint')
    rerender(<BalanceSummary teams={[['b'], ['c']]} ratingById={R} />)
    // 1,5 → Quase parelho (neutro)
    expect(screen.getByText('Quase parelho').className).toContain('bg-line')
    rerender(<BalanceSummary teams={[['d'], ['c', 'x']]} ratingById={R} />)
    // 5 vs 2 → Desequilibrado (dourado)
    expect(screen.getByText('Desequilibrado').className).toContain('bg-gold-tint')
  })
})

describe('BalanceStrip', () => {
  it('um rótulo por time com letra e total', () => {
    render(<BalanceStrip teams={[['a', 'c'], ['b', 'd']]} ratingById={R} />)
    const bar = screen.getByTestId('balance-bar')
    expect(Array.from(bar.children).map((c) => c.textContent)).toEqual(['A6 ★', 'B8,5 ★'])
  })

  it('tamanhos diferentes: peso pela média', () => {
    render(<BalanceStrip teams={[['a', 'b', 'c'], ['d']]} ratingById={R} />)
    const [a, b] = Array.from(screen.getByTestId('balance-bar').children) as HTMLElement[]
    expect(a.style.flexGrow).toBe(String(9.5 / 3))
    expect(b.style.flexGrow).toBe('5')
  })

  it('tamanhos iguais: o peso do segmento é o total, com mínimo de 0,1', () => {
    render(<BalanceStrip teams={[['a'], ['zzz']]} ratingById={R} />)
    const [a, b] = Array.from(screen.getByTestId('balance-bar').children) as HTMLElement[]
    expect(a.style.flexGrow).toBe('4')
    expect(a.style.flexShrink).toBe('1')
    expect(b.style.flexGrow).toBe('0.1')
  })

  it('a letra de cada time usa a cor do time', () => {
    render(<BalanceStrip teams={[['a'], ['b']]} ratingById={R} />)
    const [a] = Array.from(screen.getByTestId('balance-bar').children) as HTMLElement[]
    expect((a.firstElementChild as HTMLElement).style.color).toContain('oklch(0.42 0.13 289)')
  })
})

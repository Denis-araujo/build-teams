// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Onboarding } from '../../src/web/components/Onboarding'

afterEach(cleanup)

const base = { marked: 2, total: 5, teamCount: 2, teamSize: 6, hasGame: true, busy: false }
const handlers = () => ({ onReview: vi.fn(), onFormat: vi.fn(), onDraw: vi.fn() })
const drawBtn = () => screen.getByRole('button', { name: 'Sortear times' }) as HTMLButtonElement
const formatBtn = () => screen.getByRole('button', { name: 'Alterar formato' }) as HTMLButtonElement

describe('Onboarding', () => {
  it('mostra o título, o texto e os 3 passos do v6', () => {
    render(<Onboarding {...base} {...handlers()} />)
    expect(screen.getByRole('heading', { name: 'Monte os times' })).toBeTruthy()
    expect(
      screen.getByText('As estrelas são distribuídas para os times ficarem o mais parelhos possível. Quem passar das vagas vai para o banco.'),
    ).toBeTruthy()
    expect(screen.getByText('Convoque')).toBeTruthy()
    expect(screen.getByText('2 de 5')).toBeTruthy()
    expect(screen.getByText('Escolha o formato')).toBeTruthy()
    expect(screen.getByText('2 times × 6')).toBeTruthy()
    expect(screen.getByText('Sorteie')).toBeTruthy()
    expect(screen.getByText('Depois ajuste arrastando e trave quem não pode mudar.')).toBeTruthy()
  })

  it('os 3 passos são itens de uma lista ordenada', () => {
    render(<Onboarding {...base} {...handlers()} />)
    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(3)
    expect(items.every((li) => li.parentElement?.tagName === 'OL')).toBe(true)
    expect(items[0].textContent).toContain('Convoque')
    expect(items[2].textContent).toContain('Sorteie')
  })

  it('passo 1 concluído com 2 convocados (bolinha cheia); com 1 não', () => {
    const { rerender } = render(<Onboarding {...base} {...handlers()} />)
    expect(screen.getByTestId('step-dot-1').className).toContain('bg-accent')
    rerender(<Onboarding {...base} marked={1} {...handlers()} />)
    expect(screen.getByTestId('step-dot-1').className).not.toContain('bg-accent')
  })

  it('cada passo chama a sua ação', () => {
    const h = handlers()
    render(<Onboarding {...base} {...h} />)
    fireEvent.click(screen.getByRole('button', { name: 'Revisar elenco' }))
    fireEvent.click(formatBtn())
    fireEvent.click(drawBtn())
    expect(h.onReview).toHaveBeenCalledTimes(1)
    expect(h.onFormat).toHaveBeenCalledTimes(1)
    expect(h.onDraw).toHaveBeenCalledTimes(1)
  })

  it('sortear fica desabilitado com menos convocados que times, sem jogo ou ocupado', () => {
    const { rerender } = render(<Onboarding {...base} marked={1} {...handlers()} />)
    expect(drawBtn().disabled).toBe(true)
    rerender(<Onboarding {...base} marked={2} teamCount={3} {...handlers()} />)
    expect(drawBtn().disabled).toBe(true)
    rerender(<Onboarding {...base} hasGame={false} {...handlers()} />)
    expect(drawBtn().disabled).toBe(true)
    expect(formatBtn().disabled).toBe(true)
    rerender(<Onboarding {...base} busy {...handlers()} />)
    expect(drawBtn().disabled).toBe(true)
  })

  it('sem jogo: dica acessível ligada aos botões; com jogo: sem dica', () => {
    const { rerender } = render(<Onboarding {...base} hasGame={false} {...handlers()} />)
    const hint = screen.getByText('Cadastre a data do jogo primeiro')
    expect(drawBtn().getAttribute('aria-describedby')).toBe(hint.id)
    expect(formatBtn().getAttribute('aria-describedby')).toBe(hint.id)
    rerender(<Onboarding {...base} {...handlers()} />)
    expect(screen.queryByText('Cadastre a data do jogo primeiro')).toBeNull()
    expect(drawBtn().getAttribute('aria-describedby')).toBeNull()
  })
})

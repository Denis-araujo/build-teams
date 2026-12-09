// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { SiteHeader } from '../../src/web/components/SiteHeader'

afterEach(cleanup)

it('mostra a marca e o rótulo do papel, sem abas nem botão Sair por padrão', () => {
  render(<SiteHeader roleLabel="Membro" />)
  expect(screen.getByText('Escalação')).toBeTruthy()
  expect(screen.getByText('Membro')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Sair' })).toBeNull()
  expect(screen.queryByRole('navigation')).toBeNull()
  expect(screen.queryByRole('heading')).toBeNull()
})

it('com onLogout o botão Sair chama o callback', () => {
  const onLogout = vi.fn()
  render(<SiteHeader roleLabel="Acesso restrito" onLogout={onLogout} />)
  expect(screen.getByText('Acesso restrito')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Sair' }))
  expect(onLogout).toHaveBeenCalledTimes(1)
})

it('abas Escalação e Elenco: a atual tem aria-current e o clique troca de aba', () => {
  const onChange = vi.fn()
  render(<SiteHeader roleLabel="Organizador" tabs={{ current: 'jogo', onChange, rosterCount: '3/5' }} />)
  const nav = screen.getByRole('navigation', { name: 'Seções' })
  const [jogo, elenco] = Array.from(nav.querySelectorAll('button'))
  expect(jogo.textContent).toBe('Escalação')
  expect(jogo.getAttribute('aria-current')).toBe('page')
  expect(elenco.textContent).toBe('Elenco3/5')
  expect(elenco.getAttribute('aria-current')).toBeNull()
  fireEvent.click(elenco)
  expect(onChange).toHaveBeenCalledWith('elenco')
})

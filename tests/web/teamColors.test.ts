import { describe, expect, it } from 'vitest'
import { teamLetter, teamPalette } from '../../src/web/lib/teamColors'

describe('teamColors', () => {
  it('cicla a paleta de 8 cores', () => {
    expect(teamPalette(0)).toEqual(teamPalette(8))
    expect(teamPalette(3)).toEqual(teamPalette(11))
  })

  it('as 8 cores de 0..7 são distintas', () => {
    const marks = Array.from({ length: 8 }, (_, i) => teamPalette(i).mark)
    expect(new Set(marks).size).toBe(8)
  })

  it('usa os valores exatos do protótipo v6', () => {
    expect(teamPalette(0)).toEqual({
      mark: 'oklch(0.62 0.13 289)',
      ink: 'oklch(0.42 0.13 289)',
      tint: 'oklch(0.95 0.039 289)',
      ring: 'oklch(0.88 0.065 289)',
      drop: 'oklch(0.97 0.026 289)',
    })
    expect(teamPalette(1).mark).toBe('oklch(0.62 0.1 195)')
  })

  it('letras A..H', () => {
    expect(teamLetter(0)).toBe('A')
    expect(teamLetter(7)).toBe('H')
  })
})

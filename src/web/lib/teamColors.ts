// Cores dos times do Montar Times v6 (HUES do protótipo): matiz e croma em OKLCH; o índice cicla de 8 em 8.
const HUES = [
  [289, 0.13],
  [195, 0.1],
  [30, 0.13],
  [150, 0.1],
  [250, 0.12],
  [340, 0.12],
  [110, 0.1],
  [270, 0.03],
] as const

export { teamLetter } from './drawEdit'

export type TeamPalette = {
  /** Barra de equilíbrio. */
  mark: string
  /** Letra do time e texto colorido. */
  ink: string
  /** Fundo do selo. */
  tint: string
  /** Contorno do selo. */
  ring: string
  /** Fundo da coluna enquanto alguém arrasta por cima. */
  drop: string
}

const round = (n: number) => Number(n.toFixed(3))

export function teamPalette(index: number): TeamPalette {
  const [h, c] = HUES[((index % 8) + 8) % 8]
  return {
    mark: `oklch(0.62 ${c} ${h})`,
    ink: `oklch(0.42 ${c} ${h})`,
    tint: `oklch(0.95 ${round(c * 0.3)} ${h})`,
    ring: `oklch(0.88 ${round(c * 0.5)} ${h})`,
    drop: `oklch(0.97 ${round(c * 0.2)} ${h})`,
  }
}

import type { CSSProperties, HTMLAttributes, ReactNode } from 'react'
import type { Player } from '../../shared/types'
import { fmt, teamAverage, teamTotals } from '../lib/drawStats'
import { teamLetter, teamPalette } from '../lib/teamColors'
import { BalanceStrip } from './BalanceCard'
import { Icon } from './icons'

export type RowContext = { player: Player; teamIndex: number }

type Props = {
  teams: string[][]
  playersById: Map<string, Player>
  /** Soma e média no cabeçalho de cada time (admin sempre; Membro só com estrelas). */
  showTotals?: boolean
  /** Controles por jogador, arrastar e soltar, sem mexer na estrutura. */
  renderRowExtras?: (ctx: RowContext) => ReactNode
  rowProps?: (ctx: RowContext) => HTMLAttributes<HTMLLIElement>
  cardProps?: (teamIndex: number) => HTMLAttributes<HTMLElement>
  /** Time que está recebendo um arrasto: a coluna ganha o fundo da cor do time. */
  dropIndex?: number | null
  /** Mostra "Arraste jogadores para cá" nos times vazios (só o admin arrasta). */
  emptyHint?: boolean
}

/** Nota da linha do jogador: estrela pequena e número em dourado. */
export function RatingPill({ rating }: { rating: number }) {
  return (
    <span
      role="img"
      aria-label={`${fmt(rating)} estrelas`}
      className="order-2 flex min-w-[40px] flex-none items-center justify-end gap-1 text-[13px] font-semibold text-gold-ink tabular-nums"
    >
      <Icon name="star" size={11} className="text-gold" />
      {fmt(rating)}
    </span>
  )
}

/** Total de estrelas e média do time (cabeçalho da coluna). */
export function TeamTotal({ total, average }: { total: number; average: number }) {
  return (
    <div className="flex flex-col items-end leading-[1.15]">
      <div className="flex items-center gap-[5px] text-[24px] font-semibold tracking-[-0.03em] tabular-nums">
        <Icon name="star" size={14} className="text-gold" />
        <span>{fmt(total)}</span>
      </div>
      <span className="text-[11px] text-faint tabular-nums">média {fmt(average)}</span>
    </div>
  )
}

/** Colunas dos times, lado a lado dentro do painel da quadra (v6). */
export function TeamCards({
  teams,
  playersById,
  showTotals = true,
  renderRowExtras,
  rowProps,
  cardProps,
  dropIndex = null,
  emptyHint = false,
}: Props) {
  const ratings = new Map([...playersById].flatMap(([id, p]) => (typeof p.rating === 'number' ? [[id, p.rating] as const] : [])))
  const totals = teamTotals(teams, ratings)
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(240px,100%),1fr))]">
      {teams.map((team, i) => {
        const members = team.flatMap((id) => {
          const p = playersById.get(id)
          return p ? [p] : []
        })
        const c = teamPalette(i)
        const { style: cardStyle, ...card } = cardProps?.(i) ?? {}
        const style: CSSProperties = { ...cardStyle, background: dropIndex === i ? c.drop : undefined }
        return (
          <section
            key={i}
            {...card}
            style={style}
            data-over={dropIndex === i || undefined}
            className="flex min-w-0 flex-col px-[14px] pt-[18px] pb-[14px] shadow-[-1px_0_0_var(--line),0_-1px_0_var(--line)] transition-[background] duration-150"
          >
            <div className="flex items-center justify-between gap-[10px] px-2 pb-[14px]">
              <div className="flex min-w-0 items-center gap-3">
                <span
                  aria-hidden="true"
                  className="flex size-10 flex-none items-center justify-center rounded-lg text-[17px] font-semibold"
                  style={{ background: c.tint, color: c.ink, boxShadow: `inset 0 0 0 1px ${c.ring}` }}
                >
                  {teamLetter(i)}
                </span>
                <div className="flex min-w-0 flex-col leading-[1.25]">
                  <h2 className="m-0 text-[16px] leading-[1.25] font-semibold tracking-[-0.015em]">Time {teamLetter(i)}</h2>
                  <span className="text-[12px] text-faint">
                    {members.length} {members.length === 1 ? 'jogador' : 'jogadores'}
                  </span>
                </div>
              </div>
              {showTotals && <TeamTotal total={totals[i]} average={teamAverage(team, ratings)} />}
            </div>
            {members.length ? (
              <ul className="m-0 flex list-none flex-col gap-px p-0">
                {members.map((p, n) => {
                  const ctx = { player: p, teamIndex: i }
                  const rp = rowProps?.(ctx)
                  return (
                    <li
                      key={p.id}
                      {...rp}
                      className="flex min-h-[38px] items-center gap-[10px] rounded-[10px] px-2 text-[14px] transition-[background] duration-[120ms] hover:bg-bg [&[draggable=true]]:cursor-grab"
                    >
                      <span className="w-[14px] flex-none text-right text-[11px] text-faint tabular-nums">{n + 1}</span>
                      <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
                      {typeof p.rating === 'number' && <RatingPill rating={p.rating} />}
                      {renderRowExtras?.(ctx)}
                    </li>
                  )
                })}
              </ul>
            ) : (
              emptyHint && (
                <div className="mx-2 my-1 rounded-[10px] border border-dashed border-line-2 px-2 py-5 text-center text-[13px] text-faint">
                  Arraste jogadores para cá
                </div>
              )
            )}
          </section>
        )
      })}
    </div>
  )
}

type BenchProps = {
  reserves: Player[]
  /** Soltar no banco e controles por reserva (admin). */
  barProps?: HTMLAttributes<HTMLElement>
  renderChipExtras?: (player: Player) => ReactNode
  chipProps?: (player: Player) => HTMLAttributes<HTMLLIElement>
  /** Mostra o banco como alvo de soltar mesmo vazio (durante um arrasto). */
  showEmpty?: boolean
  /** Alguém está sendo arrastado por cima do banco. */
  highlighted?: boolean
}

/** Banco (reservas) no rodapé do painel da quadra. */
export function Bench({ reserves, barProps, renderChipExtras, chipProps, showEmpty, highlighted }: BenchProps) {
  if (!reserves.length && !showEmpty) return null
  return (
    <section
      aria-label="Banco"
      {...barProps}
      className={`flex flex-wrap items-center gap-x-4 gap-y-[10px] px-[22px] py-[14px] shadow-[0_-1px_0_var(--line)] transition-[background] duration-150 ${
        highlighted ? 'bg-acc-tint' : 'bg-surface'
      }`}
    >
      <h2 className="m-0 flex items-center gap-2 text-[12px] leading-[1.5] font-medium tracking-[0.08em] text-faint uppercase">
        <Icon name="bench" size={14} />
        Banco · {reserves.length}
      </h2>
      {!reserves.length && <span className="text-[13px] text-muted">Solte aqui para mandar ao banco</span>}
      <ul className="m-0 flex list-none flex-wrap gap-[6px] p-0">
        {reserves.map((p) => (
          <li
            key={p.id}
            {...chipProps?.(p)}
            className="flex min-h-[30px] items-center gap-2 rounded-full bg-bg px-3 text-[13px] font-medium shadow-[inset_0_0_0_1px_var(--line-2)] [&[draggable=true]]:cursor-grab"
          >
            <span>{p.name}</span>
            {typeof p.rating === 'number' && (
              <span className="text-[12px] font-semibold text-gold-ink tabular-nums">★ {fmt(p.rating)}</span>
            )}
            {renderChipExtras?.(p)}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Painel da quadra (v6): barra de equilíbrio no topo, times lado a lado e o banco embaixo. */
export function Court({
  teams,
  ratingById,
  showBalance,
  children,
}: {
  teams: string[][]
  ratingById: ReadonlyMap<string, number>
  showBalance: boolean
  children: ReactNode
}) {
  return (
    <div className="overflow-hidden rounded-2xl bg-surface shadow-md">
      {showBalance && <BalanceStrip teams={teams} ratingById={ratingById} />}
      {children}
    </div>
  )
}

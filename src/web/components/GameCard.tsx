import type { ReactNode, Ref } from 'react'
import { formatGameWeekday, relativeDay } from '../format'
import { Icon } from './icons'

type Props = {
  /** Jogo ativo; null = estado vazio. */
  game: { date: string; time: string } | null
  /** Ações do administrador; o Membro não passa nada (somente leitura). */
  actions?: { onEdit: () => void; onDelete: () => void }
  /** Substitui o título (confirmação de exclusão ou formulário de edição). */
  children?: ReactNode
  /** Raiz do bloco, usada pelo GameBar para devolver o foco. */
  rootRef?: Ref<HTMLDivElement>
}

const EYEBROW = 'text-[12px] font-medium tracking-[0.08em] text-faint uppercase'
export const HERO_TITLE = 'm-0 text-[clamp(32px,5vw,50px)] leading-[1.04] font-semibold tracking-[-0.035em] text-balance'

/** Título da página no v6: o próximo jogo em letra grande, com a hora e as ações logo abaixo. */
export function GameCard({ game, actions, children, rootRef }: Props) {
  const rel = game ? relativeDay(game.date, new Date()) : null
  return (
    <div ref={rootRef} className="flex min-w-0 flex-col gap-3">
      {children ??
        (game && rel ? (
          <>
            <div className="flex items-center gap-[10px]">
              <span className={EYEBROW}>Próximo jogo</span>
              <span
                className={`inline-flex h-[22px] items-center rounded-full px-[10px] text-[12px] font-medium ${
                  rel === 'Já aconteceu'
                    ? 'bg-line text-muted'
                    : 'bg-acc-tint text-acc-ink shadow-[inset_0_0_0_1px_var(--acc-line)]'
                }`}
              >
                {rel}
              </span>
            </div>
            <h1 className={HERO_TITLE}>{formatGameWeekday(game.date)}</h1>
            <div className="flex flex-wrap items-center gap-x-[18px] gap-y-2 text-[15px] text-muted">
              <span className="flex items-center gap-[7px]">
                <Icon name="clock" size={16} />
                <span className="sr-only">às</span>
                <span className="font-medium text-text tabular-nums">{game.time}</span>
              </span>
              {actions && (
                <span className="flex gap-0.5">
                  <button className="btn btn-ghost px-2 py-1 text-[13px] text-acc-ink" type="button" data-focus="edit" onClick={actions.onEdit}>
                    Alterar data
                  </button>
                  <button className="btn btn-ghost px-2 py-1 text-[13px] text-muted" type="button" data-focus="delete" onClick={actions.onDelete}>
                    Excluir
                  </button>
                </span>
              )}
            </div>
          </>
        ) : (
          <>
            <span className={EYEBROW}>Próximo jogo</span>
            <h1 className={`${HERO_TITLE} text-faint`}>Sem data marcada</h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-[10px]">
              <span className="text-[15px] text-muted">
                {actions ? 'Defina o dia e a hora para avisar o grupo.' : 'O organizador ainda não definiu o dia e a hora.'}
              </span>
              {actions && (
                <button className="btn btn-primary h-[34px] px-[14px]" type="button" data-focus="mark" onClick={actions.onEdit}>
                  <Icon name="plus" size={13} />
                  Marcar jogo
                </button>
              )}
            </div>
          </>
        ))}
    </div>
  )
}

export type HeroStat = { label: string; value: string; unit?: string }

/** Quadro de números à direita do título (v6): em quadra, no banco e formato. */
export function HeroStats({ stats }: { stats: HeroStat[] }) {
  return (
    <dl className="m-0 flex max-w-full flex-none overflow-hidden rounded-xl bg-surface shadow-sm">
      {stats.map((s) => (
        <div key={s.label} className="flex min-w-[96px] flex-col-reverse gap-0.5 px-[22px] py-4 shadow-[-1px_0_0_var(--line)]">
          <dd className="m-0 text-[26px] leading-[1.15] font-semibold tracking-[-0.03em] whitespace-nowrap tabular-nums">
            {s.value}
            {s.unit && <span className="text-[14px] font-medium tracking-normal text-faint">{s.unit}</span>}
          </dd>
          <dt className="text-[12px] whitespace-nowrap text-faint">{s.label}</dt>
        </div>
      ))}
    </dl>
  )
}

/** Faixa de topo: título do jogo à esquerda, números à direita. */
export function GameHero({ children, stats }: { children: ReactNode; stats: HeroStat[] }) {
  return (
    <section aria-label="Jogo" className="flex flex-wrap items-end justify-between gap-x-12 gap-y-[28px]">
      <div className="flex min-w-0 flex-[1_1_440px] flex-col gap-3">{children}</div>
      <HeroStats stats={stats} />
    </section>
  )
}

/** Números do topo: com times, quem está em quadra e no banco; sem, quantos foram convocados. */
export function heroStats(opts: {
  hasTeams: boolean
  playing: number
  bench: number
  convoked: number
  total: number
  /** Sem formato conhecido (o Membro pode não recebê-lo), o número "Formato" sai. */
  teamCount?: number
  teamSize?: number
}): HeroStat[] {
  const format =
    opts.teamCount !== undefined && opts.teamSize !== undefined
      ? [{ label: 'Formato', value: `${opts.teamCount}×${opts.teamSize}` }]
      : []
  return opts.hasTeams
    ? [{ label: 'Em quadra', value: String(opts.playing) }, { label: 'No banco', value: String(opts.bench) }, ...format]
    : [{ label: 'Convocados', value: String(opts.convoked), unit: ` /${opts.total}` }, ...format]
}

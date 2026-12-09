import { Icon } from './icons'

type Props = {
  /** Jogadores convocados (marcados) no elenco. */
  marked: number
  /** Jogadores no elenco. */
  total: number
  teamCount: number
  teamSize: number
  hasGame: boolean
  busy: boolean
  /** Vai para a aba Elenco. */
  onReview(): void
  /** Abre o painel de formato. */
  onFormat(): void
  /** Sorteia com o formato atual. */
  onDraw(): void
}

const HINT_ID = 'onboarding-hint'
const STEP = 'flex flex-col gap-[14px] p-[22px] shadow-[-1px_0_0_var(--line),0_-1px_0_var(--line)]'
const DOT = 'flex size-7 items-center justify-center rounded-full text-[13px] font-semibold'
const TITLE = 'text-[16px] font-semibold tracking-[-0.015em]'

/** Antes do sorteio (v6): três passos lado a lado, cada um com a sua ação. */
export function Onboarding({ marked, total, teamCount, teamSize, hasGame, busy, onReview, onFormat, onDraw }: Props) {
  const ready = marked >= 2
  const blocked = !hasGame || busy
  const describedBy = hasGame ? undefined : HINT_ID
  return (
    <section aria-labelledby="onboarding-title" className="flex flex-col gap-[18px]">
      <div className="flex flex-col gap-1">
        <h2 id="onboarding-title" className="m-0 text-[22px] font-semibold tracking-[-0.025em]">
          Monte os times
        </h2>
        <span className="max-w-[560px] text-[14px] text-muted text-pretty">
          As estrelas são distribuídas para os times ficarem o mais parelhos possível. Quem passar das vagas vai para o banco.
        </span>
      </div>
      <ol className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(240px,1fr))] overflow-hidden rounded-2xl bg-surface p-0 shadow-md">
        <li className={STEP}>
          <span
            data-testid="step-dot-1"
            className={`${DOT} ${ready ? 'bg-accent text-surface' : 'text-muted shadow-[inset_0_0_0_1px_var(--line-2)]'}`}
          >
            1
          </span>
          <div className="flex flex-1 flex-col gap-1">
            <span className={TITLE}>Convoque</span>
            <span className="text-[14px] text-muted">
              <span className="font-medium text-text tabular-nums">
                {marked} de {total}
              </span>{' '}
              jogadores convocados
            </span>
          </div>
          <div>
            <button type="button" className="btn btn-secondary h-[34px] px-3" onClick={onReview}>
              Revisar elenco
              <Icon name="arrowRight" size={13} />
            </button>
          </div>
        </li>
        <li className={STEP}>
          <span className={`${DOT} text-muted shadow-[inset_0_0_0_1px_var(--line-2)]`}>2</span>
          <div className="flex flex-1 flex-col gap-1">
            <span className={TITLE}>Escolha o formato</span>
            <span className="text-[14px] text-muted">
              <span className="font-medium text-text tabular-nums">
                {teamCount} times × {teamSize}
              </span>{' '}
              jogadores por time
            </span>
          </div>
          <div>
            <button
              type="button"
              className="btn btn-secondary h-[34px] px-3"
              disabled={blocked}
              aria-describedby={describedBy}
              onClick={onFormat}
            >
              Alterar formato
            </button>
          </div>
        </li>
        <li className={`${STEP} bg-[linear-gradient(160deg,var(--acc-tint),transparent_70%)]`}>
          <span className={`${DOT} bg-surface text-acc-ink shadow-[inset_0_0_0_1px_var(--acc-line)]`}>3</span>
          <div className="flex flex-1 flex-col gap-1">
            <span className={TITLE}>Sorteie</span>
            <span className="text-[14px] text-muted">Depois ajuste arrastando e trave quem não pode mudar.</span>
          </div>
          <div className="flex flex-col items-start gap-2">
            <button
              type="button"
              className="btn btn-primary h-[34px] bg-surface px-[14px]"
              disabled={blocked || marked < teamCount}
              aria-busy={busy}
              aria-describedby={describedBy}
              onClick={onDraw}
            >
              <Icon name="shuffle" size={14} />
              Sortear times
            </button>
          </div>
        </li>
      </ol>
      {!hasGame && (
        <span id={HINT_ID} className="text-[13px] text-gold-ink">
          Cadastre a data do jogo primeiro
        </span>
      )}
    </section>
  )
}

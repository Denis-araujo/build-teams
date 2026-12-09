import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { Icon } from './icons'

type Cfg = { teamCount: number; teamSize: number }

type Props = {
  open: boolean
  paidCount: number
  /** Total de jogadores do elenco (subtítulo "N de M jogadores"). */
  total: number
  initial: Cfg
  lockedCount: number
  hasTeams: boolean
  onConfirm(cfg: Cfg): void
  onClose(): void
}

const PRESETS: [number, number][] = [[2, 6], [2, 4], [3, 4]]
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

export function summaryText(n: number, teams: number, size: number, locked: number, hasTeams: boolean): string {
  const slots = teams * size
  const lk =
    hasTeams && locked
      ? ` ${locked} ${locked === 1 ? 'jogador travado será mantido.' : 'jogadores travados serão mantidos.'}`
      : ''
  if (n < teams) return `Convoque pelo menos ${teams} jogadores (um por time).`
  if (n > slots) {
    const extra = n - slots
    return `${slots} vagas · ${extra} ${extra === 1 ? 'jogador vai' : 'jogadores vão'} para o banco.${lk}`
  }
  if (n === slots) return `${slots} vagas · todos os ${n} jogadores jogam.${lk}`
  return `${n} jogadores para ${slots} vagas · alguns times ficam com menos jogadores.${lk}`
}

const EYEBROW = 'text-[12px] font-medium tracking-[0.08em] text-faint uppercase'
const STEP_BTN =
  'btn btn-icon size-8 rounded-md text-text hover:bg-surface hover:shadow-sm disabled:opacity-45'

function Stepper(props: {
  title: string
  hint: string
  value: number
  testId: string
  minusLabel: string
  plusLabel: string
  onChange(v: number): void
  min: number
  max: number
}) {
  const { title, hint, value, testId, minusLabel, plusLabel, onChange, min, max } = props
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-[14px]">
      <div className="flex flex-col">
        <span className="text-[15px] font-medium">{title}</span>
        <span className="text-[12px] text-faint">{hint}</span>
      </div>
      <div className="flex items-center gap-1 rounded-[10px] bg-bg p-[3px]">
        <button type="button" className={STEP_BTN} aria-label={minusLabel} onClick={() => onChange(clamp(value - 1, min, max))}>
          <Icon name="minus" size={13} />
        </button>
        <span data-testid={testId} className="min-w-[34px] text-center text-[18px] font-semibold tabular-nums">
          {value}
        </span>
        <button type="button" className={STEP_BTN} aria-label={plusLabel} onClick={() => onChange(clamp(value + 1, min, max))}>
          <Icon name="plus" size={13} />
        </button>
      </div>
    </div>
  )
}

function Dialog({ paidCount, total, initial, lockedCount, hasTeams, onConfirm, onClose }: Omit<Props, 'open'>) {
  const [teams, setTeams] = useState(initial.teamCount)
  const [size, setSize] = useState(initial.teamSize)
  const titleId = useId()
  const ref = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  // Foco entra no diálogo ao abrir e volta ao abridor ao fechar; Esc fecha.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    ref.current?.focus()
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      if (opener && opener.isConnected) opener.focus()
    }
  }, [])

  function trapTab(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== 'Tab' || !ref.current) return
    const items = Array.from(ref.current.querySelectorAll<HTMLElement>('button:not(:disabled)'))
    if (!items.length) return
    const first = items[0]
    const last = items[items.length - 1]
    const active = document.activeElement
    if (e.shiftKey && (active === first || active === ref.current)) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && active === last) {
      e.preventDefault()
      first.focus()
    }
  }

  const disabled = paidCount < teams
  const slots = teams * size
  const fillPct = (Math.min(paidCount, slots) / Math.max(paidCount, slots, 1)) * 100
  const overPct = (paidCount > slots ? (paidCount - slots) / paidCount : 0) * 100
  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[rgba(36,38,44,0.28)] backdrop-blur-[3px]"
      data-testid="modal-backdrop"
      onClick={onClose}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="box-border flex h-full w-[min(440px,100%)] flex-col bg-surface text-text shadow-lg"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={trapTab}
      >
        <div className="flex items-start justify-between gap-3 px-6 pt-6 pb-5 shadow-[inset_0_-1px_0_var(--line)]">
          <div className="flex flex-col gap-0.5">
            <h2 id={titleId} className="m-0 text-[22px] font-semibold tracking-[-0.025em]">
              Formato do jogo
            </h2>
            <span className="text-[14px] text-muted">
              {paidCount} de {total} convocados
            </span>
          </div>
          <button type="button" className="btn btn-icon size-8 rounded-md text-muted hover:bg-line hover:text-text" aria-label="Fechar" onClick={onClose}>
            <Icon name="close" size={14} />
          </button>
        </div>
        <div className="flex flex-1 flex-col gap-[28px] overflow-auto p-6">
          <div className="flex flex-col gap-[10px]">
            <span className={EYEBROW}>Formatos comuns</span>
            <div className="grid grid-cols-3 gap-2">
              {PRESETS.map(([t, z]) => {
                const on = teams === t && size === z
                return (
                  <button
                    key={`${t}x${z}`}
                    type="button"
                    aria-pressed={on}
                    className={`flex cursor-pointer flex-col items-start gap-0.5 rounded-lg border-0 px-[14px] py-3 text-left font-[inherit] text-text transition-[background,box-shadow] duration-[120ms] ${
                      on
                        ? 'bg-acc-tint shadow-[inset_0_0_0_1.5px_var(--color-accent)]'
                        : 'bg-surface shadow-[inset_0_0_0_1px_var(--line-2)] hover:bg-bg'
                    }`}
                    onClick={() => {
                      setTeams(t)
                      setSize(z)
                    }}
                  >
                    <span aria-hidden="true" className="text-[20px] font-semibold tracking-[-0.02em] tabular-nums">{`${t} × ${z}`}</span>
                    <span className="text-[12px] text-muted">{`${t} times de ${z}`}</span>
                  </button>
                )
              })}
            </div>
          </div>
          <div className="flex flex-col gap-[10px]">
            <span className={EYEBROW}>Personalizado</span>
            <div className="flex flex-col rounded-[14px] shadow-[inset_0_0_0_1px_var(--line-2)]">
              <Stepper title="Times" hint="de 2 a 8" value={teams} testId="teams-value" minusLabel="Menos times" plusLabel="Mais times" onChange={setTeams} min={2} max={8} />
              <div className="mx-4 h-px bg-line" />
              <Stepper title="Jogadores por time" hint="de 1 a 12" value={size} testId="size-value" minusLabel="Menos jogadores por time" plusLabel="Mais jogadores por time" onChange={setSize} min={1} max={12} />
            </div>
          </div>
          <div className="flex flex-col gap-[10px]">
            <span className={EYEBROW}>Vagas</span>
            <div className="flex h-2 gap-[3px] overflow-hidden rounded-full bg-line">
              <div className="rounded-full bg-accent transition-[width] duration-200" style={{ width: `${fillPct}%` }} />
              <div className="rounded-full bg-gold transition-[width] duration-200" style={{ width: `${overPct}%` }} />
            </div>
            <span className="text-[14px] text-muted text-pretty">{summaryText(paidCount, teams, size, lockedCount, hasTeams)}</span>
          </div>
        </div>
        <div className="flex justify-end gap-2 px-6 py-4 shadow-[inset_0_1px_0_var(--line)]">
          <button type="button" className="btn btn-secondary h-[40px] px-4" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn btn-primary h-[40px] px-[18px]" disabled={disabled} onClick={() => onConfirm({ teamCount: teams, teamSize: size })}>
            {hasTeams ? 'Sortear de novo' : 'Sortear'}
          </button>
        </div>
      </div>
    </div>
  )
}

export function DrawModal({ open, ...rest }: Props) {
  // O estado interno nasce a cada abertura, então sempre parte de `initial`.
  return open ? <Dialog {...rest} /> : null
}

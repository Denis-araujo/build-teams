import { useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { api, HttpError, UnauthorizedError } from '../api'
import { isGameMomentAllowed, todayInBrasilia } from '../../shared/dates'
import type { Game } from '../../shared/types'
import { formatGameShort, formatGameWeekday } from '../format'
import { Alert } from './Alert'
import { GameCard } from './GameCard'

type Props = {
  game: Game | null
  setGame: (game: Game | null) => void
  onUnauthorized: () => void
}

type Mode = 'view' | 'confirm' | 'edit'

const DEFAULT_TIME = '19:00'
const PAST_MESSAGE = 'Escolha um dia e uma hora que ainda não passaram.'
const FIELD_LABEL = 'flex flex-col gap-[6px] text-[13px] font-medium text-text'
// O preflight zera o padding interno do campo de data/hora do Chrome: devolve 1px em cima e embaixo.
const FIELD_INPUT = 'input h-[40px] border-line-2 bg-bg [&::-webkit-datetime-edit-fields-wrapper]:py-px'
const PANEL = 'flex flex-col gap-[14px] rounded-xl bg-surface p-5 shadow-md'

// Validação local: texto simples. Erro do servidor: alerta dourado.
function FormError({ error }: { error: { text: string; server: boolean } }) {
  return error.server ? (
    <Alert>{error.text}</Alert>
  ) : (
    <span className="text-[13px] text-gold-ink" role="alert">
      {error.text}
    </span>
  )
}

/** Fora da visualização, o título grande sai de cena: o h1 da tela continua para leitores de tela. */
const hiddenTitle = (game: Game | null) => (
  <h1 className="sr-only">{game ? formatGameWeekday(game.date) : 'Sem data marcada'}</h1>
)

export function GameBar({ game, setGame, onUnauthorized }: Props) {
  const [mode, setMode] = useState<Mode>('view')
  const [date, setDate] = useState('')
  const [time, setTime] = useState(DEFAULT_TIME)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ text: string; server: boolean } | null>(null)

  const root = useRef<HTMLDivElement>(null)
  const busyRef = useRef(false)
  // Sem window.confirm, o botão que abriu o formulário/confirmação some: devolvemos o foco ao que existir no novo estado.
  const [pendingFocus, setPendingFocus] = useState<{ target: 'edit' | 'delete' | 'mark' } | null>(null)
  useLayoutEffect(() => {
    if (!pendingFocus) return
    root.current?.querySelector<HTMLElement>(`[data-focus="${pendingFocus.target}"]`)?.focus()
    setPendingFocus(null)
  }, [pendingFocus])

  function close(target: 'edit' | 'delete' | 'mark') {
    setMode('view')
    setError(null)
    setPendingFocus({ target })
  }
  const onEsc = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !busyRef.current) close(mode === 'confirm' ? 'delete' : game ? 'edit' : 'mark')
  }

  async function run(action: () => Promise<void>) {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (e) {
      if (e instanceof UnauthorizedError) onUnauthorized()
      else setError({ text: e instanceof HttpError && e.serverMessage ? e.serverMessage : 'Não foi possível salvar. Tente de novo.', server: true })
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  function startEdit() {
    setDate(game?.date ?? '')
    setTime(game?.time ?? DEFAULT_TIME)
    setError(null)
    setMode('edit')
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!date || !time) return setError({ text: 'Preencha o dia e a hora.', server: false })
    if (!isGameMomentAllowed(date, time, new Date())) return setError({ text: PAST_MESSAGE, server: false })
    void run(async () => {
      setGame(game ? await api.updateGameDate(date, time) : await api.createGame(date, time))
      close('edit')
    })
  }

  function remove() {
    void run(async () => {
      await api.deleteGame()
      setGame(null)
      close('mark')
    })
  }

  // Sem jogo (excluído em outra aba etc.), a confirmação perde o sentido.
  const shown: Mode = mode === 'confirm' && !game ? 'view' : mode

  if (shown === 'confirm' && game) {
    return (
      <GameCard game={game} rootRef={root}>
        {hiddenTitle(game)}
        <div className={`${PANEL} max-w-[520px]`} onKeyDown={onEsc}>
          <div className="flex flex-col gap-0.5">
            <span className="text-[17px] font-semibold tracking-[-0.015em]">
              Excluir o jogo de {formatGameShort(game.date, game.time)}?
            </span>
            <span className="text-[14px] text-muted">A lista de convocados e o sorteio serão perdidos.</span>
          </div>
          {error && <FormError error={error} />}
          <div className="flex gap-2">
            <button className="btn btn-secondary h-9 px-[14px]" type="button" disabled={busy} onClick={() => close('delete')}>
              Cancelar
            </button>
            <button className="btn btn-primary h-9 px-[14px]" type="button" disabled={busy} onClick={remove}>
              Excluir data
            </button>
          </div>
        </div>
      </GameCard>
    )
  }

  if (shown === 'edit') {
    return (
      <GameCard game={game} rootRef={root}>
        {hiddenTitle(game)}
        <form className={`${PANEL} max-w-[600px]`} onSubmit={submit} onKeyDown={onEsc}>
          <span className="text-[17px] font-semibold tracking-[-0.015em]">{game ? 'Alterar data do jogo' : 'Marcar jogo'}</span>
          <div className="flex flex-wrap items-end gap-[10px]">
            <label className={`${FIELD_LABEL} flex-[1_1_170px]`}>
              Dia
              <input
                className={FIELD_INPUT}
                type="date"
                min={todayInBrasilia(new Date())}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
            <label className={`${FIELD_LABEL} flex-[0_1_130px]`}>
              Hora
              <input className={FIELD_INPUT} type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </label>
            <div className="flex gap-2">
              <button className="btn btn-secondary h-[40px] px-[14px]" type="button" disabled={busy} onClick={() => close(game ? 'edit' : 'mark')}>
                Cancelar
              </button>
              <button className="btn btn-primary h-[40px] px-4" type="submit" disabled={busy}>
                Salvar
              </button>
            </div>
          </div>
          {error && <FormError error={error} />}
        </form>
      </GameCard>
    )
  }

  return (
    <GameCard
      game={game}
      rootRef={root}
      actions={{
        onEdit: startEdit,
        onDelete: () => {
          setError(null)
          setMode('confirm')
        },
      }}
    />
  )
}

import { useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { api, HttpError, UnauthorizedError } from '../api'
import type { Game, Player } from '../../shared/types'
import { formatDayLabel } from '../format'
import { emptiedDraw, withoutPlayer } from '../lib/drawEdit'
import { Alert } from './Alert'
import { HERO_TITLE } from './GameCard'
import { Icon } from './icons'
import { formatRating, StarRating } from './StarRating'

type Props = {
  players: Player[]
  game: Game | null
  onPlayersChange(players: Player[]): void
  /** Edição local das confirmações (e do sorteio, quando alguém sai dele): nada vai ao servidor. */
  onGameChange(game: Game): void
  /** O servidor arquivou um jogador e devolveu o jogo ativo atualizado (ou null). */
  onPlayerArchived?(game: Game | null, playerId: string): void
  onUnauthorized: () => void
  /** Rodapé da lista (ex.: a configuração "Membro vê as estrelas"). */
  footer?: ReactNode
  /** O rascunho está sendo salvo: bloqueia as edições. */
  externalBusy?: boolean
}

const DEFAULT_RATING = 3

function PlayerRow(props: {
  player: Player
  paid: boolean
  hasGame: boolean
  disabled: boolean
  onTogglePaid(paid: boolean): void
  onRename(name: string): Promise<boolean>
  onRate(rating: number): void
  onRemove(): void
}) {
  const { player, paid, hasGame, disabled, onTogglePaid, onRename, onRate, onRemove } = props
  const [draft, setDraft] = useState(player.name)
  // Acompanha o nome do servidor: se mudar (renomeado, recarregado), o campo segue.
  const [seen, setSeen] = useState(player.name)
  if (seen !== player.name) {
    setSeen(player.name)
    setDraft(player.name)
  }

  const committing = useRef(false)
  async function commit() {
    if (committing.current) return
    committing.current = true
    try {
      await doCommit()
    } finally {
      committing.current = false
    }
  }
  async function doCommit() {
    const name = draft.trim()
    if (name === player.name) {
      setDraft(player.name)
      return
    }
    if (!name || !(await onRename(name))) setDraft(player.name)
  }

  const dim = hasGame && !paid
  return (
    <div
      className="flex min-h-[54px] items-center gap-[14px] pr-4 pl-[22px] shadow-[inset_0_-1px_0_var(--line),-1px_0_0_var(--line)] transition-[background] duration-[120ms] hover:bg-bg"
      data-testid={`player-${player.id}`}
    >
      <input
        type="checkbox"
        className="m-0 size-[17px] flex-none cursor-pointer accent-accent disabled:cursor-not-allowed"
        aria-label={`Convocar ${player.name}`}
        checked={paid}
        disabled={!hasGame || disabled}
        title={hasGame ? undefined : 'Cadastre a data do jogo primeiro'}
        onChange={(e) => onTogglePaid(e.target.checked)}
      />
      <span
        aria-hidden="true"
        className={`flex size-8 flex-none items-center justify-center rounded-full text-[13px] font-semibold transition-[background] duration-150 ${
          dim ? 'bg-line text-faint' : 'bg-acc-tint text-acc-ink'
        }`}
      >
        {player.name.trim().charAt(0).toUpperCase()}
      </span>
      <input
        className={`-ml-2 min-w-0 flex-1 rounded-md border-0 bg-transparent px-2 py-[6px] font-[inherit] text-[15px] font-medium focus:bg-surface focus:shadow-[inset_0_0_0_1px_var(--acc-line)] ${
          dim ? 'text-faint' : 'text-text'
        }`}
        aria-label={`Nome de ${player.name}`}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void commit()
          else if (e.key === 'Escape') setDraft(player.name)
        }}
      />
      <span className={`flex flex-none items-center gap-[14px] ${dim ? 'opacity-45' : ''}`}>
        <StarRating value={player.rating} onChange={onRate} size={18} />
        <span className="w-6 text-right text-[13px] font-semibold text-gold-ink tabular-nums">{formatRating(player.rating)}</span>
      </span>
      <button
        type="button"
        className="btn btn-icon size-7 flex-none rounded-md text-faint hover:bg-line hover:text-text"
        aria-label={`Remover ${player.name}`}
        title="Remover do elenco"
        onClick={onRemove}
      >
        <Icon name="trash" size={13} />
      </button>
    </div>
  )
}

export function PlayersPanel({
  players,
  game,
  onPlayersChange,
  onGameChange,
  onPlayerArchived,
  onUnauthorized,
  footer,
  externalBusy = false,
}: Props) {
  const [name, setName] = useState('')
  const [rating, setRating] = useState(DEFAULT_RATING)
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Guarda o id do jogo para a confirmação sumir se o jogo mudar ou desaparecer.
  const [confirmingFor, setConfirmingFor] = useState<string | null>(null)
  const confirmingClear = confirmingFor !== null && game?.id === confirmingFor
  const clearBtn = useRef<HTMLButtonElement>(null)
  const allBtn = useRef<HTMLButtonElement>(null)
  const cancelBtn = useRef<HTMLButtonElement>(null)
  const [focusAll, setFocusAll] = useState(false)
  useLayoutEffect(() => {
    if (confirmingClear) cancelBtn.current?.focus()
  }, [confirmingClear])
  useLayoutEffect(() => {
    if (focusAll) {
      allBtn.current?.focus()
      setFocusAll(false)
    }
  }, [focusAll])
  // Sempre a lista mais recente, para que respostas tardias não apliquem sobre uma lista velha.
  const latest = useRef(players)
  latest.current = players

  function fail(e: unknown, fallback: string, opts: { who?: string; useServerMessage?: boolean } = {}) {
    if (e instanceof UnauthorizedError) {
      onUnauthorized()
      return
    }
    const msg = opts.useServerMessage !== false && e instanceof HttpError && e.serverMessage ? e.serverMessage : fallback
    setError(opts.who ? `${opts.who}: ${msg}` : msg)
  }

  function applyPlayers(list: Player[]) {
    latest.current = list
    onPlayersChange(list)
  }

  // PATCHes do mesmo jogador entram numa fila (uma por vez); jogadores diferentes não se bloqueiam.
  const queues = useRef(new Map<string, Promise<unknown>>())
  const removing = useRef(new Set<string>())

  async function add(e: FormEvent) {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed || adding) return
    setAdding(true)
    setError(null)
    try {
      const created = await api.createPlayer({ name: trimmed, rating })
      applyPlayers([...latest.current, created].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')))
      setName('')
      setRating(DEFAULT_RATING)
    } catch (err) {
      fail(err, 'Não foi possível adicionar o jogador. Tente de novo.')
    } finally {
      setAdding(false)
    }
  }

  function update(id: string, patch: { name?: string; rating?: number }): Promise<boolean> {
    const who = latest.current.find((p) => p.id === id)?.name
    setError(null) // ao enfileirar, para que o erro de um pedido anterior não seja apagado por este
    const run = async (): Promise<boolean> => {
      try {
        const saved = await api.updatePlayer(id, patch)
        // Aplica só os campos deste pedido; o resto da linha pode ter sido mudado por outro.
        const changed: Partial<Player> = {}
        if (patch.name !== undefined) changed.name = saved.name
        if (patch.rating !== undefined) changed.rating = saved.rating
        applyPlayers(latest.current.map((p) => (p.id === id ? { ...p, ...changed } : p)))
        return true
      } catch (err) {
        fail(err, 'Não foi possível salvar o jogador. Tente de novo.', { who })
        return false
      }
    }
    const next = (queues.current.get(id) ?? Promise.resolve()).then(run)
    queues.current.set(id, next)
    return next
  }

  async function remove(p: Player) {
    if (removing.current.has(p.id)) return
    if (!window.confirm(`Remover ${p.name}?`)) return
    removing.current.add(p.id)
    setError(null)
    try {
      const { game: updated } = await api.archivePlayer(p.id)
      applyPlayers(latest.current.filter((x) => x.id !== p.id))
      onPlayerArchived?.(updated, p.id)
    } catch (err) {
      fail(err, 'Não foi possível remover o jogador. Tente de novo.', { who: p.name })
    } finally {
      removing.current.delete(p.id)
    }
  }

  function setAll(paid: boolean, confirmed = false) {
    if (!game || externalBusy) return
    setConfirmingFor(null)
    setError(null)
    onGameChange({
      ...game,
      paid: paid ? players.map((p) => p.id) : [],
      draw: !paid && game.draw ? emptiedDraw(game.draw) : game.draw,
    })
    if (confirmed) setFocusAll(true)
  }

  function clearAll() {
    // Só pede confirmação quando o sorteio guardado tem alguém alocado (time ou reserva).
    const d = game?.draw
    const hasDraw = !!d && (d.teams.some((t) => t.length > 0) || d.reserves.length > 0)
    if (hasDraw && game) setConfirmingFor(game.id)
    else setAll(false)
  }

  function togglePaid(id: string, paid: boolean) {
    if (!game || externalBusy) return
    const next = new Set(game.paid)
    if (paid) next.add(id)
    else next.delete(id)
    setError(null)
    // Quem sai da lista sai também dos times, das reservas e das travas.
    onGameChange({ ...game, paid: [...next], draw: !paid && game.draw ? withoutPlayer(game.draw, id) : game.draw })
  }

  const paidSet = new Set(game?.paid ?? [])
  const paidCount = players.filter((p) => paidSet.has(p.id)).length

  const noGameTitle = game ? undefined : 'Cadastre a data do jogo primeiro'

  return (
    <section aria-label="Elenco" className="flex flex-col gap-[28px]">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="flex flex-col gap-[10px]">
          <span className="text-[12px] font-medium tracking-[0.08em] text-faint uppercase">
            {game ? formatDayLabel(game.date, game.time) : 'Sem jogo marcado'}
          </span>
          <h1 className={HERO_TITLE}>Elenco</h1>
          <span className="text-[15px] text-muted">
            <strong className="font-semibold text-text tabular-nums">{paidCount}</strong> de {players.length} convocados para o
            próximo jogo
          </span>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            className="btn btn-secondary h-9 px-[14px]"
            disabled={!game || externalBusy}
            ref={allBtn}
            aria-busy={externalBusy || undefined}
            title={noGameTitle}
            onClick={() => setAll(true)}
          >
            Convocar todos
          </button>
          <button
            ref={clearBtn}
            type="button"
            className="btn btn-secondary h-9 px-[14px]"
            disabled={!game || externalBusy}
            aria-busy={externalBusy || undefined}
            title={noGameTitle}
            onClick={clearAll}
          >
            Desmarcar todos
          </button>
        </div>
      </div>

      {confirmingClear && (
        <div
          role="group"
          aria-label="Confirmar desmarcar todos"
          className="flex max-w-[560px] flex-col gap-[14px] rounded-xl bg-surface p-5 shadow-md"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setConfirmingFor(null)
              clearBtn.current?.focus()
            }
          }}
        >
          <div className="flex flex-col gap-0.5">
            <span className="text-[17px] font-semibold tracking-[-0.015em]">Desmarcar todos?</span>
            <span className="text-[14px] text-muted">O sorteio será apagado.</span>
          </div>
          <div className="flex gap-2">
            <button
              ref={cancelBtn}
              type="button"
              className="btn btn-secondary h-9 px-[14px]"
              onClick={() => {
                setConfirmingFor(null)
                clearBtn.current?.focus()
              }}
            >
              Cancelar
            </button>
            <button type="button" className="btn btn-primary h-9 px-[14px]" disabled={externalBusy} onClick={() => setAll(false, true)}>
              Desmarcar e apagar sorteio
            </button>
          </div>
        </div>
      )}

      {error && <Alert>{error}</Alert>}

      <form
        aria-label="Novo jogador"
        onSubmit={(e) => void add(e)}
        className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl bg-surface py-[10px] pr-[10px] pl-[18px] shadow-md"
      >
        <Icon name="userPlus" size={18} className="flex-none text-faint" />
        <input
          className="h-[40px] min-w-0 flex-[1_1_200px] border-0 bg-transparent font-[inherit] text-[15px] text-text focus-visible:outline-none"
          aria-label="Nome do novo jogador"
          placeholder="Nome do novo jogador"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <div className="flex items-center gap-[10px] px-1">
          <StarRating value={rating} onChange={setRating} size={22} />
          <span className="min-w-6 text-[14px] font-semibold text-gold-ink tabular-nums">{formatRating(rating)}</span>
        </div>
        <button className="btn btn-primary h-[40px] px-[18px]" type="submit" disabled={adding || !name.trim()}>
          Adicionar
        </button>
      </form>

      <div className="overflow-hidden rounded-2xl bg-surface shadow-md">
        <div className="flex items-center gap-[14px] px-[22px] py-3 text-[11px] font-medium tracking-[0.08em] text-faint uppercase shadow-[inset_0_-1px_0_var(--line)]">
          <span className="flex-1">Jogador</span>
          <span>Nível</span>
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,520px),1fr))]">
          {players.map((p) => (
            <PlayerRow
              key={p.id}
              player={p}
              paid={paidSet.has(p.id)}
              hasGame={game !== null}
              disabled={externalBusy}
              onTogglePaid={(paid) => togglePaid(p.id, paid)}
              onRename={(n) => update(p.id, { name: n })}
              onRate={(r) => void update(p.id, { rating: r })}
              onRemove={() => void remove(p)}
            />
          ))}
        </div>
        {players.length === 0 && (
          <p className="m-0 px-[22px] py-8 text-center text-[14px] text-muted">Ninguém no elenco ainda. Adicione o primeiro jogador acima.</p>
        )}
        <div className="px-[22px] py-3 text-[12px] text-faint">
          {game ? 'Marque quem vai jogar.' : 'Cadastre a data do jogo para marcar quem vai jogar.'} Para dar meia estrela, clique na
          metade esquerda.
        </div>
        {footer}
      </div>
    </section>
  )
}

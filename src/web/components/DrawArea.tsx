import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { drawTeams } from '../../shared/draw'
import type { DrawState, Game, Player } from '../../shared/types'
import { outsideCount } from '../lib/drawStats'
import { canMoveToTeam, moveToReserves, moveToTeam, sanitizeLocks, swapPlayers, teamLetter, toggleLock } from '../lib/drawEdit'
import { Alert } from './Alert'
import { BalanceSummary } from './BalanceCard'
import { CopyBar } from './CopyBar'
import { DrawModal } from './DrawModal'
import { GameHero, heroStats } from './GameCard'
import { Icon } from './icons'
import { Onboarding } from './Onboarding'
import { Bench, Court, TeamCards } from './TeamCards'

type Props = {
  /** Título do jogo (GameBar): fica no topo da página, ao lado dos números (v6). */
  gameCard?: ReactNode
  /** Vai para a aba Elenco (passo "Convoque"). */
  onReviewRoster?(): void
  game: Game | null
  players: Player[]
  /** Edição local do sorteio: nada vai ao servidor até o Salvar da página. */
  onGameChange(game: Game): void
  /** O rascunho está sendo salvo: bloqueia as edições. */
  externalBusy?: boolean
}

// Seletor "Mover para" compacto: um botão de 26px com ícone; o <select> transparente por cima recebe clique e teclado.
const MOVE_WRAP =
  'relative order-3 flex size-[26px] flex-none items-center justify-center rounded-[7px] text-lock-off hover:text-text has-[select:focus-visible]:outline-2 has-[select:focus-visible]:outline-accent has-[select[aria-disabled=true]]:opacity-50'
const MOVE_SELECT = 'absolute inset-0 size-full cursor-pointer appearance-none opacity-0 aria-disabled:cursor-not-allowed'
const DEFAULTS = { teamCount: 2, teamSize: 6 }

export function DrawArea({ gameCard, onReviewRoster, game, players, onGameChange, externalBusy = false }: Props) {
  const [modalOpen, setModalOpen] = useState(false)
  const blocked = externalBusy
  const [error, setError] = useState<string | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const [over, setOver] = useState<number | 'reserves' | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const pendingFocus = useRef<{ id: string; control: 'lock' | 'move' } | null>(null)

  const draw = game?.draw ?? null
  const playersById = new Map(players.map((p) => [p.id, p]))
  const ratings = new Map(players.map((p) => [p.id, p.rating]))
  const paidSet = new Set(game?.paid ?? [])
  const paidPlayers = players.filter((p) => paidSet.has(p.id))
  const config = draw ? { teamCount: draw.teamCount, teamSize: draw.teamSize } : DEFAULTS
  const survivingLocks = Object.fromEntries(
    Object.entries(draw?.locks ?? {}).filter(([id, idx]) => paidSet.has(id) && playersById.has(id) && idx < config.teamCount),
  )
  const lockedCount = Object.keys(survivingLocks).length

  /** Toda mudança passa por aqui: sanear travas e atualizar o rascunho local (o servidor só vê no Salvar). */
  function persist(build: () => DrawState, focus?: { id: string; control: 'lock' | 'move' }) {
    if (!game || externalBusy) return
    setError(null)
    try {
      const next = build()
      // Transformação que não mudou nada (id que saiu do sorteio, reserva travada...): nada a fazer.
      if (draw && next === draw) return
      pendingFocus.current = focus ?? null
      onGameChange({ ...game, draw: sanitizeLocks(next) })
    } catch {
      pendingFocus.current = null
      setError('Não foi possível sortear. Tente de novo.')
    }
  }

  function runDraw(cfg: { teamCount: number; teamSize: number }) {
    return persist(() => {
      const locks = Object.fromEntries(Object.entries(survivingLocks).filter(([, idx]) => idx < cfg.teamCount))
      const { teams, reserves } = drawTeams({
        players: paidPlayers.map((p) => ({ id: p.id, rating: p.rating })),
        teamCount: cfg.teamCount,
        teamSize: cfg.teamSize,
        locks,
        previousReserves: draw?.reserves ?? [],
      })
      return { ...cfg, teams, reserves, locks }
    })
  }

  // O sorteio mudou por fora (pagamento, resposta do servidor): arrasto em andamento deixa de valer.
  useEffect(() => {
    setDragId(null)
    setOver(null)
  }, [game])

  // Depois de editar, devolve o foco ao controle que originou a edição (o nó pode ter mudado de time).
  useEffect(() => {
    const target = pendingFocus.current
    if (!target) return
    pendingFocus.current = null
    const el = Array.from(rootRef.current?.querySelectorAll<HTMLElement>('[data-control]') ?? []).find(
      (n) => n.dataset.playerId === target.id && n.dataset.control === target.control,
    )
    el?.focus()
  }, [game])

  const locationOf = (id: string) => draw?.teams.findIndex((t) => t.includes(id)) ?? -1

  function moveTo(id: string, target: number | 'reserves', focus?: { id: string; control: 'lock' | 'move' }) {
    if (!draw || blocked) return
    if (target === 'reserves') {
      if (draw.reserves.includes(id)) return
      persist(() => moveToReserves(draw, id), focus)
      return
    }
    if (locationOf(id) === target) return
    const check = canMoveToTeam(draw, id, target)
    if (!check.ok) {
      setError(check.reason)
      return
    }
    persist(() => moveToTeam(draw, id, target), focus)
  }

  function swap(a: string, b: string) {
    if (!draw || blocked || a === b) return
    if (locationOf(a) < 0 && locationOf(b) < 0) return
    persist(() => swapPlayers(draw, a, b))
  }

  const draggedId = (e: DragEvent) => dragId ?? e.dataTransfer?.getData('text/plain') ?? null
  const endDrag = () => {
    setDragId(null)
    setOver(null)
  }
  const dragStart = (id: string) => (e: DragEvent) => {
    if (blocked) return
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', id)
    setDragId(id)
  }
  const dropTarget = (target: number | 'reserves') => ({
    onDragOver: (e: DragEvent) => {
      if (!dragId || blocked) return
      e.preventDefault()
      if (over !== target) setOver(target)
    },
    onDragLeave: (e: DragEvent) => {
      // relatedTarget nulo: mantém o destaque até soltar ou o dragend, para não piscar.
      const next = e.relatedTarget as Node | null
      if (next && !e.currentTarget.contains(next)) setOver((o) => (o === target ? null : o))
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      const id = draggedId(e)
      endDrag()
      if (id) moveTo(id, target)
    },
  })
  const rowDrop = (targetId: string) => ({
    onDragOver: (e: DragEvent) => {
      if (dragId && dragId !== targetId && !blocked) e.preventDefault()
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      e.stopPropagation()
      const id = draggedId(e)
      endDrag()
      if (!id) return
      // Reserva solta sobre alguém de um time entra nesse time (sem expulsar ninguém); a troca fica para quem já está num time.
      const targetTeam = locationOf(targetId)
      if (locationOf(id) < 0 && targetTeam >= 0) moveTo(id, targetTeam)
      else swap(id, targetId)
    },
  })
  const draggable = (id: string) => ({
    draggable: !blocked,
    onDragStart: dragStart(id),
    onDragEnd: endDrag,
    ...rowDrop(id),
  })

  function moveSelect(p: Player, teamIndex: number) {
    const current = teamIndex < 0 ? 'reserves' : String(teamIndex)
    return (
      <span className={MOVE_WRAP} title={`Mover ${p.name} para…`}>
        <Icon name="shuffle" size={13} />
        <select
          className={MOVE_SELECT}
          aria-label={`Mover ${p.name} para`}
          aria-disabled={blocked}
          data-player-id={p.id}
          data-control="move"
          value={current}
          onChange={(e) =>
            moveTo(p.id, e.target.value === 'reserves' ? 'reserves' : Number(e.target.value), { id: p.id, control: 'move' })
          }
        >
          {draw!.teams.map((t, i) => {
            const full = teamIndex >= 0 && i !== teamIndex && t.length >= draw!.teamSize
            return (
              <option key={i} value={i} disabled={full}>
                Time {teamLetter(i)}
                {full ? ' (cheio)' : ''}
              </option>
            )
          })}
          <option value="reserves">Banco</option>
        </select>
      </span>
    )
  }

  // Sorteio sem nenhum jogador alocado (listas vazias ou ids que saíram) é o estado vazio.
  const hasTeams = !!draw && draw.teams.some((t) => t.some((id) => playersById.has(id)))
  const hasPlaced = !!draw && [...draw.teams.flat(), ...draw.reserves].some((id) => playersById.has(id))
  const outside = draw && game ? outsideCount(game.paid, players, draw) : 0
  const cannotDraw = blocked || paidPlayers.length < config.teamCount

  const known = (ids: string[]) => ids.filter((id) => playersById.has(id))
  const benchPlayers = (draw?.reserves ?? []).flatMap((id) => playersById.get(id) ?? [])
  const stats = heroStats({
    hasTeams,
    playing: hasTeams ? known(draw!.teams.flat()).length : 0,
    bench: benchPlayers.length,
    convoked: paidPlayers.length,
    total: players.length,
    ...config,
  })

  return (
    <div ref={rootRef} className="flex flex-col gap-10" aria-busy={blocked}>
      <GameHero stats={stats}>{gameCard}</GameHero>

      {error && <Alert>{error}</Alert>}

      {!hasTeams || !draw ? (
        <Onboarding
          marked={paidPlayers.length}
          total={players.length}
          teamCount={config.teamCount}
          teamSize={config.teamSize}
          hasGame={!!game}
          busy={blocked}
          onReview={() => onReviewRoster?.()}
          onFormat={() => setModalOpen(true)}
          onDraw={() => runDraw(config)}
        />
      ) : (
        <>
          <section aria-labelledby="court-title" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
              <div className="flex flex-wrap items-center gap-x-[14px] gap-y-[10px]">
                <h2 id="court-title" className="m-0 text-[22px] font-semibold tracking-[-0.025em]">
                  Quadra
                </h2>
                <BalanceSummary teams={draw.teams} ratingById={ratings} />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="btn btn-secondary h-9 px-[14px]"
                  disabled={!game || blocked}
                  aria-busy={blocked}
                  onClick={() => setModalOpen(true)}
                >
                  <Icon name="sliders" size={14} />
                  Formato
                </button>
                <button
                  type="button"
                  className="btn btn-primary h-9 bg-surface px-4"
                  disabled={cannotDraw}
                  aria-busy={blocked}
                  onClick={() => runDraw(config)}
                >
                  <Icon name="shuffle" size={14} />
                  Sortear de novo{lockedCount ? ` · ${lockedCount} ${lockedCount === 1 ? 'travado' : 'travados'}` : ''}
                </button>
              </div>
            </div>

            <Court teams={draw.teams} ratingById={ratings} showBalance>
              <TeamCards
                teams={draw.teams}
                playersById={playersById}
                dropIndex={typeof over === 'number' ? over : null}
                emptyHint
                cardProps={(i) => dropTarget(i)}
                rowProps={({ player }) => ({
                  ...draggable(player.id),
                  style: { opacity: dragId === player.id ? 0.5 : 1 },
                })}
                renderRowExtras={({ player, teamIndex }) => {
                  const locked = draw.locks[player.id] === teamIndex
                  return (
                    <>
                      <button
                        type="button"
                        className={`order-1 flex size-[26px] flex-none cursor-pointer items-center justify-center rounded-[7px] border-0 p-0 hover:text-text aria-disabled:cursor-not-allowed aria-disabled:opacity-50 ${
                          locked ? 'bg-acc-tint text-acc-ink' : 'bg-transparent text-lock-off'
                        }`}
                        aria-pressed={locked}
                        aria-label={locked ? `Destravar ${player.name}` : `Travar ${player.name} neste time`}
                        aria-disabled={blocked}
                        data-player-id={player.id}
                        data-control="lock"
                        title={locked ? `Destravar ${player.name}` : `Travar ${player.name} neste time`}
                        onClick={() => persist(() => toggleLock(draw, player.id), { id: player.id, control: 'lock' })}
                      >
                        <Icon name={locked ? 'lockOn' : 'lockOff'} size={13} />
                      </button>
                      {moveSelect(player, teamIndex)}
                    </>
                  )
                }}
              />
              <Bench
                reserves={benchPlayers}
                showEmpty={dragId !== null}
                highlighted={over === 'reserves'}
                barProps={dropTarget('reserves')}
                chipProps={(p) => ({ ...draggable(p.id), style: { opacity: dragId === p.id ? 0.5 : 1 } })}
                renderChipExtras={(p) => moveSelect(p, -1)}
              />
            </Court>

            <div className="flex flex-wrap gap-x-[22px] gap-y-2 px-1 text-[12px] text-faint">
              <span className="flex items-center gap-[6px]">
                <Icon name="grip" size={13} />
                Arraste para trocar de time ou mandar para o banco
              </span>
              <span className="flex items-center gap-[6px]">
                <Icon name="lock" size={13} />
                Cadeado mantém o jogador no time ao sortear de novo
              </span>
              {outside > 0 && (
                <span className="font-medium text-gold-ink">
                  {outside} {outside === 1 ? 'convocado ficou' : 'convocados ficaram'} de fora — sorteie de novo para incluir.
                </span>
              )}
            </div>
          </section>

          {game && hasPlaced && (
            <CopyBar
              date={game.date}
              time={game.time}
              teams={draw.teams.map((t) => t.flatMap((id) => playersById.get(id) ?? []))}
              reserves={benchPlayers}
            />
          )}
        </>
      )}

      <DrawModal
        open={modalOpen}
        paidCount={paidPlayers.length}
        total={players.length}
        initial={config}
        lockedCount={lockedCount}
        hasTeams={hasTeams}
        onClose={() => setModalOpen(false)}
        onConfirm={(cfg) => {
          setModalOpen(false)
          runDraw(cfg)
        }}
      />
    </div>
  )
}

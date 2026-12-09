import { useState } from 'react'
import { formatDayLabel } from '../format'
import { BalanceSummary } from '../components/BalanceCard'
import { GameCard, GameHero, HERO_TITLE, heroStats } from '../components/GameCard'
import { Icon } from '../components/icons'
import { PAGE_X, SiteHeader, type Tab } from '../components/SiteHeader'
import { Bench, Court, TeamCards } from '../components/TeamCards'
import { formatRating, StarRating } from '../components/StarRating'
import { usePublicGame } from '../hooks/usePublicGame'
import type { Player, PublicGame } from '../../shared/types'

const MAIN = `${PAGE_X} flex flex-col gap-10 pt-[clamp(28px,5vw,56px)] pb-24`
const CARD = 'rounded-2xl bg-surface shadow-md'

/** Aviso enquanto não há times (v6): ícone em destaque, título e texto. */
function Waiting({ title, body }: { title: string; body: string }) {
  return (
    <section className={`${CARD} flex flex-wrap items-center gap-x-[28px] gap-y-5 p-8`}>
      <div
        aria-hidden="true"
        className="flex size-14 flex-none items-center justify-center rounded-xl bg-acc-tint text-acc-ink shadow-[inset_0_0_0_1px_var(--acc-line)]"
      >
        <Icon name="shuffle" size={24} />
      </div>
      <div className="flex flex-[1_1_300px] flex-col gap-1">
        <h2 className="m-0 text-[20px] font-semibold tracking-[-0.02em]">{title}</h2>
        <span className="max-w-[520px] text-[14px] text-muted text-pretty">{body}</span>
      </div>
    </section>
  )
}

function Roster({ game }: { game: PublicGame }) {
  // Quem joga primeiro, depois por nota (ordem estável).
  const rows = game.players
    .map((p, i) => ({ p, i }))
    .sort((a, b) => Number(b.p.paid) - Number(a.p.paid) || (b.p.rating ?? 0) - (a.p.rating ?? 0) || a.i - b.i)
    .map(({ p }) => p)
  const paid = game.players.filter((p) => p.paid).length
  return (
    <section aria-label="Elenco" className="flex flex-col gap-[28px]">
      <div className="flex flex-col gap-[10px]">
        <span className="text-[12px] font-medium tracking-[0.08em] text-faint uppercase">{formatDayLabel(game.date, game.time)}</span>
        <h1 className={HERO_TITLE}>Elenco</h1>
        <span className="text-[15px] text-muted">
          <strong className="font-semibold text-text tabular-nums">{paid}</strong> de {game.players.length} convocados para o próximo
          jogo
        </span>
      </div>
      <div className={`${CARD} overflow-hidden`}>
        <div className="flex items-center gap-[14px] px-[22px] py-3 text-[11px] font-medium tracking-[0.08em] text-faint uppercase shadow-[inset_0_-1px_0_var(--line)]">
          <span className="flex-1">Jogador</span>
          <span>Nível</span>
        </div>
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,420px),1fr))] p-0">
          {rows.map((p) => {
            // Quem está fora fica a 50%, mas o rótulo "fora" não (contraste).
            const dim = p.paid ? '' : 'opacity-50'
            return (
              <li
                key={p.id}
                className="flex min-h-[54px] items-center gap-[14px] px-[22px] shadow-[inset_0_-1px_0_var(--line),-1px_0_0_var(--line)]"
              >
                <span
                  aria-hidden="true"
                  className={`flex size-8 flex-none items-center justify-center rounded-full bg-acc-tint text-[13px] font-semibold text-acc-ink ${dim}`}
                >
                  {p.name.trim().charAt(0).toUpperCase()}
                </span>
                <span className={`min-w-0 flex-1 truncate text-[15px] font-medium ${dim}`}>{p.name}</span>
                {!p.paid && <span className="rounded-full bg-line px-2 py-0.5 text-[11px] font-medium text-muted">fora</span>}
                {p.rating !== undefined && (
                  <span className={`flex items-center gap-[14px] ${dim}`}>
                    <StarRating value={p.rating} size={16} />
                    <span className="w-6 text-right text-[13px] font-semibold text-gold-ink tabular-nums" aria-hidden="true">
                      {formatRating(p.rating)}
                    </span>
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}

function Lineup({ game }: { game: PublicGame }) {
  const byId = new Map<string, Player>(game.players.map((p) => [p.id, { id: p.id, name: p.name, rating: p.rating as number, archived: false }]))
  const known = (ids: string[]) => ids.filter((id) => byId.has(id))
  const hasTeams = game.teams.some((t) => known(t).length > 0)
  // As notas só chegam na resposta pública quando o organizador libera as estrelas.
  const ratingById = new Map(game.players.flatMap((p) => (typeof p.rating === 'number' ? [[p.id, p.rating] as const] : [])))
  const reserves = known(game.reserves).flatMap((id) => byId.get(id) ?? [])
  const stats = heroStats({
    hasTeams,
    playing: known(game.teams.flat()).length,
    bench: reserves.length,
    convoked: game.players.filter((p) => p.paid).length,
    total: game.players.length,
    teamCount: game.teamCount,
    teamSize: game.teamSize,
  })
  return (
    <>
      <GameHero stats={stats}>
        <GameCard game={game} />
      </GameHero>
      {hasTeams ? (
        <section aria-labelledby="court-title" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-x-[14px] gap-y-[10px]">
            <h2 id="court-title" className="m-0 text-[22px] font-semibold tracking-[-0.025em]">
              Quadra
            </h2>
            {game.showStars && <BalanceSummary teams={game.teams} ratingById={ratingById} />}
          </div>
          <Court teams={game.teams} ratingById={ratingById} showBalance={game.showStars}>
            <TeamCards teams={game.teams} playersById={byId} showTotals={game.showStars} />
            <Bench reserves={reserves} />
          </Court>
        </section>
      ) : (
        <Waiting title="Os times ainda não foram sorteados" body="Assim que o organizador sortear, as escalações aparecem aqui." />
      )}
    </>
  )
}

export default function MemberPage() {
  const { game, loading, error } = usePublicGame()
  const [tab, setTab] = useState<Tab>('jogo')
  const noRoster = !!game && game.players.length === 0
  // A aba Elenco existe sempre que há elenco; as estrelas dela só aparecem quando o organizador libera.
  // (O v6 esconde a aba sem estrelas, mas aí o Membro perderia a lista de quem joga e quem está fora.)
  const canRoster = !!game && game.players.length > 0
  const current: Tab = canRoster ? tab : 'jogo'
  const rosterCount = game ? `${game.players.filter((p) => p.paid).length}/${game.players.length}` : ''

  return (
    <div className="min-h-screen bg-bg text-text">
      <SiteHeader roleLabel="Membro" tabs={canRoster ? { current, onChange: setTab, rosterCount } : undefined} />

      {noRoster && game ? (
        <main className="box-border flex min-h-[calc(100vh-61px)] items-center justify-center px-5 py-14">
          <div className="flex w-full max-w-[540px] flex-col items-center gap-[28px] text-center">
            <div className="aspect-[4/3] w-full max-w-[400px] rounded-2xl shadow-lg">
              <img
                src="/images/membro-elenco-vazio.webp"
                alt="Ilustração de uma jogadora de vôlei triste ao lado de uma bola, com a quadra vazia"
                width={720}
                height={540}
                loading="eager"
                className="block size-full rounded-2xl object-cover"
              />
            </div>
            <div className="flex flex-col items-center gap-[10px]">
              <h1 className="m-0 text-[30px] leading-[1.1] font-semibold tracking-[-0.03em] text-balance">
                A lista de jogadores ainda está vazia
              </h1>
              <p className="m-0 max-w-[420px] text-[15px] text-muted text-pretty">
                O organizador ainda não cadastrou ninguém. Quando o elenco estiver pronto e os times forem sorteados, a escalação aparece aqui.
              </p>
            </div>
            <span className="inline-flex min-h-9 flex-wrap items-center justify-center gap-2 rounded-full bg-surface px-4 py-1 text-[14px] shadow-sm">
              <Icon name="calendar" size={15} className="text-acc-ink" />
              <span className="text-muted">Próximo jogo</span>{' '}
              <span className="font-medium">{formatDayLabel(game.date, game.time)}</span>
            </span>
          </div>
        </main>
      ) : (
        <main className={MAIN}>
          {!game ? (
            error ? (
              <>
                <h1 className="sr-only">Escalação</h1>
                <p className={`${CARD} m-0 px-[28px] py-10 text-[14px] text-muted`} role="status">
                  Não foi possível carregar a escalação. Tentando de novo…
                </p>
              </>
            ) : loading ? (
              <>
                <h1 className="sr-only">Escalação</h1>
                <div className={`${CARD} flex flex-col items-center justify-center gap-4 px-[28px] py-[72px]`} role="status" aria-live="polite">
                  <span
                    aria-hidden="true"
                    className="size-9 animate-spin rounded-full border-[3px] border-line border-t-accent motion-reduce:animate-none"
                  />
                  <span className="text-[14px] text-muted">Carregando a escalação…</span>
                </div>
              </>
            ) : (
              <>
                <section aria-label="Jogo">
                  <GameCard game={null} />
                </section>
                <Waiting title="Os times ainda não foram sorteados" body="Assim que o organizador sortear, as escalações aparecem aqui." />
              </>
            )
          ) : current === 'elenco' ? (
            <Roster game={game} />
          ) : (
            <Lineup game={game} />
          )}
        </main>
      )}
    </div>
  )
}

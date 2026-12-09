import { averageSize, balanceTag, barShare, fmt, sizesEqual, spreadOf, teamAverage, teamTotals, type RatingById } from '../lib/drawStats'
import { teamLetter, teamPalette } from '../lib/teamColors'

type Props = {
  teams: string[][]
  ratingById: RatingById
}

const TAG_TONE = {
  good: 'bg-good-tint text-good-ink shadow-[inset_0_0_0_1px_var(--color-good-line)]',
  ok: 'bg-line text-muted',
  bad: 'bg-gold-tint text-gold-ink shadow-[inset_0_0_0_1px_var(--gold-line)]',
} as const

/** Ao lado do título "Quadra" (v6): tag de 3 tons e a diferença de estrelas entre o time mais forte e o mais fraco. */
export function BalanceSummary({ teams, ratingById }: Props) {
  const equal = sizesEqual(teams, ratingById)
  const spread = spreadOf(teams, ratingById)
  const tag = balanceTag(spread, { allowHalf: true, sizesEqual: equal, avgSize: averageSize(teams, ratingById) })
  return (
    <>
      <span className={`inline-flex h-[22px] items-center rounded-full px-[10px] text-[12px] font-medium ${TAG_TONE[tag.tone]}`}>
        {tag.label}
      </span>
      <span className="text-[13px] text-muted tabular-nums">
        {`Diferença de ${fmt(spread)} ★${equal ? '' : ' na média por jogador'}`}
      </span>
    </>
  )
}

/** Topo do painel da quadra (v6): uma barra por time, com largura proporcional às estrelas. */
export function BalanceStrip({ teams, ratingById }: Props) {
  const equal = sizesEqual(teams, ratingById)
  const totals = teamTotals(teams, ratingById)
  const share = (i: number) => `${barShare(totals[i], teamAverage(teams[i], ratingById), equal)} 1 0`
  const ease = 'transition-[flex-grow] duration-[400ms] ease-[cubic-bezier(.2,.8,.2,1)]'
  return (
    <div aria-label="Equilíbrio dos times" role="group" className="flex flex-col gap-2 px-[22px] pt-[18px] pb-4">
      <div aria-hidden="true" className="flex h-2 gap-1">
        {teams.map((_, i) => (
          <div key={i} className={`min-w-0 rounded-full ${ease}`} style={{ flex: share(i), background: teamPalette(i).mark }} />
        ))}
      </div>
      <div data-testid="balance-bar" className="flex gap-1">
        {teams.map((_, i) => (
          <div
            key={i}
            className={`flex min-w-0 items-baseline gap-[6px] overflow-hidden text-[12px] whitespace-nowrap text-muted tabular-nums ${ease}`}
            style={{ flex: share(i) }}
          >
            <span className="font-semibold" style={{ color: teamPalette(i).ink }}>
              {teamLetter(i)}
            </span>
            {`${fmt(totals[i])} ★`}
          </div>
        ))}
      </div>
    </div>
  )
}

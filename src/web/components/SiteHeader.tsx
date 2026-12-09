import type { ReactNode } from 'react'

const STAR_PATH =
  'M234.29,114.85l-45,38.83L203,211.75a16.4,16.4,0,0,1-24.5,17.82L128,198.49,77.47,229.57A16.4,16.4,0,0,1,53,211.75l13.76-58.07-45-38.83A16.46,16.46,0,0,1,31.08,86l59-4.76,22.76-55.08a16.36,16.36,0,0,1,30.27,0l22.75,55.08,59,4.76a16.46,16.46,0,0,1,9.37,28.86Z'

const LOGOUT_PATH =
  'M120,216a8,8,0,0,1-8,8H48a8,8,0,0,1-8-8V40a8,8,0,0,1,8-8h64a8,8,0,0,1,0,16H56V208h56A8,8,0,0,1,120,216Zm109.66-93.66-40-40a8,8,0,0,0-11.32,11.32L204.69,120H112a8,8,0,0,0,0,16h92.69l-26.35,26.34a8,8,0,0,0,11.32,11.32l40-40A8,8,0,0,0,229.66,122.34Z'

export type Tab = 'jogo' | 'elenco'

type Props = {
  roleLabel: string
  onLogout?: () => void
  /** Abas "Escalação" / "Elenco" (v6); sem elas, só a marca e o perfil. */
  tabs?: { current: Tab; onChange(tab: Tab): void; rosterCount: string }
}

/** Largura e respiro laterais comuns a cabeçalho e páginas (v6: 1240px, clamp 16–40px). */
export const PAGE_X = 'mx-auto box-border w-full max-w-[1240px] px-[clamp(16px,4vw,40px)]'

function TabButton({ active, onClick, children }: { active: boolean; onClick(): void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-current={active ? 'page' : undefined}
      onClick={onClick}
      className={`relative flex h-full cursor-pointer items-center gap-2 border-0 bg-transparent px-[10px] font-[inherit] text-[14px] font-medium hover:text-text ${
        active ? 'text-text shadow-[inset_0_-2px_0_var(--color-text)]' : 'text-muted'
      }`}
    >
      {children}
    </button>
  )
}

export function SiteHeader({ roleLabel, onLogout, tabs }: Props) {
  return (
    <header className="sticky top-0 z-30 bg-[color-mix(in_srgb,var(--color-bg)_84%,transparent)] backdrop-blur-[14px]">
      <div className={`${PAGE_X} flex h-[60px] items-center gap-[clamp(12px,3vw,32px)]`}>
        <div className="flex flex-none items-center gap-[10px]">
          <div className="flex size-[30px] items-center justify-center rounded-[9px] bg-text">
            <svg viewBox="0 0 256 256" width="15" height="15" aria-hidden="true" className="text-gold">
              <path fill="currentColor" d={STAR_PATH} />
            </svg>
          </div>
          <span className="text-[15px] font-semibold tracking-[-0.02em] max-sm:sr-only">Escalação</span>
        </div>
        {tabs && (
          <nav aria-label="Seções" className="flex gap-1 self-stretch">
            <TabButton active={tabs.current === 'jogo'} onClick={() => tabs.onChange('jogo')}>
              Escalação
            </TabButton>
            <TabButton active={tabs.current === 'elenco'} onClick={() => tabs.onChange('elenco')}>
              Elenco
              <span className="rounded-full bg-line px-[7px] py-px text-[11px] font-medium text-muted tabular-nums">
                {tabs.rosterCount}
              </span>
            </TabButton>
          </nav>
        )}
        <div className="ml-auto flex flex-none items-center gap-[10px]">
          <span className="inline-flex h-[26px] items-center gap-[7px] rounded-full bg-surface px-[10px] text-[12px] font-medium text-muted shadow-sm max-sm:sr-only">
            <span aria-hidden="true" className="size-[6px] rounded-full bg-accent" />
            {roleLabel}
          </span>
          {onLogout && (
            <button className="btn btn-secondary h-[30px] px-[10px] text-[13px] text-muted" type="button" onClick={onLogout}>
              <svg viewBox="0 0 256 256" width="14" height="14" aria-hidden="true">
                <path fill="currentColor" d={LOGOUT_PATH} />
              </svg>
              Sair
            </button>
          )}
        </div>
      </div>
      <div
        aria-hidden="true"
        className="h-px bg-[linear-gradient(to_right,transparent,var(--line-2)_48px,var(--line-2)_calc(100%-48px),transparent)]"
      />
    </header>
  )
}

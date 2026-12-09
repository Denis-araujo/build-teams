import { useEffect, useRef, useState } from 'react'
import type { Player } from '../../shared/types'
import { buildWhatsAppText } from '../../shared/whatsapp'
import { Icon } from './icons'

type Props = { date: string; time?: string; teams: Player[][]; reserves: Player[] }

export function CopyBar({ date, time, teams, reserves }: Props) {
  const [includeStars, setIncludeStars] = useState(false)
  const [copied, setCopied] = useState(false)
  const [showFallback, setShowFallback] = useState(false)
  const mounted = useRef(true)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  const text = () => buildWhatsAppText({ date, time, teams, reserves, includeStars })

  async function copy() {
    const value = text()
    try {
      if (!navigator.clipboard) throw new Error('sem área de transferência')
      await navigator.clipboard.writeText(value)
      if (!mounted.current) return
      setShowFallback(false)
      setCopied(true)
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 2000)
    } catch {
      if (!mounted.current) return
      setCopied(false)
      setShowFallback(true)
    }
  }

  const preview = text()
  return (
    <section aria-labelledby="share-title" className="flex flex-wrap overflow-hidden rounded-2xl bg-surface shadow-md">
      <div className="flex flex-[1_1_320px] flex-col justify-between gap-6 p-[28px]">
        <div className="flex flex-col gap-2">
          <span className="text-[12px] font-medium tracking-[0.08em] text-acc-ink uppercase">Compartilhar</span>
          <h2 id="share-title" className="m-0 text-[24px] font-semibold tracking-[-0.025em]">
            Mandar no grupo
          </h2>
          <span className="max-w-[360px] text-[14px] text-muted text-pretty">
            A escalação sai formatada para o WhatsApp. Confira a prévia ao lado e copie.
          </span>
        </div>
        <div className="flex flex-col gap-[14px]">
          <label className="flex w-fit cursor-pointer items-center gap-[10px] text-[14px]">
            <input
              type="checkbox"
              className="m-0 size-4 accent-accent"
              checked={includeStars}
              onChange={(e) => {
                setIncludeStars(e.target.checked)
              }}
            />
            Incluir estrelas de cada jogador
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="btn btn-primary h-[40px] px-[18px]" onClick={() => void copy()}>
              <Icon name={copied ? 'check' : 'copy'} size={15} />
              {copied ? 'Copiado' : 'Copiar escalação'}
            </button>
            {showFallback && (
              <span role="alert" className="text-[13px] text-gold-ink">
                Não deu para copiar sozinho — clique na prévia para selecionar tudo.
              </span>
            )}
          </div>
        </div>
      </div>
      <div className="flex min-w-0 flex-[1_1_340px] bg-bg p-6 shadow-[-1px_0_0_var(--line),0_-1px_0_var(--line)]">
        <textarea
          readOnly
          aria-label="Prévia da mensagem"
          className="m-0 block max-h-[340px] min-h-[160px] flex-1 resize-none rounded-[14px_14px_14px_4px] border-0 bg-surface px-[18px] py-4 font-[inherit] text-[13px] leading-[1.6] text-text shadow-sm"
          rows={preview.split('\n').length + 1}
          value={preview}
          onFocus={(e) => e.currentTarget.select()}
          onClick={(e) => e.currentTarget.select()}
        />
      </div>
    </section>
  )
}

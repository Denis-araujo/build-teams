import { Alert } from './Alert'

type Props = {
  saving: boolean
  error: string | null
  onSave(): void
  onDiscard(): void
}

/** Barra fixa: enquanto houver edições locais (confirmações e sorteio), nada foi ao servidor. */
export function SaveBar({ saving, error, onSave, onDiscard }: Props) {
  return (
    <div
      role="region"
      aria-label="Alterações não salvas"
      className="fixed inset-x-0 bottom-4 z-40 flex justify-center px-4"
    >
      <div className="flex max-w-full flex-wrap items-center justify-center gap-x-5 gap-y-3 rounded-2xl bg-surface py-3 pr-3 pl-5 shadow-lg">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="size-2 flex-none rounded-full bg-gold" />
          <div className="flex flex-col">
            <span className="text-[14px] font-semibold">Alterações não salvas</span>
            <span className="text-[12px] text-muted">Os membros só veem o sorteio depois de salvar.</span>
          </div>
        </div>
        {error && <Alert>{error}</Alert>}
        <div className="flex gap-2">
          <button type="button" className="btn btn-secondary h-9 px-[14px]" disabled={saving} onClick={onDiscard}>
            Descartar
          </button>
          <button type="button" className="btn btn-primary h-9 px-4" disabled={saving} aria-busy={saving || undefined} onClick={onSave}>
            {saving ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
      </div>
    </div>
  )
}

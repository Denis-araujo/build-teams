import { useState } from 'react'
import { api, UnauthorizedError, type Settings } from '../api'
import { Alert } from './Alert'

type Props = {
  settings: Settings | null
  setSettings: (s: Settings) => void
  onUnauthorized: () => void
}

export function SettingsToggle({ settings, setSettings, onUnauthorized }: Props) {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function toggle(next: boolean) {
    const previous = settings
    if (!previous) return
    setError(null)
    setBusy(true)
    setSettings({ ...previous, memberSeesStars: next })
    try {
      setSettings(await api.setMemberSeesStars(next))
    } catch (e) {
      setSettings(previous)
      if (e instanceof UnauthorizedError) onUnauthorized()
      else setError('Não foi possível salvar a configuração. Tente de novo.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      className="flex flex-col gap-2 px-[22px] py-[14px] text-[14px] shadow-[inset_0_1px_0_var(--line)]"
      aria-label="Configurações"
    >
      <label className="flex cursor-pointer items-center justify-between gap-[10px]">
        <span className="flex flex-col">
          <span className="font-medium">Membro vê as estrelas</span>
          <span className="text-[12px] text-faint">Notas, somas e equilíbrio aparecem na página dos membros.</span>
        </span>
        <input
          type="checkbox"
          className="m-0 size-[17px] flex-none cursor-pointer accent-accent disabled:cursor-not-allowed"
          aria-label="Membro vê as estrelas"
          checked={settings?.memberSeesStars ?? false}
          disabled={!settings || busy}
          onChange={(e) => void toggle(e.target.checked)}
        />
      </label>
      {error && <Alert>{error}</Alert>}
    </section>
  )
}

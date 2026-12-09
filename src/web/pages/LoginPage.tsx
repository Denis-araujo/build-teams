import { useState, type FormEvent } from 'react'
import { api, HttpError, UnauthorizedError } from '../api'
import { Alert } from '../components/Alert'
import { PAGE_X } from '../components/SiteHeader'
import { ICONS } from '../components/icons'

const FEATURES = [
  { icon: ICONS.star, tone: 'text-gold-ink', title: 'Notas de 0,5 a 5 estrelas', rest: 'para cada jogador' },
  { icon: ICONS.shuffle, tone: 'text-acc-ink', title: 'Sorteio equilibrado', rest: 'com cadeado e ajuste manual' },
  { icon: ICONS.chat, tone: 'text-muted', title: 'Escalação pronta', rest: 'para colar no grupo' },
]

function loginError(e: unknown): string {
  if (e instanceof UnauthorizedError) return 'Senha incorreta.'
  if (e instanceof HttpError && e.status === 429) return 'Muitas tentativas. Tente de novo em alguns minutos.'
  if (e instanceof HttpError && e.status === 503) return 'Servidor sem senha configurada'
  return 'Não foi possível entrar. Tente de novo.'
}

export default function LoginPage({ onLoggedIn }: { onLoggedIn: () => void }) {
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (submitting) return
    setSubmitting(true)
    setError(null)
    try {
      await api.login(password)
      setPassword('')
      onLoggedIn()
    } catch (err) {
      setPassword('')
      setError(loginError(err))
      setSubmitting(false)
    }
  }

  return (
    <div className={`${PAGE_X} flex min-h-[calc(100vh-61px)] flex-wrap items-center gap-x-[clamp(32px,6vw,96px)] gap-y-12 py-[clamp(32px,6vw,80px)]`}>
      <div className="flex min-w-0 flex-[1_1_380px] flex-col gap-[28px]">
        <div className="flex flex-col gap-4">
          <span className="text-[12px] font-medium tracking-[0.08em] text-acc-ink uppercase">Escalação · Vôlei</span>
          <h1 className="m-0 max-w-[560px] text-[clamp(34px,5vw,56px)] leading-[1.02] font-semibold tracking-[-0.035em] text-balance">
            Times parelhos, toda semana.
          </h1>
          <p className="m-0 max-w-[440px] text-[16px] text-muted text-pretty">
            Convoque o elenco, dê estrelas a cada jogador e sorteie times equilibrados em segundos.
          </p>
        </div>
        <ul className="m-0 flex max-w-[440px] list-none flex-col gap-[14px] p-0">
          {FEATURES.map((f) => (
            <li key={f.title} className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className={`flex size-8 flex-none items-center justify-center rounded-[9px] bg-surface shadow-sm ${f.tone}`}
              >
                <svg viewBox="0 0 256 256" width="15" height="15">
                  <path fill="currentColor" d={f.icon} />
                </svg>
              </span>
              <span className="text-[14px] text-muted">
                <span className="font-medium text-text">{f.title}</span> {f.rest}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <form
        className="box-border flex min-w-0 flex-[0_1_400px] flex-col gap-[18px] rounded-2xl bg-surface p-[28px] shadow-lg"
        onSubmit={submit}
      >
        <div className="flex flex-col gap-1">
          <h2 className="m-0 text-[20px] font-semibold tracking-[-0.02em]">Entrar como organizador</h2>
          <span className="text-[14px] text-muted">Só o organizador convoca, dá estrelas e sorteia.</span>
        </div>
        <label className="flex flex-col gap-[6px] text-[13px] font-medium text-text">
          Senha
          <input
            className="input h-[44px] border-line-2 bg-bg text-[15px]"
            type="password"
            autoComplete="current-password"
            placeholder="Digite a senha"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && <Alert>{error}</Alert>}
        <button className="btn btn-primary h-[44px] w-full text-[15px]" type="submit" disabled={submitting || !password}>
          Entrar
        </button>
      </form>
    </div>
  )
}

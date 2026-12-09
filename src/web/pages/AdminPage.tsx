import { useEffect, useState } from 'react'
import { api, HttpError, UnauthorizedError } from '../api'
import { PlayersPanel } from '../components/PlayersPanel'
import { DrawArea } from '../components/DrawArea'
import { SaveBar } from '../components/SaveBar'
import { GameBar } from '../components/GameBar'
import { SettingsToggle } from '../components/SettingsToggle'
import { useAdminData } from '../hooks/useAdminData'
import { Alert } from '../components/Alert'
import { PAGE_X, SiteHeader, type Tab } from '../components/SiteHeader'
import LoginPage from './LoginPage'

function AdminFrame({ onLoggedOut }: { onLoggedOut: () => void }) {
  const data = useAdminData()
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('jogo')
  const { dirty, save, discard, reload } = data

  // Edições não salvas só existem nesta aba: avisa antes de fechar ou recarregar.
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  async function onSave() {
    if (saving) return
    setSaving(true)
    setSaveError(null)
    try {
      await save()
    } catch (e) {
      if (e instanceof UnauthorizedError) onLoggedOut()
      else if (e instanceof HttpError && e.status === 404) {
        void reload()
        setSaveError('O jogo mudou. A página foi atualizada.')
      } else if (e instanceof HttpError && e.status === 409) {
        void reload()
        setSaveError('O jogo foi alterado em outro lugar (outra aba ou aparelho). A página foi atualizada; refaça suas alterações.')
      } else setSaveError(e instanceof HttpError && e.serverMessage ? e.serverMessage : 'Não foi possível salvar. Tente de novo.')
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    if (data.status === 'unauthorized') onLoggedOut()
  }, [data.status, onLoggedOut])

  async function logout() {
    try {
      await api.logout()
    } catch {
      // mesmo se falhar, volta ao login; a sessão expira sozinha
    }
    onLoggedOut()
  }

  const paidSet = new Set(data.game?.paid ?? [])
  const rosterCount =
    data.status === 'ready' ? `${data.players.filter((p) => paidSet.has(p.id)).length}/${data.players.length}` : ''

  return (
    <>
      <SiteHeader
        roleLabel="Organizador"
        onLogout={() => void logout()}
        tabs={data.status === 'ready' ? { current: tab, onChange: setTab, rosterCount } : undefined}
      />
      <main className={`${PAGE_X} flex flex-col gap-10 pt-[clamp(28px,5vw,56px)] ${dirty ? 'pb-[140px]' : 'pb-24'}`}>
        {/* Carregando ou com erro ainda não há título: o h1 único da tela fica só para leitores de tela. */}
        {(data.status === 'loading' || data.status === 'error') && <h1 className="sr-only">Escalação</h1>}
        {data.status === 'error' && (
          <Alert>
            Não foi possível carregar os dados.{' '}
            <button className="btn btn-ghost px-1 py-0 text-[13px]" type="button" onClick={() => void data.reload()}>
              Tentar de novo
            </button>
          </Alert>
        )}
        {/* Depois de um 404/409 o rascunho é descartado e a barra de salvar some: o aviso fica aqui. */}
        {data.status === 'ready' && !dirty && saveError && (
          <Alert>
            {saveError}{' '}
            <button className="btn btn-ghost px-1 py-0 text-[13px]" type="button" onClick={() => setSaveError(null)}>
              Ok
            </button>
          </Alert>
        )}
        {data.status === 'ready' && tab === 'jogo' && (
          <DrawArea
            gameCard={<GameBar game={data.game} setGame={data.setGame} onUnauthorized={onLoggedOut} />}
            onReviewRoster={() => setTab('elenco')}
            game={data.game}
            players={data.players}
            onGameChange={data.editGame}
            externalBusy={saving}
          />
        )}
        {data.status === 'ready' && tab === 'elenco' && (
          <PlayersPanel
            players={data.players}
            game={data.game}
            onPlayersChange={data.setPlayers}
            onGameChange={data.editGame}
            onPlayerArchived={data.playerArchived}
            onUnauthorized={onLoggedOut}
            externalBusy={saving}
            footer={<SettingsToggle settings={data.settings} setSettings={data.setSettings} onUnauthorized={onLoggedOut} />}
          />
        )}
      </main>
      {data.status === 'ready' && dirty && (
        <SaveBar
          saving={saving}
          error={saveError}
          onSave={() => void onSave()}
          onDiscard={() => {
            setSaveError(null)
            discard()
          }}
        />
      )}
    </>
  )
}

export default function AdminPage() {
  const [auth, setAuth] = useState<'checking' | 'out' | 'in'>('checking')

  useEffect(() => {
    let active = true
    api
      .me()
      .then((ok) => active && setAuth(ok ? 'in' : 'out'))
      .catch(() => active && setAuth('out'))
    return () => {
      active = false
    }
  }, [])

  return (
    <div className="min-h-screen text-text bg-bg">
      {auth === 'checking' && null}
      {auth === 'out' && (
        <>
          <SiteHeader roleLabel="Acesso restrito" />
          <LoginPage onLoggedIn={() => setAuth('in')} />
        </>
      )}
      {auth === 'in' && <AdminFrame onLoggedOut={() => setAuth('out')} />}
    </div>
  )
}

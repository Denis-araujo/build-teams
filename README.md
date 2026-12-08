# Montar Times

App para organizar a pelada: o administrador cadastra o elenco, marca o dia do jogo, confirma quem pagou e sorteia times equilibrados pelas notas (ou aleatórios). Os membros acompanham a escalação numa página pública, sem login.

- `/`: página do membro (escalação do próximo jogo)
- `/admin`: painel do administrador (protegido por senha)

Publicado em <https://montar-times.pages.dev>.

## Stack

- **Front:** React 18 + React Router + Tailwind CSS 4, com build pelo Vite
- **API:** [Hono](https://hono.dev) rodando como Cloudflare Pages Functions (`functions/api/[[path]].ts`)
- **Banco:** Cloudflare D1 (SQLite), com migrations em `migrations/`
- **Testes:** Vitest (servidor com better-sqlite3 imitando o D1, front com Testing Library + jsdom)

```
src/server   API (rotas em app.ts, regras do jogo em games.ts, sessão em auth.ts)
src/shared   código usado pelos dois lados (sorteio, validação, datas, tipos)
src/web      front (páginas, componentes, hooks)
tests/       espelha src/
docs/        deploy, specs e planos
```

## Rodando localmente

```bash
npm install
cp .dev.vars.example .dev.vars   # preencha ADMIN_PASSWORD e SESSION_SECRET com valores de teste
npm run db:migrate:local         # cria o D1 local em .wrangler/state
npm run dev:pages                # build + site e API em http://localhost:8788
```

Para mexer só no front com hot reload, rode `npm run dev` (Vite) junto com o `dev:pages`: o Vite encaminha `/api` para a porta 8788.

## Scripts

| Comando | O que faz |
| --- | --- |
| `npm test` | roda todos os testes |
| `npm run lint` | lint com oxlint |
| `npm run typecheck` | checa os tipos do front, da API e dos testes |
| `npm run build` | typecheck + build de produção em `dist/` |

## Deploy

Todo push na `main` passa pelo CI (lint, testes, build), aplica as migrations no D1 de produção e publica no Cloudflare Pages. Pull requests rodam só as verificações. Detalhes e configuração inicial em [docs/deploy.md](docs/deploy.md).

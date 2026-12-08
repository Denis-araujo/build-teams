# Publicação no Cloudflare

Guia para publicar o Montar Times no Cloudflare Pages (site + API) com banco D1. O plano gratuito é suficiente para este uso.

Pré-requisitos: Node instalado, dependências instaladas (`npm install`) e uma conta gratuita em <https://dash.cloudflare.com/sign-up>.

## Situação atual

O app está publicado em **<https://montar-times.pages.dev>**: o mesmo projeto do Cloudflare Pages serve o site (`/` para o Membro e `/admin` para o administrador) e a API (`/api/*`), ligados ao banco D1 `montar-times`. Não é preciso um segundo provedor para o front (por exemplo a Vercel): o limite de tentativas de senha usa o IP real do visitante justamente porque não há proxy no meio.

O que já foi feito (passos 1 a 7 abaixo) e conferido pela internet com `curl`: `/api/game` responde `null`, rota de administrador sem login responde 401, login com senha errada responde 401 e com a senha certa responde 200 com cookie `HttpOnly; Secure; SameSite=Strict`, e `/` e `/admin` devolvem a página do app. O passo 5 (vínculo do banco pelo `wrangler.toml`) funcionou sem precisar do painel.

Para publicar uma nova versão do app (as migrations só precisam rodar quando houver uma nova):

```bash
npm test && npm run build
npx wrangler pages deploy dist --project-name montar-times --branch main
```

## Rodando localmente

Para testar tudo (site, API e banco) antes de publicar:

1. Copie `.dev.vars.example` para `.dev.vars` e preencha `ADMIN_PASSWORD` e `SESSION_SECRET` com valores de teste (o arquivo é ignorado pelo git).
2. `npm run db:migrate:local` cria o banco D1 local (em `.wrangler/state`) e aplica as migrations.
3. `npm run dev:pages` faz o build e sobe o site com a API em <http://localhost:8788>.

O `.dev.vars` nunca é commitado (está no `.gitignore`); guarde nele só valores de teste.

> **Atenção: banco local de uma versão anterior.** Se você já rodou as migrations de uma versão anterior, apague o banco local e migre de novo: `rm -rf .wrangler/state && npm run db:migrate:local` (depois reinicie o `npm run dev:pages`).
>
> Sintoma: todas as chamadas `/api` respondem 500 com "no such column: game_time" (o erro aparece no log do wrangler; a resposta da API é só "Erro interno"). Isso acontece porque a migration `0001` ganhou a coluna `games.game_time` e o banco local antigo não a tem.

O `npm run dev` (Vite) continua existindo para mexer só no front; ele encaminha `/api` para a porta 8788, então deixe o `dev:pages` rodando junto.

## Publicação (rodada por você)

### 1. Login

```bash
npx wrangler login
```

Abre o navegador para autorizar o wrangler na sua conta.

### 2. Criar o banco D1

```bash
npx wrangler d1 create montar-times
```

O comando imprime um `database_id`. Copie-o para `wrangler.toml`, no lugar de `REPLACE_WITH_ID_FROM_wrangler_d1_create`. O id só identifica o banco (não dá acesso a ele), então pode ficar no repositório.

Atenção ao nome do binding: o comando sugere `binding = "montar_times"`, mas o código espera `DB`. Mantenha `binding = "DB"` no `wrangler.toml`.

### 3. Aplicar as migrations no banco remoto

```bash
npx wrangler d1 migrations apply montar-times --remote
```

### 4. Criar o projeto Pages

```bash
npx wrangler pages project create montar-times --production-branch main
```

### 5. Ligar o D1 ao projeto Pages

Como o `wrangler.toml` tem `pages_build_output_dir`, o wrangler o trata como configuração do projeto Pages, e o bloco `[[d1_databases]]` (binding `DB`) é aplicado no deploy. **Verificado numa conta real**: depois do primeiro deploy, `/api/game` respondeu `null` (200), ou seja, a API conseguiu consultar o banco, sem criar o binding pelo painel.

Plano B, só se algo disso falhar: se o `/api/game` responder 500 com "DB" undefined/no such table, primeiro confira que o `database_id` no `wrangler.toml` é o id real impresso por `d1 create` (não o valor de exemplo) e refaça o deploy (passo 6). Com `pages_build_output_dir`, o `wrangler.toml` é a fonte da verdade, então um id errado ali é a causa mais provável. Só como último recurso, crie o binding no painel: projeto Pages `montar-times` > Settings > Functions > D1 database bindings > Add binding, com variável `DB` e banco `montar-times`, para o ambiente Production, e refaça o deploy. Atenção: quando o projeto é gerenciado pelo `wrangler.toml`, o painel pode mostrar os bindings como somente leitura ou ignorá-los em favor do arquivo.

### 6. Build e primeiro deploy

```bash
npm run build
npx wrangler pages deploy dist --project-name montar-times --branch main
```

O comando imprime a URL (`https://montar-times.pages.dev` ou parecida). `--branch main` garante que seja o deploy de produção.

Neste ponto os segredos ainda não existem, então `/api/admin/login` responde 503 "Servidor sem senha configurada". Isso é o esperado. (Se o endereço do deploy específico, algo como `https://d97ac84d.montar-times.pages.dev`, ainda não abrir, espere alguns minutos: o DNS demora a propagar; o endereço principal `montar-times.pages.dev` funciona antes.)

### 7. Definir os segredos

```bash
npx wrangler pages secret put ADMIN_PASSWORD --project-name montar-times
npx wrangler pages secret put SESSION_SECRET --project-name montar-times
```

Cada comando pede o valor. Use uma senha de administrador forte e longa. Para o `SESSION_SECRET`, gere um valor aleatório com pelo menos 32 caracteres, por exemplo `openssl rand -hex 32`, e guarde-o em um gerenciador de senhas. Ele assina o cookie de sessão; quem o conhecer consegue forjar sessões de administrador.

Segredos só valem para deploys NOVOS. Rode o deploy mais uma vez:

```bash
npx wrangler pages deploy dist --project-name montar-times --branch main
```

(Se a sua versão do wrangler aceitar definir segredos antes do primeiro deploy, dá para pular o segundo deploy, mas a ordem acima é a mais segura.)

## Deploy automático (GitHub Actions)

O workflow `.github/workflows/deploy.yml` tem dois jobs:

- **check** (em todo pull request e em todo push na `main`): lint (`npm run lint`), testes e build.
- **deploy** (só em push na `main`, depois do check): aplica as migrations pendentes no D1 de produção (`d1 migrations apply montar-times --remote`; as já aplicadas são puladas) e então roda `wrangler pages deploy` no projeto `montar-times`.

Configuração única, em GitHub > Settings > Secrets and variables > Actions:

- `CLOUDFLARE_ACCOUNT_ID`: o id da conta (painel Cloudflare, barra lateral da página inicial, ou `npx wrangler whoami`).
- `CLOUDFLARE_API_TOKEN`: crie em Cloudflare > My Profile > API Tokens > Create Token, com as permissões **Account > Cloudflare Pages > Edit** e **Account > D1 > Edit** (a segunda é para o passo das migrations).

Os segredos do site (`ADMIN_PASSWORD`, `SESSION_SECRET`) continuam no Cloudflare (passo 7) e não passam pelo GitHub.

## Verificação depois do deploy

Troque `<site>` pela URL publicada.

```bash
# 1. Sem jogo ativo, devolve null
curl -s https://<site>/api/game

# 2. Rota de administrador sem login devolve 401
curl -i -X POST -H 'Content-Type: application/json' -d '{"name":"x","rating":3}' https://<site>/api/admin/players

# 3. Login com senha errada devolve 401; com a certa, 200 e Set-Cookie com HttpOnly; Secure; SameSite=Strict
curl -i -X POST -H 'Content-Type: application/json' -d '{"password":"errada"}' https://<site>/api/admin/login
```

Depois, pelo navegador:

1. Abra `/admin` e entre com a senha.
2. Cadastre o jogo de hoje e três jogadores, marque os três como pagos e sorteie.
3. Abra `/` em uma aba anônima e confira os times.
4. Com a opção "Membro vê as estrelas" desligada, as notas não podem aparecer para o público:

```bash
curl -s https://<site>/api/game | grep -c rating   # deve imprimir 0
```

Com a opção ligada, o mesmo comando imprime 1 (há um jogo ativo).

O `grep -c` conta linhas e funciona porque o JSON da API vem em uma linha só. Alternativa mais robusta: `curl -s https://<site>/api/game | grep -o '"rating"' | wc -l`.

Bloqueio de tentativas (por IP, via `CF-Connecting-IP`): seis senhas erradas seguidas, a partir da sexta o login responde 429.

```bash
for i in 1 2 3 4 5 6 7; do
  curl -s -o /dev/null -w "%{http_code} " -X POST -H 'Content-Type: application/json' \
    -d '{"password":"errada"}' https://<site>/api/admin/login
done; echo   # esperado: 401 401 401 401 401 429 429
```

Faça isso por último: o bloqueio dura alguns minutos e vale também para a senha certa.

## Manutenção

- Trocar a senha de administrador: rode de novo `npx wrangler pages secret put ADMIN_PASSWORD --project-name montar-times` e faça um novo deploy (`npx wrangler pages deploy dist --project-name montar-times --branch main`) para o segredo valer. As sessões já abertas continuam válidas até expirarem (30 dias), a menos que você troque também o `SESSION_SECRET`, o que invalida todas as sessões.
- Novas migrations: `npx wrangler d1 migrations apply montar-times --remote`.

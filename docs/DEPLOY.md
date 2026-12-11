# Deploy no Coolify

Um recurso **Docker Compose** no Coolify (testado com o `docker-compose.yaml` da raiz; Coolify 4.7.x), com um domínio só.

```
navegador ──https──> Traefik (Coolify) ──> web (Next, :3000) ──/backend/*──> api (FastAPI, :8000)
                                          senha opcional           rede interna, sem domínio
```

- **web** é o único serviço com domínio. Ele pede a senha de acesso, se configurada, e repassa `/backend/*` para a api.
- **api** só existe na rede interna do recurso. Roda com **um worker e uma réplica**, porque guarda estado em memória. Não aumente nenhum dos dois.
- O volume `api-cache` guarda `/app/.cache/precos.json`: preços, histórico, links resolvidos e cota do Serper.

## Passo a passo no painel

1. **Projects** > seu projeto > **+ New** > **Public Repository**.
   - URL: `https://github.com/TailUFPB/machine-compose-3d`.
   - Branch: `main`.
   - Build pack: **Docker Compose**.
2. Em **Configuration > General**:
   - **Base Directory** = `/`.
   - **Docker Compose Location** = `/docker-compose.yaml`.
   - Clique em **Reload Compose File**. Os serviços `api` e `web` aparecem.
3. Domínio:
   - Em **Domains**, no serviço **web**: `https://116-203-227-245.sslip.io:3000`. O `:3000` diz ao Traefik qual porta do container recebe as requisições; o visitante continua acessando pela 443.
   - O serviço **api** fica **sem domínio**.
   - Se o certificado HTTPS não sair, use `http://116-203-227-245.sslip.io:3000` até resolver.
4. Em **Environment Variables**, preencha a tabela abaixo. Marque as chaves como **Is Literal**/segredo, e como **Runtime only** (não disponíveis no build), para não ficarem gravadas na imagem.
5. Clique em **Deploy**. Os dois serviços devem ficar `healthy`. O `web` só sobe depois que a `api` estiver saudável.
6. Teste:
   - Abra o domínio. Com a senha configurada, o navegador pede usuário e senha; sem ela, o site abre direto.
   - `https://116-203-227-245.sslip.io/backend/saude` mostra `{"ok": true, ...}`.

Não publique portas (`ports:`) nem defina `container_name`. As portas 80, 443, 8000 e 8080 do host já estão em uso, e o Traefik roteia pelo domínio.

## Variáveis

Todas são de **execução** (runtime). Não há variável de build para preencher: `NEXT_PUBLIC_API_URL=/backend` e `API_INTERNA_URL=http://api:8000` já estão fixas no `docker-compose.yaml`, de propósito. O `.env.example` traz `NEXT_PUBLIC_API_URL=http://localhost:8000`, que é o valor de desenvolvimento. Se esse valor chegasse ao build, o navegador dos visitantes tentaria falar com a própria máquina.

| Variável | Obrigatória | Para quê |
|---|---|---|
| `BASIC_AUTH_USER`, `BASIC_AUTH_PASSWORD` | não (**sem as duas, o site fica aberto**) | Usuário e senha de acesso ao site. Detalhes na seção "Senha de acesso". |
| `LLM_PROVIDER`, `LLM_MODEL`, `LLM_API_KEY`, `LLM_BASE_URL` | não | LLM principal. `none` = sem IA (regras determinísticas). |
| `LLM_FALLBACKS` | não | JSON numa linha só, com as chaves e modelos reserva. Exemplo no `.env.example`. |
| `LLM_TIMEOUT_SECONDS`, `LLM_MAX_TOKENS`, `LLM_THINKING`, `LLM_COOLDOWN_SECONDS`, `AGENTE_MAX_TENTATIVAS` | não | Ajustes do LLM e do agente. |
| `SERPER_API_KEY` | não | Preço real. Aceita várias chaves separadas por vírgula. Sem chave, usa os preços do seed. |
| `BUSCA_PROVIDER`, `SERPER_LIMITE_DIARIO`, `PRECO_CACHE_DIAS`, `PREAQUECER_CATALOGO_STARTUP`, `LOJAS` | não | Pesquisa de preço. |
| `BLOQUEANTE_BLOQUEIA_EXPORTACAO`, `MARGEM_FONTE` | não | Regras da revisão. |
| `SUPABASE_URL`, `SUPABASE_KEY` | não | Espelha as builds no Supabase, para não perdê-las ao reiniciar. |
| `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_BASE_URL` | não | Rastreamento das chamadas de LLM. |
| `POSTHOG_API_KEY`, `POSTHOG_HOST` | não | Eventos de produto e erros, no navegador e na API (`docs/SPEC-INSTRUMENTACAO.md`). Use a chave de projeto (`phc_...`) de um projeto na região EU. A mesma chave vale para os dois serviços. Sem ela, nada é enviado. |
| `CORS_ORIGINS` | não | Não é necessária: o navegador fala com a API pela mesma origem (`/backend`). |

Variável vazia no Coolify vale o mesmo que variável ausente: a API usa o padrão do `backend/app/config.py`.

## Senha de acesso

O site não tem login próprio, e o login por senha é **opcional**. Sem `BASIC_AUTH_USER` e `BASIC_AUTH_PASSWORD`, o site fica **aberto**: qualquer pessoa com o endereço usa o agente e a busca de preço, gastando a cota das chaves `LLM_*` e `SERPER_API_KEY`. Com só uma das duas definida, ele também fica aberto.

Com as duas definidas, a senha fica na frente de tudo, inclusive páginas, arquivos estáticos e `/backend`. Ela é checada no próprio Next (`frontend/src/proxy.ts`), a partir dessas variáveis. Em dev e nos testes elas não são definidas.

Por que não usar os labels do Traefik que a documentação do Coolify mostra para Compose (`traefik.http.middlewares.<nome>.basicauth.users=<usuário>:<hash>` + `coolify.traefik.middlewares=<nome>`):

- O hash teria que ficar escrito no `docker-compose.yaml`, e este repositório é público.
- Uma alternativa seria colocar o hash numa variável dentro do label. Mas o Coolify escapa o `$` dos labels (opção "Escape special characters in labels"), e a documentação não diz o que acontece com uma variável dentro de um label. Isso não deu para testar sem o servidor.

Para ligar, trocar ou desligar a senha: mude as variáveis no painel e clique em **Redeploy**.

## Atualizar

1. Faça merge na `main`.
2. No recurso, clique em **Redeploy**. O Coolify baixa a `main`, reconstrói as imagens e troca os containers.

Os builds rodam no próprio servidor (2 vCPU e 4 GB, divididos com outras 3 aplicações). O build do Next leva alguns minutos e usa perto de 1,5 GB de RAM. Prefira atualizar fora de horário de uso.

## Voltar para a versão anterior

1. No GitHub, reverta o PR que causou o problema. O botão **Revert** do PR abre um PR de reversão. Faça o merge dele.
2. Clique em **Redeploy**.

A `main` passa a apontar para o código que funcionava. O volume `api-cache` é mantido.

## O que se perde ao reiniciar ou fazer redeploy

| Fica (volume `api-cache`) | Some (memória da API) |
|---|---|
| Preços buscados no Serper, histórico de preços, links de oferta resolvidos, contagem diária do Serper | **As builds dos usuários.** Só ficam se o Supabase estiver configurado. |
| | Cache de respostas do LLM e o "molho" de chaves que falharam |

O volume só é apagado se o recurso for removido com a opção de apagar volumes marcada.

## Monitor de uptime

O PostHog só vê o site quando alguém está usando. Para saber quando ele cai, configure um monitor externo, por exemplo o BetterStack Uptime (plano grátis):

1. Crie dois monitores HTTP, com verificação a cada 1 minuto:
   - `https://116-203-227-245.sslip.io/`, esperando status 200;
   - `https://116-203-227-245.sslip.io/backend/saude`, esperando status 200 e o texto `"ok":true`.
2. Só se a senha estiver ligada: nos dois, em **Request headers**, adicione `Authorization: Basic <base64 de usuário:senha>`. A senha cobre todas as rotas, e sem o cabeçalho o monitor só veria 401. Gere o valor com `printf 'usuario:senha' | base64`.
3. Em **On-call / Notifications**, cadastre o e-mail ou o Telegram da equipe.
4. Confira o alerta uma vez: pare o serviço `api` no Coolify, espere o aviso do segundo monitor e suba o serviço de novo.

O primeiro monitor cai quando o servidor, o Traefik ou o `web` estão fora. Só o segundo cair quer dizer que a API está fora. Ao trocar `BASIC_AUTH_PASSWORD`, atualize também o cabeçalho dos dois monitores.

## Limites conhecidos

- O Next espera a API por até **10 minutos** por requisição (`experimental.proxyTimeout` no `next.config.ts`). O padrão de 30 s cortaria o agente quando o LLM demora ou passa por fallbacks.
- O Traefik do Coolify não limita o tempo de resposta por padrão. Se alguma chamada longa cair com 504, confira os timeouts em **Servers > Proxy**.
- As rotas `/ajustes` não existem mais (#58): as chaves ficam só nas variáveis de ambiente. `/backend/ajustes` responde 404.

## Testar localmente

Dá para subir o mesmo deploy na sua máquina. O `docker-compose.local.yaml` publica só o web, em `http://localhost:3080`.

```bash
# --env-file vazio: ignora o .env de desenvolvimento, como no Coolify
touch /tmp/vazio.env
docker compose --env-file /tmp/vazio.env -f docker-compose.yaml -f docker-compose.local.yaml up -d --build --wait

curl http://localhost:3080/backend/saude
```

Para testar com senha, coloque `BASIC_AUTH_USER=equipe BASIC_AUTH_PASSWORD=troque-isto` antes do `docker compose` e use `curl -u equipe:troque-isto`.

Para derrubar: `docker compose -f docker-compose.yaml -f docker-compose.local.yaml down`. O volume é mantido; para apagá-lo também, acrescente `-v`.

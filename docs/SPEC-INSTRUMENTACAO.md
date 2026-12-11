# Spec: instrumentação com PostHog e monitor de uptime

## Problem Statement

O Monta PC está no ar, mas a equipe não sabe o que acontece lá dentro:

- Não dá para ver quem usa o site, por quais etapas passa, onde desiste ou quais recursos nunca são abertos (3D, FPS, upgrades, exportar, compartilhar).
- Os erros só aparecem se alguém reclamar. No navegador, uma exceção na cena 3D some em silêncio. No backend, falhas do Serper, da busca de preços ou dos fallbacks do LLM ficam só no `docker logs` do servidor.
- Se o deploy cair (servidor, Coolify, container `api` não saudável), ninguém é avisado.
- A cena 3D roda no aparelho de quem usa. A equipe não sabe se ela trava em notebooks e celulares mais fracos.

Hoje só os agentes de LLM são rastreados, pelo Langfuse.

## Solution

1. **PostHog Cloud (região EU)** no frontend e no backend, desligado quando não há chave, igual ao Langfuse hoje:
   - No navegador: pageviews, cliques capturados automaticamente, eventos próprios nos pontos-chave do fluxo, captura de exceções, gravação de sessão com campos mascarados e uma medição de desempenho da cena 3D.
   - No backend: eventos de resultado (build criada, agente concluído, exportação, clique para loja, compartilhamento, alerta, importação) e captura de exceções, inclusive de falhas das APIs externas.
   - O navegador e o backend usam o mesmo `distinct_id`, para ver o fluxo de uma pessoa de ponta a ponta.
2. **Monitor de uptime externo** que testa o site e a saúde da API a cada minuto e alerta a equipe quando algum dos dois cai.

O Langfuse continua responsável pelos traces de LLM. O `build_id` vai como propriedade nos dois, para cruzar um caso no PostHog com o trace no Langfuse.

## User Stories

1. Como pessoa da equipe, quero ver quantas pessoas abrem o site por dia, para saber se o produto está sendo usado.
2. Como pessoa da equipe, quero ver o funil "abriu o site → criou build → rodou o agente → aplicou a proposta → viu o resultado → exportou ou foi para uma loja", para saber em que etapa as pessoas desistem.
3. Como pessoa da equipe, quero saber quais etapas da navegação ("Etapas") são abertas e quais são ignoradas, para priorizar o que melhorar.
4. Como pessoa da equipe, quero saber em que modo as builds são criadas (agente, híbrido, manual), para entender como as pessoas preferem montar.
5. Como pessoa da equipe, quero saber o orçamento e a resolução escolhidos nas builds, para calibrar o seed e as sugestões.
6. Como pessoa da equipe, quero saber quais jogos são escolhidos como objetivo, para decidir quais jogos ganham dados de FPS medidos.
7. Como pessoa da equipe, quero saber quantas vezes o agente converge, em quantas tentativas e com quanto custo estimado, para medir a qualidade das propostas.
8. Como pessoa da equipe, quero saber quantas vezes a proposta do agente é aplicada e quantas é descartada, para saber se as pessoas confiam nela.
9. Como pessoa da equipe, quero saber quais peças são trocadas com mais frequência e por quais, para identificar sugestões ruins do agente.
10. Como pessoa da equipe, quero saber quantas vezes a prévia de troca é aberta e quantas vezes vira troca de fato, para medir a utilidade da prévia.
11. Como pessoa da equipe, quero saber quantos achados são ignorados e de que severidade, para revisar regras que geram ruído.
12. Como pessoa da equipe, quero saber quantas exportações acontecem com override de bloqueante, para avaliar se o bloqueio está certo.
13. Como pessoa da equipe, quero saber em quais lojas as pessoas clicam para comprar, para saber quais lojas valem mais esforço na busca de preço.
14. Como pessoa da equipe, quero saber quantas builds são compartilhadas e quantos links compartilhados são abertos, para medir o alcance orgânico.
15. Como pessoa da equipe, quero saber quantos alertas de preço são criados, para decidir se vale persistir alertas no Supabase.
16. Como pessoa da equipe, quero saber quantas importações de texto dão certo e quantas falham, para melhorar o importador.
17. Como pessoa da equipe, quero saber quantas pessoas abrem a cena 3D e por quanto tempo ficam nela, para justificar o investimento no 3D.
18. Como pessoa da equipe, quero saber o FPS médio da cena 3D e a GPU de quem usa, para saber em quais aparelhos a cena pesa.
19. Como pessoa da equipe, quero saber quanto tempo a cena 3D leva até mostrar o primeiro quadro, para atacar o carregamento dos modelos GLTF.
20. Como pessoa da equipe, quero ver quanto do uso vem do celular, para priorizar o layout de celular.
21. Como pessoa da equipe, quero ver as Web Vitals (LCP, CLS, INP) da página, para acompanhar o desempenho do carregamento.
22. Como pessoa da equipe, quero receber cada exceção do navegador com a stack e a etapa em que aconteceu, para corrigir bugs que ninguém reportou.
23. Como pessoa da equipe, quero receber cada exceção não tratada do backend com a rota e o `build_id`, para corrigir erros 500 sem procurar no `docker logs`.
24. Como pessoa da equipe, quero ser avisada quando o Serper ou a busca de preço falhar, com o componente e a loja, para saber quando a pesquisa de preços está quebrada.
25. Como pessoa da equipe, quero ser avisada quando todos os fallbacks de LLM falharem, para trocar a chave ou o modelo antes que as pessoas percebam.
26. Como pessoa da equipe, quero saber quando a cota diária do Serper estiver acabando, para ajustar o limite ou trocar a chave.
27. Como pessoa da equipe, quero assistir à gravação de uma sessão em que alguém desistiu, para entender o motivo sem precisar perguntar.
28. Como pessoa da equipe, quero que as gravações escondam o que foi digitado, para não guardar dados pessoais.
29. Como pessoa da equipe, quero ir de um evento do PostHog direto ao trace do Langfuse da mesma build, para depurar uma proposta ruim.
30. Como pessoa da equipe, quero ver numa só linha do tempo o que a pessoa fez no navegador e o que o backend fez em resposta, para reproduzir problemas.
31. Como pessoa da equipe, quero receber um alerta em até poucos minutos quando o site cair, para reagir antes das pessoas.
32. Como pessoa da equipe, quero receber um alerta quando a API ficar fora do ar mesmo com o site respondendo, para distinguir as duas falhas.
33. Como pessoa da equipe, quero ver o histórico de disponibilidade, para saber se os redeploys e o servidor compartilhado estão derrubando o site.
34. Como pessoa desenvolvedora, quero que nada seja enviado quando não há chave do PostHog configurada, para que dev, testes e CI não poluam os dados.
35. Como pessoa desenvolvedora, quero configurar o PostHog só com variáveis de execução no Coolify, sem variável de build, para manter a regra atual do deploy.
36. Como pessoa desenvolvedora, quero que os eventos passem pelo próprio domínio do site, para que bloqueadores de anúncio não derrubem a coleta.
37. Como pessoa desenvolvedora, quero que uma falha do PostHog nunca quebre uma rota nem a página, para que a instrumentação não vire fonte de erro.
38. Como pessoa desenvolvedora, quero que a prévia de troca continue sem gravar nada no backend, para manter a regra do `sem_rastro`.
39. Como pessoa desenvolvedora, quero uma lista curta e fixa de nomes de eventos, para que os gráficos não quebrem com variações de nome.
40. Como pessoa que usa o site, quero que meu CEP e o que digito não sejam enviados para terceiros, para ter minha privacidade respeitada.
41. Como pessoa que usa o site, quero que a instrumentação não deixe a página nem a cena 3D mais lentas, para continuar com a mesma experiência.

## Implementation Decisions

### Onde os dados ficam
- **PostHog Cloud, região EU.** Instalar o PostHog no próprio servidor não cabe: ele pede bem mais que os 4 GB divididos com outras três aplicações. A região EU facilita a LGPD.
- O **Langfuse continua com os traces de LLM.** Não mandar chamadas de LLM ao PostHog.

### Configuração
- Backend: novas configurações `posthog_api_key` e `posthog_host`, ao lado das do Langfuse, com as variáveis `POSTHOG_API_KEY` e `POSTHOG_HOST` no `.env.example`, no `docker-compose.yaml` e na tabela de variáveis do guia de deploy. Sem chave, nada é enviado.
- Frontend: a chave do projeto é lida no servidor do Next na hora da execução e passada para o cliente pelo layout raiz. **Não usar `NEXT_PUBLIC_*`**, porque o guia de deploy proíbe variáveis de build. A mesma variável `POSTHOG_API_KEY` serve aos dois serviços. A chave de projeto do PostHog é pública por natureza, e não há problema em ela chegar ao navegador.
- O navegador fala com o PostHog por um **caminho do próprio domínio** (por exemplo `/ingest/*`), repassado pelos `rewrites` do Next para o host de ingestão EU e para o host dos estáticos. Esse repasse precisa funcionar também fora do Docker sempre que houver chave. Hoje os `rewrites` só existem quando `API_INTERNA_URL` está definida, e isso muda. A senha de acesso do `proxy` já cobre esse caminho, e o navegador reenvia as credenciais sozinho porque a origem é a mesma.

### Backend: módulo de telemetria
- Um módulo novo, **`telemetria`**, no mesmo molde do `tracing`: cliente criado sob demanda, sem efeito quando não há chave, e toda falha do SDK vira um `warning` no log, nunca uma exceção para quem chamou. Interface:
  - `evento(nome, distinct_id, propriedades)`
  - `erro(exc, distinct_id, contexto)`
  - Envio assíncrono (fila do próprio SDK) e `flush` no encerramento do `lifespan`.
- Dentro de `sem_rastro()`, `telemetria` também não envia nada. A prévia continua sem rastro.
- **`distinct_id`:** o cliente da API no frontend manda, em todas as chamadas, um cabeçalho com o `distinct_id` do PostHog (por exemplo `X-Telemetria-Id`). O backend lê esse cabeçalho numa dependência. Sem cabeçalho, usa `"anonimo"`. O `build_id` vai como propriedade sempre que existir.
- **Erros:** um handler global de exceção no FastAPI chama `telemetria.erro` com a rota, o método e o `build_id`, e depois devolve o 500 de sempre. `HTTPException` com status abaixo de 500 não é erro. As falhas de serviços externos que hoje são engolidas também chamam `telemetria.erro`, com `servico` (`serper`, `loja`, `llm`) e o componente ou modelo envolvido:
  - falha do Serper ou da resolução de link de loja na pesquisa de preço;
  - todos os fallbacks de LLM esgotados.

### Eventos do backend (nomes fixos, em snake_case)

| Evento | Quando | Propriedades principais |
|---|---|---|
| `build_criada` | `POST /builds` | modo, orcamento, resolucao, fps_alvo, jogos |
| `agente_concluido` | fim de `POST /builds/{id}/agente` | convergiu, tentativas, custo_estimado, perfil, duracao_ms, qtd_avisos |
| `proposta_aplicada` | `POST /builds/{id}/aplicar` | qtd_itens |
| `peca_trocada` | `POST /builds/{id}/trocar` | tipo, de, para |
| `achado_ignorado` | ignorar achado | agente, severidade |
| `importacao_feita` | importar texto | reconhecidos, nao_reconhecidos |
| `build_exportada` | exportar xlsx | override, qtd_bloqueantes |
| `oferta_clicada` | `GET /ofertas/ir` | componente_id, tipo, loja, preco |
| `build_compartilhada` | criar token | — |
| `alerta_criado` | `POST /alertas` | componente_id, preco_alvo |
| `cota_serper_baixa` | quando o restante do dia cai abaixo de 10% | usados, limite |

O `oferta_clicada` fica no backend porque a rota é um redirecionamento: no navegador o evento se perderia com a troca de página.

### Frontend
- Um provider cliente no layout raiz inicializa o `posthog-js` só quando recebe a chave. Configuração:
  - `api_host` no caminho do próprio domínio;
  - pageview capturado automaticamente;
  - captura automática de cliques;
  - captura de exceções ligada;
  - Web Vitals ligadas;
  - gravação de sessão com **todos os campos mascarados** e **canvas desligado**.
- O cliente da API anexa o cabeçalho de `distinct_id` em toda chamada.
- **Eventos próprios no frontend:**
  - `etapa_aberta` (etapa)
  - `previa_troca_aberta` (tipo, de, para)
  - `cena_3d_aberta`
  - `cena_3d_desempenho` (fps_medio, fps_p5, tempo_primeiro_quadro_ms, gpu_renderer, largura_tela, duracao_s), enviado uma vez ao sair da aba 3D ou da página
  - `link_compartilhado_aberto`
- O que já é evento no backend não se repete no front.
- **Desempenho do 3D:** medido dentro do `Canvas` do react-three-fiber, contando quadros por um laço de quadro e sem estado React a cada quadro, para não custar desempenho. A GPU vem do `WEBGL_debug_renderer_info` quando disponível.
- **Erros de React:** um error boundary em volta da cena 3D e da página manda a exceção com a etapa atual.
- **Privacidade:**
  - O CEP nunca vai como propriedade. No máximo, um booleano "informou CEP".
  - Nada digitado é enviado.
  - O usuário segue anônimo, sem `identify`, já que não há login (`usuario="demo"`).

### Monitor de uptime
- Serviço externo com plano grátis (BetterStack Uptime ou equivalente), configurado no painel do serviço, sem código no repositório. Dois monitores a cada 1 minuto, os dois enviando o cabeçalho `Authorization: Basic`, porque a senha de acesso cobre tudo:
  - `GET /`, que deve responder 200;
  - `GET /backend/saude`, que deve responder 200 com `"ok": true`.
- Alertas por e-mail ou Telegram para a equipe. O passo a passo entra no guia de deploy.

## Testing Decisions

- **O que é um bom teste aqui:** um teste que olha só o comportamento externo, isto é, quais eventos saem, com que nome e com quais propriedades, a partir de uma ação real (uma chamada HTTP ou uma interação na página). Não testa como o SDK é chamado por dentro.
- **Backend, pela API:** testes com o `TestClient` sobre as rotas, trocando o cliente do PostHog no módulo `telemetria` por um cliente falso que só guarda os eventos, do mesmo jeito que o teste do `tracing` troca o cliente do Langfuse. Casos:
  - cada rota da tabela gera o evento certo com as propriedades esperadas;
  - sem chave, nada é enviado;
  - dentro da prévia, nada é enviado;
  - uma exceção numa rota gera `erro` e devolve 500;
  - um `HTTPException` 4xx não gera erro;
  - o cliente PostHog lançando exceção não quebra a rota;
  - o cabeçalho de `distinct_id` chega ao evento.
  - Referência: o teste do `tracing` e os testes de API do backend.
- **Frontend, pelo Playwright:** os testes interceptam o caminho de ingestão (`/ingest/**`), respondem 200 sem deixar nada sair da máquina e decodificam o corpo (o `posthog-js` comprime em gzip) para conferir os eventos. O servidor de teste roda com uma chave falsa, para o SDK ligar. Casos:
  - abrir o site gera pageview;
  - navegar pelas etapas gera `etapa_aberta`;
  - abrir e sair do 3D gera `cena_3d_aberta` e `cena_3d_desempenho` com campos numéricos;
  - as chamadas à API levam o cabeçalho de `distinct_id`;
  - sem chave, nenhuma requisição vai para `/ingest`.
  - Referência: os helpers de e2e que já criam uma build fixa e abrem a cena, e o padrão de esperar o canvas.
- O monitor de uptime não tem teste automatizado: é configuração de um serviço externo. A verificação é manual, derrubando a `api` uma vez depois de configurar.

## Out of Scope

- Grafana, Loki e Prometheus, ou qualquer stack de logs e métricas no servidor. `docker logs` com rotação e os gráficos do painel do provedor bastam enquanto houver um VPS só.
- OpenTelemetry e tracing distribuído.
- Traces e custos de LLM no PostHog. Ficam no Langfuse.
- Gravação do canvas 3D na gravação de sessão.
- Feature flags, experimentos A/B e pesquisas do PostHog.
- `identify` e propriedades de pessoa. Esperam um login de verdade.
- Banner de consentimento completo com gestão de preferências. Veja as notas.
- Persistir alertas de preço. É assunto da história 15, não desta spec.

## Further Notes

- **LGPD e consentimento:** com dados mascarados, sem `identify` e sem CEP, o risco é baixo, mas o PostHog grava cookie e `localStorage`. Enquanto o site estiver atrás da senha de acesso, com público restrito, um aviso curto no rodapé basta. Antes de abrir o site ao público, vale decidir entre um banner de consentimento e o modo sem cookies do PostHog (`persistence: "memory"`).
- **Volume:** o plano grátis do PostHog (1 milhão de eventos e 5 mil gravações por mês) sobra para o tráfego atual.
- **Cota do Serper:** o evento `cota_serper_baixa` complementa o `/precos/consumo` que já existe. Não substitui o endpoint.

# Tela no Gabinete — issue #44

Na aba **3D**, abra **Tela no gabinete · personalização visual**. Escolha uma miniatura, envie um arquivo ou informe um link direto ou uma página do Tenor. A miniatura escolhida fica destacada com borda e marca de seleção, também identificada por `aria-pressed`. O painel aparece dentro do gabinete, visível pela lateral. Use **Exibir tela no gabinete** para ocultar sem apagar; **Remover mídia** exclui a personalização salva. GIFs oferecem pausa/reprodução; com movimento reduzido começam pausados.

A tela é decorativa: não é um componente físico, não muda preço, ficha, colisões ou compatibilidade. Sua posição é relativa ao gabinete e acompanha o chassi, inclusive nas vistas explodidas. A moldura não é uma subpeça física removível.

## Mídias e limites

- PNG, JPEG, WebP e GIF, até 8 MB e 2048 × 2048 pixels.
- Ajuste contain em painel 16:9: imagem inteira, com barras quando necessário. Textura sRGB sem tone mapping.
- GIFs: até 240 quadros, limitados também por 32 Mi pixels efetivamente retidos no cache e 80 Mi pixels de trabalho de decodificação. A resolução do cache diminui proporcionalmente quando necessário, preservando quantidade de quadros, proporção e duração. As barras fixas do painel não são copiadas para cada quadro. Até 145 quadros de 640 × 360 cabem sem redução de resolução; uma imagem quadrada usa 360 × 360 e comporta os 180 quadros da construção sem redução. A baleia, com 240 quadros, usa cache de 528 × 264 e continua exibida no painel com proporção preservada. Quadros compostos em canvas, transparência e disposal 2/3; reprodução em loop, pausa sem reiniciar. A tela usa canvas 640 × 360 para limitar custo de GPU.
- Links: arquivos http/https diretos e páginas HTTPS de GIFs do Tenor, sem credenciais, com timeout de 15 s e validação de MIME/assinatura. Outros sites devem fornecer arquivo direto e permitir CORS; se bloquearem, use o upload. SVG e páginas HTML de outros provedores não são aceitos.
- Tenor: o resolvedor `/api/midia/tenor` lê o post pedido, escolhe a maior versão GIF anunciada que caiba em 8 MB e devolve os bytes pela mesma origem. Isso permite colar a página compartilhada e evita o bloqueio de CORS do navegador. Pode haver redução de resolução/fps conforme as variantes fornecidas pelo Tenor; não há conversão para imagem estática. O blob final fica salvo no navegador.
- Galeria: padrões geométricos originais dedicados a CC0 e animação do logo TAIL fornecido pelo usuário. A marca e a animação derivada não são CC0; os créditos distinguem os dois grupos. Origem, autor e licença constam do manifesto `frontend/src/lib/galeria-tela.ts` e de `frontend/public/tela-gabinete/LICENCA.md`. Para ampliar, acrescente arquivos e entradas no manifesto. Script de regeneração usa Pillow apenas no desenvolvimento.

## Persistência

Mídia e configuração ficam juntas no IndexedDB, por id de build, somente neste navegador/origem. Links são baixados uma vez e seu blob é salvo; restaurar não requer o site externo. As gravações são serializadas e a restauração termina antes de habilitar os controles. Quota excedida, armazenamento indisponível e dados corrompidos produzem aviso sem impedir uso temporário. O identificador da miniatura selecionada também é salvo. Registros anteriores continuam compatíveis: o destaque é recuperado pelo título quando não existe identificador. Upload, link e imagem inicial removem o destaque da galeria somente após sucesso; um erro preserva a mídia e a seleção anterior. Ocultar a tela mantém a escolha. Aguarde o fim de “Salvando personalização…” antes de sair. Limpar os dados do navegador remove a personalização.

Não há upload para o backend, sincronização entre dispositivos ou inclusão da mídia em builds compartilhadas.

## Organização

- `tela-gabinete.ts`: geometria, limites e ajuste contain.
- `TelaGabinete3D.tsx`: moldura, textura e acompanhamento do gabinete.
- `ControlesTelaGabinete.tsx` / CSS module: interface acessível e responsiva.
- `useTelaGabinete.ts`: carregamento, cancelamento, seleção e restauração.
- `midia-tela.ts`: validação, download, decodificação estática e GIF.
- `persistencia-tela.ts`: IndexedDB, registro versionado, seleção da galeria e mensagens de falha.
- `link-tenor.ts`, `tenor-servidor.ts` e `app/api/midia/tenor/route.ts`: identificação do provedor e resolução/download restritos pelo servidor Next.js.
- `Cena3D.tsx` e `page.tsx`: integração e id da build.

Sem object URLs: uploads usam createImageBitmap, fechado em finally. Texturas são descartadas no cleanup e materiais/geometrias declarativos seguem o ciclo do React Three Fiber. Ao trocar ou remover mídia, respostas antigas são ignoradas. A prévia só mantém um loop de desenho quando aberta e animando.

## Validação

Dentro de `frontend/`:

```sh
pnpm typecheck
pnpm test
pnpm exec playwright test e2e/tela-gabinete.spec.ts e2e/cena.spec.ts
pnpm build
# Teste opcional da URL real enviada (requer rede externa):
TENOR_REAL=1 pnpm exec playwright test e2e/tenor-real.spec.ts
```

Os testes de navegador usam a API seed local, conforme `playwright.config.ts`. A configuração existente espera `uv` no PATH; sem ele, inicie a API Python 3.11+ manualmente em localhost:8000 e o teste reutilizará o processo. Não precisa de chaves de serviço externo. Chromium pode ser instalado com `pnpm exec playwright install chromium`.

Cobertura: galeria PNG/GIF, upload PNG/JPEG/WebP/GIF, animação e pausa por pixels, link, restauração sem download, isolamento de builds, remoção persistida, resposta atrasada, erro de formato/dimensões, quota, armazenamento bloqueado, corrupção, teclado, movimento reduzido e layout a 390 px. Capturas de montada, explodida, gabinete aberto e celular ficam em `frontend/test-results/` (ignorado pelo Git).

Validação em Chromium desktop e viewport móvel emulado; Safari e dispositivo físico não foram verificados.

## Sugestão de PR

**Título:** feat: tela personalizável no gabinete 3D (#44)

Adiciona painel decorativo ao gabinete com dez opções de galeria (padrões CC0, marca TAIL e baleia), upload de imagens/GIFs, arquivos por link e páginas do Tenor. A mídia escolhida fica destacada e sua seleção é restaurada por build. Preserva proporção, permite pausar animações e salva mídia/configuração por build no IndexedDB. Downloads, formatos e dimensões são validados; falhas de mídia/armazenamento não interrompem a montagem. A tela acompanha as vistas montada e explodida, com controles acessíveis e responsivos.

Validação: typecheck, testes unitários, testes de navegador da tela e regressão da cena, revisão visual desktop/celular e build de produção. Sem armazenamento no servidor ou compartilhamento da personalização.

Closes #44.

## Animação TAIL

Na galeria, escolha **TAIL (GIF)**: logo original em ciano/azul, flutuação suave entre duas placas inclinadas e brilho discreto, inspirado na primeira seção de https://tail-tech.com/. Loop de 6,4 s, 80 quadros a 640 × 360. Respeita pausa e movimento reduzido pelos mesmos controles dos demais GIFs.

Regenerar: `node docs/issue-44/gerar-tail.mjs` na raiz (Playwright do frontend e Python/Pillow). O PNG de entrada permanece inalterado; o desenho vetorial e o movimento estão em `tail-animacao.html`. Créditos da marca em `frontend/public/tela-gabinete/LICENCA.md`.

## Galeria padrão: dez opções

Além de TAIL (GIF), Órbita, Faixas e Pulso (GIF), estão disponíveis por miniatura: **TAIL — Construção (GIF)**, **TAIL — Coração (GIF)**, **TAIL — RGB (GIF)**, **TAIL — Energia (GIF)** e **TAIL — Asas (GIF)**. Os GIFs transparentes de 512 × 512 foram incluídos em `frontend/public/tela-gabinete/` com miniaturas estáticas. Escolher um deles usa os mesmos controles, pausa e persistência por build. A galeria é padrão para todas as builds; a seleção salva de cada build continua sendo restaurada.

### Baleia (GIF)

A baleia naturalista em gravura/aquarela está disponível na galeria padrão, com miniatura e os mesmos controles de reprodução, pausa e persistência por build. O GIF público é uma cópia sem alterações de `artifacts/baleia/baleia_nadando.gif`: 800 × 400, 240 quadros, 8 s e 30 fps médios. A animação infantil anterior não faz parte da galeria. Créditos e origem em `frontend/public/tela-gabinete/LICENCA.md`.

## Resolução de páginas do Tenor

O serviço aceita somente HTTPS e hosts exatos conhecidos: `tenor.com`, `www.tenor.com`, `media.tenor.com`, `media1.tenor.com`, `media2.tenor.com` e `c.tenor.com`. Páginas precisam ter a rota `/view/...-id` (com locale opcional); arquivos de CDN precisam ser GIF. Não há proxy genérico para outros domínios. Cada redirecionamento é validado antes de abrir a conexão, com até quatro redirecionamentos. Não são enviados cookies/credenciais do usuário.

Metadados HTML limitados a 1 MiB; GIF limitado a 8 MiB inclusive durante streaming. Prazo de 15 s compartilhado entre página e download. A variante do post solicitado é escolhida por ID, ignorando recomendações. O tamanho real e o conteúdo são validados mesmo quando os metadados anunciam tamanho incorreto. Não é necessária chave de API. O resolvedor requer execução do servidor Next.js (`pnpm dev` ou `pnpm start`).

Caso real de validação: [GIF do Neymar enviado pelo usuário](https://tenor.com/pt-BR/view/neymar-microwave-edit-neymar-edit-gif-12158801810963356936). No teste, o Tenor anunciava 16.383.089 bytes para o original e 8.594.101 para o médio; ambos superam o limite de 8 MiB. Foi escolhida a variante animada de 935.046 bytes (165 × 183, 61 quadros), disponibilizada pelo próprio Tenor. Reprodução no gabinete, pausa e restauração local sem novo download passaram no teste opt-in. O conteúdo externo não foi incorporado aos assets da galeria nem ao repositório.

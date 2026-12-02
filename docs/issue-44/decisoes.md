# Issue #44 — Tela no Gabinete

## Etapa 1
Painel decorativo 16:9, junto à lateral positiva Z, na região inferior/frontal do gabinete. Tamanho e posição acompanham suas dimensões. A moldura permanece fixa ao chassi ao explodir os painéis; a tela não é hardware nem participa de colisões, preços ou compatibilidade. A aplicação explicita isso nos controles.

Constantes e ajuste contain centralizados em `frontend/src/lib/tela-gabinete.ts`. Imagens verticais recebem barras em vez de serem cortadas. Sem servidor ou compartilhamento de personalização.

## Etapa 2
`TelaGabinete3D` renderiza CanvasTexture em sRGB, sem tone mapping na mídia. A imagem inicial é desenhada localmente. Posição usa a mesma função de animação do gabinete; o chassi acompanha montada/explodida e o tutorial. Ao inspecionar outra peça a tela fica oculta, como o gabinete. Textura é descartada no cleanup; materiais/geometrias declarativos são geridos pelo React Three Fiber.

## Etapa 3
Controles em disclosure acessível na aba 3D, desligados por padrão. Hook de estado separado, preview, ativação e remoção; mensagens de status e erro. Não há requisição nesta etapa: os estados de carregamento/erro serão usados pelo carregador de uploads/links.

## Etapa 4
PNG/JPEG/WebP até 8 MB e 2048 × 2048 pixels. Decodificação real via createImageBitmap, ajuste contain em canvas 640 × 360. Bitmap sempre fechado; não há object URLs a revogar. Troca/remoção cancela a aplicação de resultados antigos e preserva a mídia anterior em caso de erro. Testes cobrem formatos, bytes e dimensões.

## Etapa 5
`gifuct-js` 2.1.2 (MIT) é a única nova dependência direta: decodifica quadros e permite composição correta de patches/disposal 2 e 3 e pausa real na textura, sem depender de ImageDecoder. GIF limitado a 32 Mi pixels decodificados e 145 quadros de saída; decodificação cede a execução entre lotes. Atualização usa o relógio do R3F; movimento reduzido inicia pausado.

Links são baixados diretamente pelo navegador, sem credenciais e sem referrer: somente http/https, timeout 15 s, 8 MB inclusive com streaming sem Content-Length, MIME permitido e assinatura conferida antes de decodificar. CORS não é contornado por proxy: mensagem orienta upload. Mídia anterior é preservada quando o link falha.

Infra local de validação: Python 3.11 em /tmp (o Python padrão era 3.9), API seed e Next dev. Não foi alterada a infraestrutura do projeto.

## Etapa 6
Galeria inicial de três padrões geométricos próprios: Órbita e Faixas (PNG), Pulso (GIF). Manifesto TS inclui arquivo, miniatura estática, origem, licença e autor. Script de geração e dedicação CC0 versionados; sem imagens remotas ou material de terceiros. Para ampliar, basta incluir arquivo e registro no manifesto. Preview animado e textura usam o mesmo canvas.

## Etapa 7
IndexedDB `machine-compose-tela`, store `builds`, chave = id da build. Blob e configuração versionada na mesma transação; links/galeria salvam o conteúdo baixado e não são acessados novamente na restauração. Gravações são serializadas; remoção apaga o registro. Estado de restauração bloqueia controles para evitar sobrescrever a escolha salva. Falhas de quota, acesso bloqueado, registro inválido ou mídia corrompida geram aviso e permitem uso temporário. Não existe camada genérica de configuração no projeto (só helper específico de qualidade), por isso a configuração também está no registro atômico.

## Etapa 8 — resultado
- `pnpm typecheck`: passou em todas as etapas e na revisão final.
- `pnpm test`: 124 testes em 12 arquivos passaram na revisão final.
- `pnpm exec playwright test e2e/tela-gabinete.spec.ts e2e/cena.spec.ts`: 20 cenários verificados. A execução ampla passou 19/20; o último revelou mensagem imprecisa para GIF truncado. Corrigida a validação do cabeçalho, seu teste direcionado passou. Os demais cenários já estavam aprovados e não foram alterados por essa correção.
- Teste existente de desempenho da cena: Apple M5 Pro / ANGLE Metal, 60,2 q/s parada e 60,0 q/s girando.
- `pnpm build`: passou (Next 16.4.6).
- Servidor `pnpm start`: os três testes principais (upload/GIF/link/remoção, galeria e revisão visual desktop/celular) passaram também no build de produção.
- Revisão manual das capturas: montada, build explodida, gabinete aberto e celular 390 px. Corrigida sobreposição de miniaturas causada por altura fixa de `.btn.pequeno`; adicionada asserção de contenção da imagem no botão. Campo URL usa border-box. Sem overflow horizontal.
- Preview só redesenha continuamente se estiver aberto e animando; erros de mídia associados aos campos. Capturas finais ficam no diretório ignorado de resultados Playwright.
- Avisos existentes de depreciação do Three (`THREE.Clock` e CJS) continuam. Safari e celular físico não foram testados. Armazenamento no servidor e personalização em links compartilhados permanecem fora do escopo.

## Checklist de pronto
- [x] Galeria por miniatura, com origem/licença CC0 e manifesto ampliável.
- [x] Link direto de GIF e upload de PNG/JPEG/WebP/GIF exibidos na tela 3D.
- [x] Proporção preservada e textura sRGB.
- [x] Pausa e preferência de movimento reduzido.
- [x] Ativação, remoção, carregamento e erros acessíveis.
- [x] Persistência por build e restauração de mídia/configuração.
- [x] Falhas de quota, dados corrompidos e armazenamento bloqueado sem quebra da aplicação.
- [x] Vistas montada/explodida revisadas e regressão de cena aprovada.
- [x] Typecheck, testes pertinentes e build de produção aprovados.

## Complemento — animação do logo TAIL
Pedido do usuário: usar o PNG anexado e a animação da primeira seção de https://tail-tech.com/ como referência. Foi criada uma animação própria em Canvas, com duas placas vetoriais inclinadas, flutuação e brilho ciano. O PNG de entrada foi preservado. Loop de 6,4 s / 80 quadros / 640 × 360, aproximadamente 2,9 MB, dentro dos limites de mídia da tela.

Adicionado TAIL (GIF) ao manifesto. O pedido explícito de uso da marca neste projeto substitui a restrição anterior de usar somente mídia CC0 para este item; a marca e o derivado não foram rotulados como CC0. Origem e créditos constam em LICENCA.md e no manifesto. Script e HTML de geração versionados, sem novas dependências de runtime.

Validação: typecheck; 11 testes direcionados de geometria, mídia e persistência; dois testes de navegador (layout/vistas e logo TAIL com animação, pausa e restauração); build de produção. Todos passaram. Captura do gabinete revisada com o logo na tela.

## Complemento — cinco GIFs na galeria padrão
Adicionados os cinco GIFs transparentes de `artifacts/tail-gifs/` ao diretório público, com miniaturas estáticas e entradas no manifesto: TAIL — Construção, Coração, RGB, Energia e Asas. A galeria passa a ter nove opções, incluindo TAIL (GIF), Órbita, Faixas e Pulso (GIF). A escolha salva por build continua sendo restaurada.

O GIF de construção tem 180 quadros, acima do limite anterior de 145. O cache agora retém apenas o retângulo ocupado pela imagem, sem duplicar as barras fixas de cada quadro. O orçamento de cache permanece em 32 Mi pixels (32 Mi × 4 bytes de ImageData); o GIF quadrado usa 360 × 360 por quadro e comporta 180 quadros dentro dele. Limite absoluto de 240 quadros e orçamento separado de 48 Mi pixels de patches processados (descartados após compor cada quadro). GIFs 16:9 ocupando o painel inteiro continuam limitados a 145 quadros. Erros mostram o limite calculado por proporção.

Validação: `pnpm typecheck`, 126 testes unitários, 14 testes Playwright da tela e `pnpm build` passaram. O novo teste verifica as nove opções, reprodução e pausa dos cinco GIFs, barras preservadas e restauração da construção de 180 quadros. Captura da galeria revisada em desktop; teste existente também revisa layout a 390 px.

## Complemento — baleia na galeria padrão
Incluída somente a baleia naturalista aprovada (gravura/aquarela), com GIF original 800 × 400 e miniatura. A galeria tem dez itens. O registro de origem diferencia arte criada para o projeto dos padrões CC0 e da marca TAIL.

Para os 240 quadros da baleia, o cache reduz proporcionalmente a resolução para 528 × 264, preservando todos os quadros, a proporção e a duração, dentro do orçamento anterior de 32 Mi pixels de ImageData. Patches são processados e descartados individualmente, com limite separado de 80 Mi pixels de trabalho. O arquivo original permanece inalterado.

Durante a validação, uma resposta do efeito inicial cancelado pelo StrictMode podia substituir a build já escolhida. Adicionado cleanup para ignorar essa resposta, com teste que atrasa o primeiro carregamento de builds.

Verificação: typecheck, 129 testes unitários, 16 testes de navegador e build de produção aprovados. Reprodução, pausa e restauração da baleia conferidas, além da galeria, upload, link direto, quota e troca de builds.

## Refinamento — destaque da mídia escolhida
Miniaturas recebem borda, fundo e marca visual quando selecionadas, com `aria-pressed` e foco de teclado distinto. O ID opcional da galeria é salvo no mesmo registro IndexedDB v1, sem migração destrutiva. Registros antigos são reconhecidos pelo título. Upload/link/imagem inicial removem a seleção após sucesso; erros não trocam a mídia nem o destaque. Ocultar a tela preserva a seleção.

## Correção — link de página do Tenor
O exemplo fornecido era uma página HTML e o GIF original excedia 8 MiB, por isso o carregamento direto não funcionava. Adicionado resolvedor Next.js com lista fechada de hosts HTTPS e validação de cada redirect; lê metadados do post exato e seleciona a maior versão GIF compatível com o limite. O caso real usa a variante de 935.046 bytes do mesmo GIF. Demais hosts continuam com download direto via navegador, sujeito a CORS; não foi criado proxy arbitrário. Sem dependências novas, chave de API ou relaxamento do limite de uploads.

Verificações finais: typecheck e 145 testes unitários (incluindo HTML, variantes, limite de bytes, timeout, cancelamento, domínios forjados e redirects para rede interna); 20 testes de navegador da tela; um teste real do link enviado, opt-in por TENOR_REAL=1; build de produção com a rota dinâmica aprovada. Seleção revisada visualmente em desktop e layout a 390 px coberto pelo teste existente.

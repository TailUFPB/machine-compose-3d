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

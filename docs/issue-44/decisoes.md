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

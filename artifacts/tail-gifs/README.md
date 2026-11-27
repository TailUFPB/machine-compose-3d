# TAIL — cinco GIFs animados

Logo redesenhado em geometria vetorial a partir do PNG fornecido: 28 nós quadrados e 59 conexões. Alturas dos pares foram normalizadas para simetria bilateral; o símbolo, suas proporções e a rede foram preservados. Gradiente de #1CE0FF no topo a #2457F0 na base. A marca permanece da TAIL/UFPB; nenhuma dedicação CC0 ou licença pública da marca foi presumida.

## Arquivos principais — transparentes

Todos em 512 × 512, loop infinito, 30 fps médios, paleta global de 255 cores com difusão de erro Floyd–Steinberg para suavizar o gradiente. Todos abaixo de 3 MB decimais.

| Arquivo | Duração | Frames | Peso |
|---|---:|---:|---:|
| `logo_01_construcao.gif` | 6 s | 180 | 0.85 MB |
| `logo_02_coracao.gif` | 1.2 s | 36 | 0.33 MB |
| `logo_03_rgb.gif` | 4 s | 120 | 1.05 MB |
| `logo_04_pulso.gif` | 4 s | 120 | 1.26 MB |
| `logo_05_asas.gif` | 3.2 s | 96 | 0.82 MB |

Há cópias com os mesmos nomes em `fundo_branco/`, com fundo branco puro (#FFFFFF). O maior arquivo branco ficou abaixo de 1,85 MB.

**Transparência e bordas:** o GIF suporta somente alfa binário. Os GIFs transparentes não têm retângulo branco, mas não podem manter a suavidade de alfa fracionário nas bordas. As alternativas brancas preservam o contorno antialias e o halo suave. O SVG e todos os frames PNG RGBA preservam a transparência completa. Rasterização vetorial em 3× antes da redução a 512 × 512.

**Cadência:** GIF mede atrasos em centésimos de segundo. Foram usados atrasos de 30/40 ms que somam exatamente a duração solicitada: média de 30 fps e, durante cada quadro, equivalente entre 25 e 33,3 fps. Todos os frames foram mantidos, inclusive nas pausas; não há fusão de quadros repetidos pelo encoder.

## Movimentos

1. **Construção e Desconstrução — 6 s:** 2,6 s para construir da base às pontas, 0,5 s completa, 2,6 s pelo caminho inverso e 0,3 s na base. Distância percorrida calculada através do grafo da rede; easing smoothstep nos traços e nós. Simetria nas duas asas.
2. **Coração Pulsante — 1,2 s:** dois picos de escala, aproximadamente 112% e 106%, seguidos de repouso. Brilho aumenta nos picos, mantendo o centro e margens livres.
3. **RGB Cíclico — 4 s:** rotação de matiz ao longo de 360°, com defasagem entre topo e base. Primeiro e último frames codificados são idênticos.
4. **Pulso de Energia — 4 s:** luz atravessa cada conexão desde o nó inferior e se divide pelas asas. O resto da rede usa tons mais suaves. A versão branca e os PNGs mantêm o halo luminoso suave.
5. **Bater de Asas — 3,2 s:** rotação até ±8° em torno da região central, flutuação vertical de 3,5 px e atraso gradual de fase nos nós distantes do tronco.

## Prévias e fontes

- `preview.html`: os cinco GIFs reais animando lado a lado, em ciclos independentes. Abra em um navegador ou sirva a pasta com `python3 -m http.server 8766`.
- `contact_sheet.png`: prancha estática dos cinco movimentos, lado a lado.
- `logo_vetorizado.svg`: logo vetorizado com grupos `nos` e `conexoes`, elementos com IDs individuais e gradiente editável. Máscara preserva o centro vazado dos nós.
- `frames_png.zip`: 552 frames RGBA, separados em cinco pastas com os nomes dos GIFs. Cada arquivo PNG é 512 × 512. Índice do frame / 30 dá o instante em segundos.
- `source/generate.py`: fonte dos cinco movimentos. Função `render(kind, t, frame, count)` seleciona construção=0, coração=1, RGB=2, pulso=3, asas=4.
- `source/logo-geometry.json`: posições dos nós, conexões e medidas; esta é a fonte geométrica compartilhada entre SVG e render.
- `source/trace_reference.py`: extração da geometria do PNG original transparente, usando os centros vazados e a continuidade dos traços. Opcional; a geometria já vem pronta.
- `source/validate.py`: verificação de todos os GIFs, frames e invariantes da animação.
- `verificacao.json` e `quality-checks.json`: métricas e resultados da validação.

## Ferramentas e reprodução

Python, Pillow 11.3.0 (paleta, PNG, GIF/LZW e ZIP), NumPy 2.0.2 (geometria/cor) e OpenCV 5.0.0 no ambiente de geração (desenho vetorial e redução supersampled). Playwright/Chromium usado apenas para conferir a prévia no navegador. Nenhuma geração por IA foi usada para redesenhar a marca.

```sh
python3 -m venv .venv
.venv/bin/pip install -r source/requirements.txt
.venv/bin/python source/generate.py
.venv/bin/python source/validate.py
```

Para gerar um movimento: `python source/generate.py --only 3` (números de 1 a 5). Para recodificar a partir dos PNGs já existentes: `python source/generate.py --encode-only`. Antes disso, extraia `frames_png.zip` na pasta da entrega, preservando a pasta `frames/`.

A validação conferiu todos os 552 frames: dimensões, margens sem recorte, transparência/disposal, atrasos, tamanho, loop, simetria, reversão da construção, dois picos de escala e igualdade do primeiro/último frame RGB. Os cinco GIFs também foram vistos animando no navegador.

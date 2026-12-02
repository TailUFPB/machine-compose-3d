# Baleia nadando — gravura e aquarela

Esta entrega substitui integralmente a baleia infantil anterior. O desenho antigo, seu SVG e os frames correspondentes foram descartados.

Nova jubarte inspirada na referência fornecida pelo usuário: anatomia alongada, azul-marinho, linhas finas de gravura, pequenas manchas claras, ventre estriado em marfim e nadadeiras longas. O oceano tem cores dessaturadas, leve textura de aquarela, raios suaves e bolhas discretas. A baleia nada para a direita, com ondulação de baixa amplitude, atraso na cauda, flexão das nadadeiras e flutuação vertical de 15 px.

## GIF final

- Arquivo: `baleia_nadando.gif`.
- 800 × 400, 240 frames, 8 segundos, loop infinito.
- 30 fps médios; atrasos de 30/40 ms devido à precisão em centésimos de segundo do GIF (equivalente instantâneo de 25–33,3 fps).
- Paleta global de 255 cores, dithering ordenado leve e estacionário; gravação por diferenças para reduzir o peso sem eliminar frames.
- Peso: 2.73 MB, abaixo de 4 MB.
- Fundo oceânico opaco. A baleia da fonte é PNG RGBA transparente, com alfa preservado.

## Fontes e reprodução

A ilustração foi criada com a ferramenta **imagegen integrada**, usando a imagem enviada como referência de estilo e anatomia, em nova composição horizontal. O prompt completo está em `source/imagegen-prompt.txt`. A imagem gerada foi copiada para `source/baleia_gravura.png` sem alterações. Não foi usada a CLI nem é necessária uma chave de API para renderizar novamente a animação.

Esta versão preserva a textura de gravura/aquarela em PNG; ela não é apresentada como uma vetorização SVG. O movimento usa uma malha contínua com deformações distintas para corpo, região caudal e nadadeiras, mantendo os detalhes da ilustração.

Arquivos:

- `preview.html`: abrir em um navegador para ver o GIF em loop.
- `source/baleia_gravura.png`: ilustração nova, com fundo transparente.
- `source/generate.py`: animação, cenário, rig, composição, paleta e encoder GIF.
- `source/validate.py`: verificação da entrega.
- `source/imagegen-prompt.txt`: prompt final usado no modo integrado.
- `frames_png.zip`: 240 frames PNG RGB de 800 × 400; índice / 30 informa o tempo em segundos.
- `preview.png`: frame original em cores completas.
- `preview_gif.png`: frame extraído do GIF final para conferir a paleta.
- `verificacao.json`: métricas e resultados da validação.

Ferramentas: imagegen integrado (ilustração), Python, Pillow 11.3.0, NumPy 2.0.2 e OpenCV 5.0.0 no ambiente de geração. Playwright/Chromium usado para conferir a reprodução no navegador.

```sh
python3 -m venv .venv
.venv/bin/pip install -r source/requirements.txt
.venv/bin/python source/generate.py
.venv/bin/python source/validate.py
```

`--preview` gera apenas um frame central. Para recodificar sem renderizar de novo, extraia `frames_png.zip` nesta pasta e use `source/generate.py --encode-only`.

## Verificação

Todos os 240 frames codificados foram comparados com os frames completos quantizados: composição por diferenças correta, fundo opaco, duração exata e nenhum frame descartado. O animal permanece dentro das margens verticais e sai completamente pela direita antes do reinício pela esquerda. O cenário em t=0 e t=8 é idêntico; a diferença entre o último frame amostrado e o primeiro é compatível com o movimento normal das bolhas. Integridade dos frames ZIP conferida. Reprodução e deslocamento também foram conferidos no Chromium.

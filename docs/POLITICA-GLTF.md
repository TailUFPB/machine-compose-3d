# Política de Modelos GLTF / GLB por Perfil Visual

Este documento define os critérios técnicos, jurídicos e de revisão humana para inclusão opcional de arquivos `.glb` na visualização 3D do projeto.

## 1. Escopo por Perfil (Nunca por SKU)

- Modelos `.glb` pertencem exclusivamente a um **perfil visual** de marca/linha ou arquitetura em `backend/app/perfis_visuais.json` (por exemplo, `nvidia/founders-edition`, `noctua/nh-d15`).
- É proibido adicionar ativos `.glb` específicos por SKU individual (`rtx-4070-tuf`, etc.).
- O renderizador procedural (`Peca3D.tsx`) continua obrigatório como base e fallback imediato:
  - enquanto o `.glb` carrega (`<Suspense>`);
  - em caso de falha de rede ou arquivo inválido (`ErrorBoundary`);
  - ao acionar a vista explodida da peça ou da build, ou o passo a passo, pois as camadas internas vêm do modelo procedural.

## 2. Invariante de Conflitos Físicos

- O arquivo `.glb` é estritamente decorativo.
- Todos os cálculos de folga e compatibilidade física (`backend/app/folgas.py`, `backend/app/compat/regras.py` e `regioesDeConflito` em `frontend/src/lib/cena.ts`) utilizam **exclusivamente** `specs.dimensoes` da ficha técnica.
- Em tempo de execução, `PecaGLTF.tsx` e `normalizarCaixaGLTF` (`frontend/src/lib/gltf.ts`) calculam o `Box3` do `.glb` carregado e aplicam escala e centralização para que a malha ocupe exatamente o envelope `specs.dimensoes` em milímetros.

## 3. Orçamento, Compressão e Texturas

- **Formato:** `.glb` binário (glTF 2.0) hospedado localmente em `frontend/public/modelos/`.
- **Tamanho máximo:** `<= 2 MB` (`2_097_152` bytes), validado pelo backend em `backend/app/perfis.py`.
- **Compressão Draco:** aplicar compressão Draco via `gltf-transform` antes de versionar o ativo:
  ```bash
  npx @gltf-transform/cli optimize entrada.glb saida.glb --compress draco --texture-compress webp --texture-size 1024
  ```
- **Decodificação local (sem CDN externo):** o frontend utiliza exclusivamente os decodificadores Draco servidos localmente em `frontend/public/draco/` (`/draco/`), sem requisições a domínios externos.
- **Texturas:** resolução máxima de `1024 × 1024 px` (preferencialmente WebP); evitar mapas desnecessários quando cores/acabamentos PBR já bastam.

## 4. Orientação de Eixos e Pivô

Antes de exportar no Blender ou no `gltf-transform`, alinhar a geometria ao referencial dos geradores procedurais:

- **Pivô:** centralizado na origem `[0, 0, 0]` do bounding box da peça.
- **Eixos locais (componentes padrão):**
  - `+X`: traseira / bracket (lado das saídas da GPU e painel traseiro da placa-mãe/gabinete);
  - `+Y`: topo / backplate;
  - `+Z`: lateral voltada para o vidro do gabinete.
- **Malha limpa:** sem câmeras, luzes ou objetos auxiliares extras dentro da cena glTF.

## 5. Licenças Aceitas e Metadados Obrigatórios

Somente são aceitos modelos sob licenças permissivas e compatíveis com redistribuição e atribuição:

- **CC0** (`CC0-1.0`)
- **CC-BY** (`CC-BY-4.0`, com crédito obrigatório)
- **MIT**

Todo perfil que declarar `modelo` em `backend/app/perfis_visuais.json` deve preencher todos os campos obrigatórios (validados por `ModeloGLTF` em `backend/app/perfis.py`):

```json
"modelo": {
  "url": "/modelos/exemplo.glb",
  "licenca": "CC0-1.0",
  "autor": "Nome do Autor ou Fonte",
  "fonte_url": "https://...",
  "tamanho_bytes": 184320,
  "revisado": true
}
```

- `fonte_url` deve ser uma URL `https://` verificável da origem do modelo.
- `DadosPeca` exibe `licenca`, `autor` e o link `fonte_url` sempre que a peça selecionada utilizar um perfil com modelo GLTF.

## 6. Checklist de Revisão Humana

Antes de definir `"revisado": true` no perfil e aprovar o PR:

1. Conferir se o ativo pertence a uma linha/perfil visual e não a um SKU isolado.
2. Verificar licença (`CC0`, `CC-BY` ou `MIT`), autor e URL `https://` original.
3. Confirmar `tamanho_bytes <= 2_097_152`, compressão Draco aplicada e texturas `<= 1024 px`.
4. Validar na cena 3D (com `window.__MC3D_INSPECT__()`) que o `Box3` normalizado corresponde a `specs.dimensoes` dentro de `1 mm` e que os eixos (`+X`, `+Y`, `+Z`) estão orientados corretamente no gabinete.
5. Testar a alternância entre estado montado (GLB), explosão da peça (fallback para `Peca3D`) e erro de carregamento (fallback imediato sem `pageerror`).
6. Confirmar ausência de requisições a CDNs externos (decodificador Draco carregado de `/draco/`).

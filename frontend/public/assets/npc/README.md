# NPC — assets

- `personagem.png`: sprite original com fundo transparente.
- `rig.json`: 14 camadas, recortes, pontos de rotação e hierarquia das partes.
- `index.html`: laboratório de visualização e exportação de cada camada em PNG.

No site, `src/components/NpcRig.tsx` monta as camadas sem alterar a imagem original. Ele pisca sozinho em intervalos irregulares, se protege (olhos fechados, mãos cruzadas na frente) com o mouse em cima e leva um susto ao clique. As animações respeitam a preferência por movimento reduzido; as poses ficam em `globals.css` (`.npc-*`).

Abra `/assets/npc/index.html` com o frontend rodando para testar e exportar as partes.

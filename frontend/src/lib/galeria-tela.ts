export interface ItemGaleria {
  id: string; titulo: string; arquivo: string; miniatura: string;
  origem: string; licenca: "CC0-1.0"; autor: string;
}
const base = "/tela-gabinete/";
export const GALERIA_TELA: readonly ItemGaleria[] = [
  { id: "orbita", titulo: "Órbita", arquivo: `${base}orbita.png`, miniatura: `${base}orbita.png`, origem: "docs/issue-44/gerar-galeria.py", licenca: "CC0-1.0", autor: "Codex/OpenAI" },
  { id: "faixas", titulo: "Faixas", arquivo: `${base}faixas.png`, miniatura: `${base}faixas.png`, origem: "docs/issue-44/gerar-galeria.py", licenca: "CC0-1.0", autor: "Codex/OpenAI" },
  { id: "pulso", titulo: "Pulso (GIF)", arquivo: `${base}pulso.gif`, miniatura: `${base}pulso-miniatura.png`, origem: "docs/issue-44/gerar-galeria.py", licenca: "CC0-1.0", autor: "Codex/OpenAI" },
];

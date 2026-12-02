export interface ItemGaleria {
  id: string; titulo: string; arquivo: string; miniatura: string;
  origem: string; licenca: "CC0-1.0" | "Marca TAIL" | "Criada para o projeto"; autor: string;
}
const base = "/tela-gabinete/";
export const GALERIA_TELA: readonly ItemGaleria[] = [
  { id: "tail", titulo: "TAIL (GIF)", arquivo: `${base}tail-flutuante.gif`, miniatura: `${base}tail-miniatura.png`, origem: "Logo fornecido pelo usuário; referência de movimento: https://tail-tech.com/; render: docs/issue-44/tail-animacao.html", licenca: "Marca TAIL", autor: "TAIL/UFPB (logo); animação criada para o projeto" },
  { id: "tail-01_construcao", titulo: "TAIL — Construção (GIF)", arquivo: `${base}logo_01_construcao.gif`, miniatura: `${base}logo_01_construcao-miniatura.png`, origem: "artifacts/tail-gifs/source/generate.py; logo fornecido pelo usuário", licenca: "Marca TAIL", autor: "TAIL/UFPB (logo); animação criada para o projeto" },
  { id: "tail-02_coracao", titulo: "TAIL — Coração (GIF)", arquivo: `${base}logo_02_coracao.gif`, miniatura: `${base}logo_02_coracao-miniatura.png`, origem: "artifacts/tail-gifs/source/generate.py; logo fornecido pelo usuário", licenca: "Marca TAIL", autor: "TAIL/UFPB (logo); animação criada para o projeto" },
  { id: "tail-03_rgb", titulo: "TAIL — RGB (GIF)", arquivo: `${base}logo_03_rgb.gif`, miniatura: `${base}logo_03_rgb-miniatura.png`, origem: "artifacts/tail-gifs/source/generate.py; logo fornecido pelo usuário", licenca: "Marca TAIL", autor: "TAIL/UFPB (logo); animação criada para o projeto" },
  { id: "tail-04_pulso", titulo: "TAIL — Energia (GIF)", arquivo: `${base}logo_04_pulso.gif`, miniatura: `${base}logo_04_pulso-miniatura.png`, origem: "artifacts/tail-gifs/source/generate.py; logo fornecido pelo usuário", licenca: "Marca TAIL", autor: "TAIL/UFPB (logo); animação criada para o projeto" },
  { id: "tail-05_asas", titulo: "TAIL — Asas (GIF)", arquivo: `${base}logo_05_asas.gif`, miniatura: `${base}logo_05_asas-miniatura.png`, origem: "artifacts/tail-gifs/source/generate.py; logo fornecido pelo usuário", licenca: "Marca TAIL", autor: "TAIL/UFPB (logo); animação criada para o projeto" },
  { id: "baleia", titulo: "Baleia (GIF)", arquivo: `${base}baleia_nadando.gif`, miniatura: `${base}baleia-miniatura.png`, origem: "artifacts/baleia/README.md; ilustração gerada com imagegen a partir da referência do usuário", licenca: "Criada para o projeto", autor: "Ilustração: imagegen; animação: código do projeto" },
  { id: "orbita", titulo: "Órbita", arquivo: `${base}orbita.png`, miniatura: `${base}orbita.png`, origem: "docs/issue-44/gerar-galeria.py", licenca: "CC0-1.0", autor: "Codex/OpenAI" },
  { id: "faixas", titulo: "Faixas", arquivo: `${base}faixas.png`, miniatura: `${base}faixas.png`, origem: "docs/issue-44/gerar-galeria.py", licenca: "CC0-1.0", autor: "Codex/OpenAI" },
  { id: "pulso", titulo: "Pulso (GIF)", arquivo: `${base}pulso.gif`, miniatura: `${base}pulso-miniatura.png`, origem: "docs/issue-44/gerar-galeria.py", licenca: "CC0-1.0", autor: "Codex/OpenAI" },
];

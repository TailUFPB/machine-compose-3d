// Personalização decorativa: não participa da ficha, preço ou compatibilidade.
export const TELA = {
  proporcao: 16 / 9,
  larguraRelativa: 0.38,
  alturaMaximaRelativa: 0.24,
  xRelativo: -0.18,
  yRelativo: -0.30,
  zRelativo: 0.38,
  molduraRelativa: 0.025,
  profundidadeRelativa: 0.025,
  corMoldura: "#111827",
  fundo: "#071321",
  maxBytes: 8 * 1024 * 1024,
  maxDimensao: 2048,
  texturaLargura: 640,
  texturaAltura: 360,
  maxPixelsAnimados: 32 * 1024 * 1024, // área efetivamente retida no cache
  maxPixelsDecodificados: 48 * 1024 * 1024, // trabalho de decodificação; patches não ficam retidos
  maxQuadrosAnimados: 240,
  timeoutMs: 15000,
} as const;

export function geometriaTela(tam: readonly number[]) {
  const largura = Math.min(tam[0] * TELA.larguraRelativa, tam[1] * TELA.alturaMaximaRelativa * TELA.proporcao);
  return {
    largura, altura: largura / TELA.proporcao,
    moldura: largura * TELA.molduraRelativa,
    profundidade: largura * TELA.profundidadeRelativa,
    pos: [tam[0] * TELA.xRelativo, tam[1] * TELA.yRelativo, tam[2] * TELA.zRelativo] as [number, number, number],
  };
}

/** Contain: preserva a proporção e deixa barras no espaço restante. */
export function ajustarImagem(w: number, h: number, largura: number, altura: number) {
  const k = Math.min(largura / w, altura / h);
  return { x: (largura - w * k) / 2, y: (altura - h * k) / 2, largura: w * k, altura: h * k };
}

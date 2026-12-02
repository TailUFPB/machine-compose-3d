import { describe, expect, it } from "vitest";
import { ajustarImagem, geometriaTela, TELA } from "./tela-gabinete";

describe("tela decorativa", () => {
  it("cabe em gabinetes de tamanhos diferentes", () => {
    for (const tam of [[450, 460, 230], [300, 280, 160], [600, 650, 300]]) {
      const g = geometriaTela(tam);
      expect(g.largura / g.altura).toBeCloseTo(TELA.proporcao);
      expect(Math.abs(g.pos[0]) + g.largura / 2 + g.moldura).toBeLessThan(tam[0] / 2);
      expect(Math.abs(g.pos[1]) + g.altura / 2 + g.moldura).toBeLessThan(tam[1] / 2);
      expect(g.pos[2] + g.profundidade).toBeLessThan(tam[2] / 2);
    }
  });
  it("preserva retratos e paisagens sem cortar ou distorcer", () => {
    expect(ajustarImagem(100, 200, 160, 90)).toEqual({ x: 57.5, y: 0, largura: 45, altura: 90 });
    expect(ajustarImagem(400, 100, 160, 90)).toEqual({ x: 0, y: 25, largura: 160, altura: 40 });
  });
});

import { describe, expect, it } from "vitest";
import { mensagemPersistencia, validarRegistro } from "./persistencia-tela";

describe("personalização salva", () => {
  it("recusa versão desconhecida, corrupção e configuração sem mídia", () => {
    const bom = { versao: 1, blob: new Blob(["x"], { type: "image/png" }), inicial: false, ativa: true, pausada: false, titulo: "Minha mídia" };
    expect(validarRegistro(bom)).toEqual(bom);
    for (const valor of [null, {}, { ...bom, versao: 2 }, { ...bom, blob: "arquivo" }, { ...bom, blob: null }, { ...bom, ativa: "sim" }, { ...bom, inicial: true }, { ...bom, galeriaId: 12 }, { ...bom, galeriaId: "../arquivo" }])
      expect(() => validarRegistro(valor)).toThrow(/inválida/);
  });
  it("explica quota e indisponibilidade sem interromper a aplicação", () => {
    expect(mensagemPersistencia(new DOMException("quota", "QuotaExceededError"))).toContain("Sem espaço");
    expect(mensagemPersistencia(new Error("negado"))).toContain("nesta visita");
  });
});

it("aceita registros antigos e preserva o identificador opcional da galeria", () => {
  const r = { versao: 1, blob: null, inicial: true, ativa: true, pausada: false, titulo: "Imagem inicial" };
  expect(validarRegistro(r)).toEqual(r);
  expect(validarRegistro({ ...r, galeriaId: "tail-01_construcao" }).galeriaId).toBe("tail-01_construcao");
  expect(validarRegistro({ ...r, galeriaId: null }).galeriaId).toBeNull();
});

import { describe, expect, it } from "vitest";
import { validarArquivo, validarDimensoes } from "./midia-tela";

describe("validação de mídia", () => {
  it("recusa formato executável, arquivo vazio e excesso de bytes", () => {
    expect(() => validarArquivo(new Blob(["x"], { type: "image/svg+xml" }))).toThrow(/Formato/);
    expect(() => validarArquivo(new Blob([], { type: "image/png" }))).toThrow(/8 MB/);
    expect(() => validarArquivo(new Blob([new Uint8Array(8 * 1024 * 1024 + 1)], { type: "image/png" }))).toThrow(/8 MB/);
    expect(() => validarArquivo(new Blob(["x"], { type: "image/webp" }))).not.toThrow();
  });
  it("limita dimensões independentemente do tamanho comprimido", () => {
    expect(() => validarDimensoes(2048, 2048)).not.toThrow();
    for (const [w, h] of [[0, 1], [1, 2049], [NaN, 1]]) expect(() => validarDimensoes(w, h)).toThrow(/pixels/);
  });
});

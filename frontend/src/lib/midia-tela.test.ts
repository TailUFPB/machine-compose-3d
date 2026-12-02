import { afterEach, describe, expect, it, vi } from "vitest";
import { buscarMidia, dimensoesCacheGif, regiaoCacheGif, validarArquivo, validarConteudo, validarDimensoes, validarUrl } from "./midia-tela";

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

describe("links e conteúdo", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  it("recusa protocolos ativos e credenciais", () => {
    for (const url of ["javascript:alert(1)", "data:image/png;base64,a", "file:///tmp/a", "https://u:p@site.test/a", "relativo.gif"])
      expect(() => validarUrl(url)).toThrow();
    expect(validarUrl("https://site.test/a.gif")).toBe("https://site.test/a.gif");
  });
  it("recusa MIME forjado e aceita assinatura de GIF", async () => {
    await expect(validarConteudo(new Blob(["<html>"], { type: "image/gif" }))).rejects.toThrow(/conteúdo/);
    await expect(validarConteudo(new Blob(["GIF89a"], { type: "image/gif" }))).resolves.toBeUndefined();
  });
  it("trata HTTP, página HTML e bloqueio de rede", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("erro", { status: 404 })));
    await expect(buscarMidia("https://site.test/a.gif")).rejects.toThrow(/404/);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("html", { headers: { "content-type": "text/html" } })));
    await expect(buscarMidia("https://site.test/a.gif")).rejects.toThrow(/direto/);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(buscarMidia("https://site.test/a.gif")).rejects.toThrow(/CORS/);
  });
  it("explica timeout de links", async () => {
    const vencido = AbortSignal.abort(new DOMException("tempo", "TimeoutError"));
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(vencido);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(vencido.reason));
    await expect(buscarMidia("https://site.test/a.gif")).rejects.toThrow(/demorou demais/);
  });
  it("encaminha página e CDN do Tenor ao resolvedor local", async () => {
    const baixar = vi.fn().mockImplementation(() => Promise.resolve(new Response("GIF89a", { headers: { "content-type": "image/gif" } })));
    vi.stubGlobal("fetch", baixar);
    const url = "https://tenor.com/pt-BR/view/neymar-edit-gif-12345";
    expect((await buscarMidia(url)).type).toBe("image/gif");
    expect(baixar.mock.calls[0][0]).toBe(`/api/midia/tenor?${new URLSearchParams({ url })}`);
    await buscarMidia("https://media1.tenor.com/m/id/arquivo.gif");
    expect(baixar.mock.calls[1][0]).toMatch(/^\/api\/midia\/tenor\?/);
  });
  it("mostra o erro específico do resolvedor do Tenor", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ erro: "As versões deste GIF excedem 8 MB." }, { status: 413 })));
    await expect(buscarMidia("https://tenor.com/view/arquivo-gif-12345")).rejects.toThrow(/excedem 8 MB/);
  });
  it("limita bytes mesmo sem Content-Length", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(new Uint8Array(8 * 1024 * 1024 + 1), { headers: { "content-type": "image/gif" } })));
    await expect(buscarMidia("https://site.test/a.gif")).rejects.toThrow(/8 MB/);
  });
});

describe("cache de GIF", () => {
  it("comporta construção de 180 quadros sem guardar as barras do painel", () => {
    const r = regiaoCacheGif(512, 512);
    expect(r).toEqual({ x: 140, y: 0, largura: 360, altura: 360, maxQuadrosSemReducao: 240 });
    expect(180 * r.largura * r.altura).toBeLessThan(32 * 1024 * 1024);
  });
  it("mantém o orçamento de memória em paisagens, retratos e imagens estreitas", () => {
    for (const [w, h] of [[1920, 1080], [512, 1024], [1024, 512], [1, 2048], [2048, 1]]) {
      const r = regiaoCacheGif(w, h);
      expect(r.largura * r.altura * r.maxQuadrosSemReducao).toBeLessThanOrEqual(32 * 1024 * 1024);
      expect(r.maxQuadrosSemReducao).toBeLessThanOrEqual(240);
      expect(r.x + r.largura).toBeLessThanOrEqual(640);
      expect(r.y + r.altura).toBeLessThanOrEqual(360);
    }
    expect(regiaoCacheGif(1920, 1080).maxQuadrosSemReducao).toBe(145);
  });
});

describe("resolução adaptativa do cache", () => {
  it("comporta todos os 240 quadros da baleia dentro dos mesmos 32 Mi pixels", () => {
    const r = regiaoCacheGif(800, 400);
    const c = dimensoesCacheGif(r.largura, r.altura, 240);
    expect(c).toEqual({ largura: 528, altura: 264 });
    expect(c.largura * c.altura * 240).toBeLessThanOrEqual(32 * 1024 * 1024);
  });
  it("preserva a resolução de animações que já cabem no orçamento", () => {
    expect(dimensoesCacheGif(360, 360, 180)).toEqual({ largura: 360, altura: 360 });
    expect(dimensoesCacheGif(640, 360, 80)).toEqual({ largura: 640, altura: 360 });
  });
  it("mantém o limite de memória com qualquer proporção no máximo de quadros", () => {
    for (const [w, h] of [[1920, 1080], [512, 1024], [1024, 512], [1, 2048], [2048, 1]]) {
      const r = regiaoCacheGif(w, h), c = dimensoesCacheGif(r.largura, r.altura, 240);
      expect(c.largura * c.altura * 240).toBeLessThanOrEqual(32 * 1024 * 1024);
      expect(c.largura).toBeLessThanOrEqual(r.largura);
      expect(c.altura).toBeLessThanOrEqual(r.altura);
    }
  });
});

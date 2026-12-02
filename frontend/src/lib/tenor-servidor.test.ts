import { afterEach, describe, expect, it, vi } from "vitest";
import { ErroTenor, extrairGifsTenor, obterGifTenor, validarUrlTenor } from "./tenor-servidor";
import { TELA } from "./tela-gabinete";

const PAGINA = "https://tenor.com/pt-BR/view/neymar-microwave-edit-neymar-edit-gif-12158801810963356936";
const ID = "12158801810963356936";
const ORIGINAL = "https://media1.tenor.com/m/qLy907TY3QgAAAAC/neymar-microwave-edit.gif";
const MEDIO = "https://media1.tenor.com/m/qLy907TY3QgAAAAd/neymar-microwave-edit.gif";
const LEVE = "https://media.tenor.com/qLy907TY3QgAAAAM/neymar-microwave-edit.gif";
const GIF = new Uint8Array([71, 73, 70, 56, 57, 97, 1, 0, 1, 0, 0, 0, 0, 59]);
function pagina(formatos: Record<string, unknown>, id = ID) {
  return `<script nonce="abc" type="text/x-cache" id="store-cache">${JSON.stringify({ gifs: { byId: { [id]: { results: [{ id, media_formats: formatos }] } } } })}</script>`;
}
const metaReal = () => pagina({
  gif: { url: ORIGINAL, size: 16_383_089, dims: [450, 498] },
  mediumgif: { url: MEDIO, size: 8_594_101, dims: [338, 374] },
  tinygif: { url: LEVE, size: 935_046, dims: [165, 183] },
  webp: { url: "https://media.tenor.com/qLy907TY3QgAAAAx/neymar-microwave-edit.webp", size: 2_479_262 },
});
const gif = () => new Response(GIF, { headers: { "content-type": "image/gif" } });

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("metadados do Tenor", () => {
  it("escolhe a versão compatível do link enviado, sem baixar o original de 16 MB", () => {
    expect(extrairGifsTenor(metaReal(), new URL(PAGINA))).toEqual([LEVE]);
  });
  it("prefere maior resolução quando o GIF original cabe no limite", () => {
    const html = pagina({ gif: { url: ORIGINAL, size: 1000, dims: [450, 498] }, tinygif: { url: LEVE, size: 300, dims: [165, 183] } });
    expect(extrairGifsTenor(html, new URL(PAGINA))).toEqual([ORIGINAL, LEVE]);
  });
  it("não troca o post por um GIF recomendado nem aceita CDN forjado", () => {
    const outro = pagina({ tinygif: { url: LEVE, size: 500 } }, "999");
    expect(() => extrairGifsTenor(outro, new URL(PAGINA))).toThrow(/encontrar/);
    const forjado = pagina({ gif: { url: "https://media.tenor.com.evil.test/roubo.gif", size: 1 } });
    expect(() => extrairGifsTenor(forjado, new URL(PAGINA))).toThrow(/encontrar/);
  });
  it("usa o GIF real dos metatags antes da miniatura e decodifica entidades", () => {
    const html = `<meta content="${MEDIO}" property="og:image"><meta content='${ORIGINAL}?a=1&amp;b=2' itemprop='contentUrl'>`;
    expect(extrairGifsTenor(html, new URL(PAGINA))).toEqual([ORIGINAL + "?a=1&b=2", MEDIO]);
  });
  it("informa quando nenhuma versão anunciada cabe no limite", () => {
    expect(() => extrairGifsTenor(pagina({ gif: { url: ORIGINAL, size: TELA.maxBytes + 1 } }), new URL(PAGINA))).toThrow(/8 MB/);
  });
});

describe("resolvedor restrito", () => {
  it("recusa protocolo, credenciais, porta e domínios não permitidos antes da rede", async () => {
    const baixar = vi.fn(); vi.stubGlobal("fetch", baixar);
    for (const url of ["http://tenor.com/view/a-123", "https://127.0.0.1/a.gif", "https://tenor.com.evil.test/view/a-123", "https://u:p@tenor.com/view/a-123", "https://media.tenor.com:8443/a.gif", "file:///a.gif", "https://tenor.com/", "https://media.tenor.com/video.mp4"])
      await expect(obterGifTenor(url)).rejects.toMatchObject({ status: 400 });
    expect(baixar).not.toHaveBeenCalled();
    expect(validarUrlTenor(ORIGINAL).href).toBe(ORIGINAL);
  });
  it("resolve a página e retorna somente bytes GIF, sem credenciais ou redirect automático", async () => {
    const baixar = vi.fn().mockResolvedValueOnce(new Response(metaReal(), { headers: { "content-type": "text/html; charset=utf-8" } })).mockResolvedValueOnce(gif());
    vi.stubGlobal("fetch", baixar);
    expect(await obterGifTenor(PAGINA)).toEqual(GIF);
    expect(baixar.mock.calls.map((c) => c[0])).toEqual([PAGINA, LEVE]);
    expect(baixar.mock.calls[0][1]).toMatchObject({ redirect: "manual", credentials: "omit", cache: "no-store" });
  });
  it("impede redirecionamento para rede interna antes da segunda conexão", async () => {
    const baixar = vi.fn().mockResolvedValue(new Response(null, { status: 302, headers: { location: "http://127.0.0.1:8000/saude" } }));
    vi.stubGlobal("fetch", baixar);
    await expect(obterGifTenor(PAGINA)).rejects.toMatchObject({ status: 400 });
    expect(baixar).toHaveBeenCalledTimes(1);
  });
  it("valida redirects permitidos e limita ciclos", async () => {
    const baixar = vi.fn().mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: LEVE } })).mockResolvedValueOnce(gif());
    vi.stubGlobal("fetch", baixar);
    expect(await obterGifTenor(ORIGINAL)).toEqual(GIF);
    baixar.mockReset().mockImplementation(() => Promise.resolve(new Response(null, { status: 302, headers: { location: ORIGINAL } })));
    await expect(obterGifTenor(ORIGINAL)).rejects.toThrow(/redirecionou/);
    expect(baixar).toHaveBeenCalledTimes(5);
  });
  it("limita bytes tanto por cabeçalho quanto durante streaming", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(GIF, { headers: { "content-type": "image/gif", "content-length": String(TELA.maxBytes + 1) } })));
    await expect(obterGifTenor(LEVE)).rejects.toMatchObject({ status: 413 });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(new Uint8Array(TELA.maxBytes + 1), { headers: { "content-type": "image/gif" } })));
    await expect(obterGifTenor(LEVE)).rejects.toMatchObject({ status: 413 });
  });
  it("recusa MIME e assinatura forjados e preserva erros HTTP", async () => {
    for (const r of [new Response("<html>", { headers: { "content-type": "text/html" } }), new Response("<html>", { headers: { "content-type": "image/gif" } })]) {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(r));
      await expect(obterGifTenor(LEVE)).rejects.toMatchObject({ status: 415 });
    }
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
    await expect(obterGifTenor(PAGINA)).rejects.toMatchObject({ status: 404 });
  });
  it("tenta a versão menor se o tamanho real do primeiro candidato exceder o anunciado", async () => {
    const html = pagina({ gif: { url: ORIGINAL, size: 10, dims: [450, 498] }, tinygif: { url: LEVE, size: 5, dims: [165, 183] } });
    const baixar = vi.fn().mockResolvedValueOnce(new Response(html, { headers: { "content-type": "text/html" } }))
      .mockResolvedValueOnce(new Response(GIF, { headers: { "content-type": "image/gif", "content-length": String(TELA.maxBytes + 1) } }))
      .mockResolvedValueOnce(gif());
    vi.stubGlobal("fetch", baixar);
    expect(await obterGifTenor(PAGINA)).toEqual(GIF);
    expect(baixar).toHaveBeenCalledTimes(3);
  });
  it("trata timeout, cancelamento e falha de rede", async () => {
    const prazo = AbortSignal.abort(new DOMException("tempo", "TimeoutError"));
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(prazo);
    await expect(obterGifTenor(PAGINA)).rejects.toMatchObject({ status: 504 });
    vi.restoreAllMocks();
    await expect(obterGifTenor(PAGINA, AbortSignal.abort())).rejects.toMatchObject({ status: 408 });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("rede")));
    await expect(obterGifTenor(PAGINA)).rejects.toBeInstanceOf(ErroTenor);
  });
});

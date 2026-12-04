import { ehLinkTenor } from "./link-tenor";
import { ajustarImagem, TELA } from "./tela-gabinete";

export interface MidiaTela {
  canvas: HTMLCanvasElement;
  animada: boolean;
  atualizar?: (dt: number) => boolean;
}
const TIPOS = ["image/png", "image/jpeg", "image/webp", "image/gif"];
export function validarArquivo(blob: Blob) {
  if (!TIPOS.includes(blob.type.toLowerCase())) throw new Error("Formato inválido. Use PNG, JPEG, WebP ou GIF.");
  if (!blob.size || blob.size > TELA.maxBytes) throw new Error("O arquivo deve ter entre 1 byte e 8 MB.");
}
export function validarDimensoes(w: number, h: number) {
  if (!Number.isFinite(w) || !Number.isFinite(h) || w < 1 || h < 1 || Math.max(w, h) > TELA.maxDimensao)
    throw new Error("A imagem deve ter no máximo 2048 × 2048 pixels.");
}
export function desenharImagem(ctx: CanvasRenderingContext2D, imagem: CanvasImageSource, w: number, h: number) {
  const c = ctx.canvas, a = ajustarImagem(w, h, c.width, c.height);
  ctx.fillStyle = TELA.fundo; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(imagem, a.x, a.y, a.largura, a.altura);
}
export function novoCanvas() {
  const c = document.createElement("canvas"); c.width = TELA.texturaLargura; c.height = TELA.texturaAltura; return c;
}
/** Guarda apenas a área da imagem: barras fixas não precisam ser copiadas em cada quadro. */
export function regiaoCacheGif(w: number, h: number) {
  const a = ajustarImagem(w, h, TELA.texturaLargura, TELA.texturaAltura);
  const x = Math.floor(a.x), y = Math.floor(a.y);
  const largura = Math.min(TELA.texturaLargura - x, Math.ceil(a.x + a.largura) - x);
  const altura = Math.min(TELA.texturaAltura - y, Math.ceil(a.y + a.altura) - y);
  return { x, y, largura, altura,
    maxQuadrosSemReducao: Math.min(TELA.maxQuadrosAnimados, Math.floor(TELA.maxPixelsAnimados / (largura * altura))) };
}

/** Ajusta apenas a resolução do cache, preservando todos os quadros e sua duração. */
export function dimensoesCacheGif(largura: number, altura: number, quadros: number) {
  const escala = Math.min(1, Math.sqrt(TELA.maxPixelsAnimados / (quadros * largura * altura)));
  return { largura: Math.max(1, Math.floor(largura * escala)), altura: Math.max(1, Math.floor(altura * escala)) };
}

export async function carregarMidia(blob: Blob, signal?: AbortSignal): Promise<MidiaTela> {
  validarArquivo(blob);
  await validarConteudo(blob);
  signal?.throwIfAborted();
  if (blob.type === "image/gif") return carregarGif(blob, signal);
  // Sem object URL: o bitmap é fechado mesmo se o pedido tiver sido cancelado.
  const bitmap = await createImageBitmap(blob).catch(() => { throw new Error("Não foi possível decodificar a imagem. O arquivo pode estar corrompido."); });
  try {
    signal?.throwIfAborted();
    validarDimensoes(bitmap.width, bitmap.height);
    const canvas = novoCanvas();
    desenharImagem(canvas.getContext("2d")!, bitmap, bitmap.width, bitmap.height);
    return { canvas, animada: false };
  } finally { bitmap.close(); }
}

/** Não confia na extensão nem apenas no Content-Type. SVG e HTML nunca são aplicados. */
export async function validarConteudo(blob: Blob) {
  const b = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  const texto = (a: number, n: number) => String.fromCharCode(...b.slice(a, a + n));
  const tipo = b[0] === 0x89 && texto(1, 3) === "PNG" ? "image/png"
    : b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? "image/jpeg"
    : texto(0, 4) === "RIFF" && texto(8, 4) === "WEBP" ? "image/webp"
    : ["GIF87a", "GIF89a"].includes(texto(0, 6)) ? "image/gif" : "";
  if (!tipo || tipo !== blob.type.toLowerCase()) throw new Error("O conteúdo não corresponde ao formato informado da imagem.");
}

export function validarUrl(texto: string) {
  let url: URL;
  try { url = new URL(texto); } catch { throw new Error("Informe uma URL completa http ou https."); }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password)
    throw new Error("Use somente links http ou https sem credenciais.");
  return url.href;
}

export async function buscarMidia(texto: string, signal?: AbortSignal): Promise<Blob> {
  const url = validarUrl(texto);
  const limite = AbortSignal.timeout(TELA.timeoutMs);
  const combinado = signal ? AbortSignal.any([signal, limite]) : limite;
  try {
    const viaTenor = ehLinkTenor(url);
    const destino = viaTenor ? `/api/midia/tenor?${new URLSearchParams({ url })}` : url;
    const r = await fetch(destino, { signal: combinado, mode: "cors", credentials: "omit", referrerPolicy: "no-referrer" });
    if (!r.ok) {
      const erro = viaTenor ? await r.json().catch(() => null) : null;
      throw new Error(typeof erro?.erro === "string" ? erro.erro : `Não foi possível baixar a mídia (HTTP ${r.status}).`);
    }
    const tipo = (r.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!TIPOS.includes(tipo)) throw new Error("Use um arquivo PNG, JPEG, WebP ou GIF direto, ou a página de um GIF do Tenor.");
    if (Number(r.headers.get("content-length")) > TELA.maxBytes) throw new Error("A mídia do link excede 8 MB.");
    if (!r.body) throw new Error("O link retornou uma resposta vazia.");
    const leitor = r.body.getReader(), partes: Uint8Array<ArrayBuffer>[] = [];
    let bytes = 0;
    try {
      while (true) {
        const { done, value } = await leitor.read(); if (done) break;
        bytes += value.byteLength;
        if (bytes > TELA.maxBytes) throw new Error("A mídia do link excede 8 MB.");
        partes.push(value);
      }
    } finally { await leitor.cancel().catch(() => {}); }
    const blob = new Blob(partes, { type: tipo }); validarArquivo(blob); return blob;
  } catch (e) {
    if (signal?.aborted) throw e;
    if (limite.aborted) throw new Error("O link demorou demais. Tente novamente ou envie o arquivo.");
    if (e instanceof TypeError) throw new Error("Link bloqueado por CORS ou falha de rede. Baixe a mídia e use o upload.");
    throw e;
  }
}

// Os quadros do GIF são lidos de volta (getImageData) um a um: canvas na CPU, fora da fila da GPU que a cena 3D ocupa.
const LEITURA: CanvasRenderingContext2DSettings = { willReadFrequently: true };

async function carregarGif(blob: Blob, signal?: AbortSignal): Promise<MidiaTela> {
  const { parseGIF, decompressFrame } = await import("gifuct-js");
  try {
    const dados = await blob.arrayBuffer();
    if (dados.byteLength < 14) throw new Error("GIF incompleto ou corrompido.");
    const gif = parseGIF(dados);
    const { width: w, height: h } = gif.lsd; validarDimensoes(w, h);
    const frames = gif.frames.filter((f) => "image" in f);
    const recorte = regiaoCacheGif(w, h);
    if (!frames.length) throw new Error("GIF sem quadros de imagem.");
    if (frames.length > TELA.maxQuadrosAnimados)
      throw new Error(`GIF muito longo. Use uma animação mais curta (até ${TELA.maxQuadrosAnimados} quadros).`);
    let pixels = 0;
    for (const f of frames) {
      const d = f.image.descriptor; validarDimensoes(d.width, d.height);
      if (d.left + d.width > w || d.top + d.height > h) throw new Error("GIF com quadros inválidos.");
      pixels += d.width * d.height;
    }
    if (pixels > TELA.maxPixelsDecodificados) throw new Error("GIF muito pesado para animar. Reduza dimensões ou quadros.");
    const composto = document.createElement("canvas"); composto.width = w; composto.height = h;
    const ctx = composto.getContext("2d", LEITURA)!;
    const patch = document.createElement("canvas"), canvas = novoCanvas(), saida = canvas.getContext("2d", LEITURA)!;
    const tamanhoCache = dimensoesCacheGif(recorte.largura, recorte.altura, frames.length);
    const reduzCache = tamanhoCache.largura !== recorte.largura || tamanhoCache.altura !== recorte.altura;
    const cache = document.createElement("canvas");
    cache.width = tamanhoCache.largura; cache.height = tamanhoCache.altura;
    const cacheCtx = cache.getContext("2d", LEITURA)!;
    cacheCtx.imageSmoothingQuality = saida.imageSmoothingQuality = "high";
    const quadros: { imagem: ImageData; demora: number }[] = [];
    let pausa = performance.now();
    for (const [i, f] of frames.entries()) {
      signal?.throwIfAborted();
      const frame = decompressFrame(f, gif.gct, true), d = frame.dims;
      const anterior = frame.disposalType === 3 ? ctx.getImageData(0, 0, w, h) : null;
      patch.width = d.width; patch.height = d.height;
      patch.getContext("2d", LEITURA)!.putImageData(new ImageData(new Uint8ClampedArray(frame.patch), d.width, d.height), 0, 0);
      ctx.drawImage(patch, d.left, d.top);
      desenharImagem(saida, composto, w, h);
      let imagem: ImageData;
      if (reduzCache) {
        cacheCtx.drawImage(canvas, recorte.x, recorte.y, recorte.largura, recorte.altura, 0, 0, cache.width, cache.height);
        imagem = cacheCtx.getImageData(0, 0, cache.width, cache.height);
      } else imagem = saida.getImageData(recorte.x, recorte.y, recorte.largura, recorte.altura);
      quadros.push({ imagem, demora: Math.max(20, frame.delay || 100) / 1000 });
      if (frame.disposalType === 2) ctx.clearRect(d.left, d.top, d.width, d.height);
      if (anterior) ctx.putImageData(anterior, 0, 0);
      // devolve a vez à página a cada ~100 ms de trabalho (não a cada N quadros: cada pausa pode esperar um quadro da cena 3D)
      if (performance.now() - pausa > 100) { await new Promise<void>((resolve) => setTimeout(resolve, 0)); pausa = performance.now(); }
    }
    composto.width = patch.width = 0;
    let indice = 0, tempo = 0;
    const mostrar = (imagem: ImageData) => {
      if (reduzCache) {
        cacheCtx.putImageData(imagem, 0, 0);
        saida.drawImage(cache, recorte.x, recorte.y, recorte.largura, recorte.altura);
      } else saida.putImageData(imagem, recorte.x, recorte.y);
    };
    mostrar(quadros[0].imagem);
    return { canvas, animada: quadros.length > 1, atualizar: (dt) => {
      tempo += Math.min(dt, 0.1); let mudou = false;
      while (tempo >= quadros[indice].demora) {
        tempo -= quadros[indice].demora; indice = (indice + 1) % quadros.length; mudou = true;
      }
      if (mudou) mostrar(quadros[indice].imagem);
      return mudou;
    } };
  } catch (e) {
    if (e instanceof Error && (e.message.startsWith("GIF") || e.message.includes("pixels") || signal?.aborted)) throw e;
    throw new Error("Não foi possível decodificar o GIF. O arquivo pode estar corrompido.");
  }
}

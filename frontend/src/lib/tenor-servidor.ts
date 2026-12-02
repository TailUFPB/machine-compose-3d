import { MIDIAS_TENOR, PAGINAS_TENOR } from "./link-tenor";
import { TELA } from "./tela-gabinete";

export class ErroTenor extends Error {
  constructor(message: string, public status = 422) { super(message); }
}
const MAX_HTML = 1024 * 1024;
const MAX_REDIRECTS = 4;
const ID_PAGINA = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?view\/[^/]+-(\d+)\/?$/i;

/** O proxy aceita somente páginas de GIF e mídias HTTPS de hosts conhecidos do Tenor. */
export function validarUrlTenor(texto: string): URL {
  let u: URL;
  try { u = new URL(texto); } catch { throw new ErroTenor("Link do Tenor inválido.", 400); }
  if (u.protocol !== "https:" || u.username || u.password || u.port ||
    (!PAGINAS_TENOR.has(u.hostname) && !MIDIAS_TENOR.has(u.hostname)))
    throw new ErroTenor("Use um link HTTPS de um GIF do Tenor.", 400);
  if (PAGINAS_TENOR.has(u.hostname) ? !ID_PAGINA.test(u.pathname) : !/\.gif$/i.test(u.pathname))
    throw new ErroTenor("Cole a página de um GIF do Tenor ou seu arquivo GIF direto.", 400);
  u.hash = "";
  return u;
}

function registro(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
}
function entidade(s: string): string {
  return s.replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;/g, "'");
}
function atributos(s: string): Record<string, string> {
  const r: Record<string, string> = {};
  for (const m of s.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g))
    r[m[1].toLowerCase()] = entidade(m[2] ?? m[3] ?? m[4]);
  return r;
}
function urlMidia(v: unknown): string | null {
  if (typeof v !== "string") return null;
  try { const u = validarUrlTenor(v); return MIDIAS_TENOR.has(u.hostname) ? u.href : null; } catch { return null; }
}

/** Lê apenas o post pedido; recomendações da página nunca substituem o GIF original. */
export function extrairGifsTenor(html: string, pagina: URL): string[] {
  const id = pagina.pathname.match(ID_PAGINA)?.[1];
  const candidatos: { url: string; area: number; ordem: number }[] = [];
  let formatosAcimaDoLimite = false;
  for (const script of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (atributos(script[1]).id !== "store-cache") continue;
    try {
      const state = registro(JSON.parse(script[2]));
      const gifs = registro(state?.gifs), porId = registro(gifs?.byId), post = registro(porId?.[id ?? ""]);
      const resultados = Array.isArray(post?.results) ? post.results : [];
      const resultado = resultados.map(registro).find((r) => r?.id === id);
      const formatos = registro(resultado?.media_formats);
      for (const [ordem, nome] of ["gif", "mediumgif", "tinygif", "nanogif"].entries()) {
        const f = registro(formatos?.[nome]), url = urlMidia(f?.url);
        if (!url) continue;
        if (typeof f?.size === "number" && f.size > TELA.maxBytes) { formatosAcimaDoLimite = true; continue; }
        const dims = Array.isArray(f?.dims) ? f.dims : [];
        const w = Number(dims[0]), h = Number(dims[1]);
        const area = w > 0 && h > 0 && Number.isFinite(w * h) ? w * h : 0;
        candidatos.push({ url, area, ordem });
      }
    } catch { /* Metadados alterados: tenta os metatags oficiais abaixo. */ }
  }
  if (candidatos.length)
    return [...new Set(candidatos.sort((a, b) => b.area - a.area || a.ordem - b.ordem).map((c) => c.url))].slice(0, 4);
  if (formatosAcimaDoLimite) throw new ErroTenor("As versões deste GIF no Tenor excedem o limite de 8 MB.", 413);
  const metas = [...html.matchAll(/<meta\b([^>]*)>/gi)].map((m) => atributos(m[1]));
  const urls: string[] = [];
  for (const [atributo, valor] of [["itemprop", "contentUrl"], ["name", "twitter:image"], ["property", "og:image"]]) {
    for (const m of metas) {
      const url = m[atributo]?.toLowerCase() === valor.toLowerCase() ? urlMidia(m.content) : null;
      if (url && !urls.includes(url)) urls.push(url);
    }
  }
  if (!urls.length) throw new ErroTenor("Não foi possível encontrar o GIF nessa página do Tenor. Tente o arquivo direto ou o upload.");
  return urls.slice(0, 4);
}

async function buscar(url: URL, signal: AbortSignal): Promise<{ resposta: Response; url: URL }> {
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    signal.throwIfAborted();
    validarUrlTenor(url.href); // Também valida cada destino antes de abrir a conexão.
    const resposta = await fetch(url.href, { signal, redirect: "manual", cache: "no-store", credentials: "omit",
      headers: { "User-Agent": "Mozilla/5.0 (compatible; MachineCompose3D/1.0)", Accept: "image/gif,text/html;q=0.9" } });
    if ([301, 302, 303, 307, 308].includes(resposta.status)) {
      const location = resposta.headers.get("location"); await resposta.body?.cancel();
      if (!location) throw new ErroTenor("O Tenor retornou um redirecionamento inválido.", 502);
      url = validarUrlTenor(new URL(location, url).href);
      continue;
    }
    if (!resposta.ok) {
      await resposta.body?.cancel();
      throw new ErroTenor(`O Tenor não disponibilizou a mídia (HTTP ${resposta.status}).`, resposta.status === 404 ? 404 : 502);
    }
    return { resposta, url };
  }
  throw new ErroTenor("O link do Tenor redirecionou vezes demais.", 502);
}

async function lerLimitado(r: Response, max: number, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  if (Number(r.headers.get("content-length")) > max) {
    await r.body?.cancel(); throw new ErroTenor("A mídia do Tenor excede o limite permitido (até 8 MB por GIF).", 413);
  }
  if (!r.body) throw new ErroTenor("O Tenor retornou uma resposta vazia.", 502);
  const leitor = r.body.getReader(), partes: Uint8Array[] = []; let total = 0;
  try {
    while (true) {
      signal.throwIfAborted();
      const { done, value } = await leitor.read(); if (done) break;
      total += value.byteLength;
      if (total > max) throw new ErroTenor("A mídia do Tenor excede o limite permitido (até 8 MB por GIF).", 413);
      partes.push(value);
    }
  } finally { await leitor.cancel().catch(() => {}); }
  const dados = new Uint8Array(total); let offset = 0;
  for (const parte of partes) { dados.set(parte, offset); offset += parte.byteLength; }
  return dados;
}

async function lerGif(r: Response, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  const tipo = (r.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (tipo !== "image/gif") { await r.body?.cancel(); throw new ErroTenor("O Tenor não retornou um arquivo GIF válido.", 415); }
  const dados = await lerLimitado(r, TELA.maxBytes, signal);
  if (!["GIF87a", "GIF89a"].includes(new TextDecoder().decode(dados.slice(0, 6))))
    throw new ErroTenor("O conteúdo recebido do Tenor não é um GIF.", 415);
  return dados;
}

export async function obterGifTenor(texto: string, cancelamento?: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  const entrada = validarUrlTenor(texto);
  const prazo = AbortSignal.timeout(TELA.timeoutMs);
  const signal = cancelamento ? AbortSignal.any([prazo, cancelamento]) : prazo;
  try {
    const inicial = await buscar(entrada, signal);
    if (MIDIAS_TENOR.has(inicial.url.hostname)) return await lerGif(inicial.resposta, signal);
    const tipo = inicial.resposta.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
    if (tipo !== "text/html") { await inicial.resposta.body?.cancel(); throw new ErroTenor("O link não retornou uma página válida do Tenor.", 415); }
    const html = new TextDecoder().decode(await lerLimitado(inicial.resposta, MAX_HTML, signal));
    const candidatos = extrairGifsTenor(html, inicial.url);
    let ultimoErro: ErroTenor | null = null;
    for (const candidato of candidatos) {
      try {
        const midia = await buscar(validarUrlTenor(candidato), signal);
        if (!MIDIAS_TENOR.has(midia.url.hostname)) { await midia.resposta.body?.cancel(); throw new ErroTenor("Destino de mídia do Tenor inválido."); }
        return await lerGif(midia.resposta, signal);
      } catch (e) {
        if (signal.aborted) throw e;
        if (!(e instanceof ErroTenor)) throw e;
        ultimoErro = e;
      }
    }
    throw ultimoErro ?? new ErroTenor("Nenhuma versão compatível deste GIF foi encontrada.");
  } catch (e) {
    if (cancelamento?.aborted) throw new ErroTenor("Carregamento cancelado.", 408);
    if (prazo.aborted) throw new ErroTenor("O Tenor demorou demais. Tente novamente ou use o upload.", 504);
    if (e instanceof ErroTenor) throw e;
    throw new ErroTenor("Não foi possível acessar o Tenor agora. Tente novamente ou use o upload.", 502);
  }
}

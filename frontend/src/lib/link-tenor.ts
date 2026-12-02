// A lista é compartilhada com o resolvedor, sem aceitar outros hosts por substring.
export const PAGINAS_TENOR = new Set(["tenor.com", "www.tenor.com"]);
export const MIDIAS_TENOR = new Set(["media.tenor.com", "media1.tenor.com", "media2.tenor.com", "c.tenor.com"]);
export function ehLinkTenor(texto: string): boolean {
  try { const u = new URL(texto); return PAGINAS_TENOR.has(u.hostname) || MIDIAS_TENOR.has(u.hostname); }
  catch { return false; }
}

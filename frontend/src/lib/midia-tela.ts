import { ajustarImagem, TELA } from "./tela-gabinete";

export interface MidiaTela {
  canvas: HTMLCanvasElement;
  animada: boolean;
  atualizar?: (dt: number) => boolean;
}
const TIPOS = ["image/png", "image/jpeg", "image/webp"];
export function validarArquivo(blob: Blob) {
  if (!TIPOS.includes(blob.type.toLowerCase())) throw new Error("Formato inválido. Use PNG, JPEG ou WebP.");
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
  const c = document.createElement("canvas"); c.width = 640; c.height = 360; return c;
}
export async function carregarMidia(blob: Blob, signal?: AbortSignal): Promise<MidiaTela> {
  validarArquivo(blob);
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

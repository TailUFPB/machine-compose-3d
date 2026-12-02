// Adesivo colado no gabinete (uma caixa alinhada aos eixos): malha subdividida apoiada numa face; o que passa de uma
// aresta dobra 90° para a face vizinha, mantendo o comprimento (papel colado, não projeção esticada).
import type { Vec3 } from "./cena";
import type { Lote } from "./peca";

export interface Caixa3 { min: Vec3; max: Vec3 }
/** Face da caixa: eixo da normal (0 x, 1 y, 2 z) e lado (+1 / -1). */
export interface Face { eixo: 0 | 1 | 2; sinal: 1 | -1 }

/** Face mais próxima de um ponto (o clique pode acertar o lado de dentro do painel: vale a face externa mais perto). */
export function faceMaisProxima(c: Caixa3, p: Vec3): Face {
  let melhor: Face = { eixo: 0, sinal: 1 }, d = Infinity;
  for (const eixo of [0, 1, 2] as const) {
    for (const sinal of [1, -1] as const) {
      const dist = Math.abs(p[eixo] - (sinal > 0 ? c.max[eixo] : c.min[eixo]));
      if (dist < d) { d = dist; melhor = { eixo, sinal }; }
    }
  }
  return melhor;
}

/** Direita e cima da imagem vista de fora da face: nas laterais, cima = +Y; no topo, cima aponta para o fundo (-Z). */
export function eixosDaFace(f: Face): { direita: [0 | 1 | 2, number]; cima: [0 | 1 | 2, number] } {
  if (f.eixo === 0) return { direita: [2, -f.sinal], cima: [1, 1] };
  if (f.eixo === 2) return { direita: [0, f.sinal], cima: [1, 1] };
  return { direita: [0, 1], cima: [2, -f.sinal] };
}

/**
 * Vértices (n+1)² e UVs do adesivo de `largura` x `altura` (unidades da cena) centrado em `centro` na `face`, girado
 * `rotacao` graus. Cada eixo da face dobra sozinho na aresta; além da profundidade da caixa, fica preso na quina.
 * `folga` descola da superfície (sem z-fighting).
 */
export function malhaAdesivo(c: Caixa3, face: Face, centro: Vec3, largura: number, altura: number, rotacao: number, n = 32, folga = 0.003) {
  const k = face.eixo, { direita: [a, sa], cima: [b, sb] } = eixosDaFace(face);
  const plano = face.sinal > 0 ? c.max[k] : c.min[k];
  const cos = Math.cos((rotacao * Math.PI) / 180), sen = Math.sin((rotacao * Math.PI) / 180);
  const pos = new Float32Array((n + 1) ** 2 * 3), uv = new Float32Array((n + 1) ** 2 * 2);
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const x = (i / n - 0.5) * largura, y = (j / n - 0.5) * altura;
      const p: Vec3 = [0, 0, 0], normal: Vec3 = [0, 0, 0];
      let fundo = 0;
      normal[k] = face.sinal;
      for (const [eixo, d] of [[a, sa * (x * cos - y * sen)], [b, sb * (x * sen + y * cos)]] as const) {
        const alvo = centro[eixo] + d;
        if (alvo > c.max[eixo]) { p[eixo] = c.max[eixo]; fundo += alvo - c.max[eixo]; normal[eixo] = 1; }
        else if (alvo < c.min[eixo]) { p[eixo] = c.min[eixo]; fundo += c.min[eixo] - alvo; normal[eixo] = -1; }
        else p[eixo] = alvo;
      }
      p[k] = Math.min(c.max[k], Math.max(c.min[k], plano - face.sinal * fundo));
      const len = Math.hypot(...normal);
      const v = (j * (n + 1) + i) * 3;
      for (let e = 0; e < 3; e++) pos[v + e] = p[e] + (normal[e] / len) * folga;
      uv[(j * (n + 1) + i) * 2] = i / n;
      uv[(j * (n + 1) + i) * 2 + 1] = j / n;
    }
  }
  const indices: number[] = [];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const q = j * (n + 1) + i;
      indices.push(q, q + 1, q + n + 1, q + 1, q + n + 2, q + n + 1);
    }
  }
  return { pos, uv, indices };
}

/** Efeitos de cor do adesivo, direto nos pixels RGBA (o `filter` do canvas 2D não existe em todo navegador). */
export type EfeitoCor = "nenhum" | "pb" | "sepia" | "inverter" | "vibrante" | "desbotado";
export function aplicarEfeito(px: Uint8ClampedArray, efeito: EfeitoCor): void {
  if (efeito === "nenhum") return;
  const sat = (r: number, g: number, b: number, k: number) => { const l = 0.2126 * r + 0.7152 * g + 0.0722 * b; return [l + (r - l) * k, l + (g - l) * k, l + (b - l) * k]; };
  const con = (v: number, k: number) => (v - 128) * k + 128;
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i], g = px[i + 1], b = px[i + 2];
    let o: number[];
    if (efeito === "pb") o = sat(r, g, b, 0);
    else if (efeito === "sepia") o = [0.393 * r + 0.769 * g + 0.189 * b, 0.349 * r + 0.686 * g + 0.168 * b, 0.272 * r + 0.534 * g + 0.131 * b];
    else if (efeito === "inverter") o = [255 - r, 255 - g, 255 - b];
    else if (efeito === "vibrante") o = sat(r, g, b, 2).map((v) => con(v, 1.15));
    else o = sat(r, g, b, 0.5).map((v) => con(v * 1.15, 0.85));   // desbotado
    px[i] = o[0]; px[i + 1] = o[1]; px[i + 2] = o[2];   // Uint8ClampedArray já prende em 0..255; o alfa fica
  }
}

/**
 * Painel que leva o adesivo quando a peça explode, entre os lotes que saem na direção da normal da face: a camada mais
 * de fora sob o `ponto` do adesivo (um filtro em cima da chapa leva o adesivo colado nele); sem `ponto` ou sem nada
 * sob ele, o de maior área (o painel, não o botão em cima dele). -1: nenhum sai para lá (fica com a peça).
 */
export function loteDaFace(grupos: Pick<Lote, "subs" | "explode">[], normal: Vec3, ponto?: Vec3): number {
  const eixo = normal.findIndex((v) => v !== 0), sinal = normal[eixo];
  let porArea = -1, maior = 0, porPonto = -1, fora = -Infinity;
  grupos.forEach((l, i) => {
    const len = Math.hypot(...l.explode);
    if (!len || (l.explode[0] * normal[0] + l.explode[1] * normal[1] + l.explode[2] * normal[2]) / len < 0.9) return;
    for (const s of l.subs) {
      const area = s.tam.reduce((a, v, e) => (e === eixo ? a : a * v), 1);
      if (area > maior) { maior = area; porArea = i; }
      if (!ponto) continue;
      const cobre = [0, 1, 2].every((e) => e === eixo || Math.abs(ponto[e] - s.pos[e]) <= s.tam[e] / 2);
      const superficie = sinal * s.pos[eixo] + s.tam[eixo] / 2;   // quão para fora fica a face externa desta subpeça
      if (cobre && superficie > fora) { fora = superficie; porPonto = i; }
    }
  });
  return porPonto >= 0 ? porPonto : porArea;
}

/**
 * Onde o raio do clique entra na caixa (face e ponto): é o que se vê na tela. O ponto acertado pode estar lá dentro
 * (o clique passa pelos furos da grade) e projetá-lo na face o deslocaria. null: o raio não cruza a caixa.
 */
export function entradaNaCaixa(c: Caixa3, origem: Vec3, dir: Vec3): { face: Face; ponto: Vec3 } | null {
  let tMin = -Infinity, tMax = Infinity, face: Face | null = null;
  for (const e of [0, 1, 2] as const) {
    if (Math.abs(dir[e]) < 1e-12) { if (origem[e] < c.min[e] || origem[e] > c.max[e]) return null; continue; }
    const t1 = (c.min[e] - origem[e]) / dir[e], t2 = (c.max[e] - origem[e]) / dir[e];
    const perto = Math.min(t1, t2), longe = Math.max(t1, t2);
    if (perto > tMin) { tMin = perto; face = { eixo: e, sinal: dir[e] > 0 ? -1 : 1 }; }
    tMax = Math.min(tMax, longe);
  }
  if (!face || tMin > tMax || tMin < 0) return null;   // não cruza, ou a câmera está dentro da caixa
  const ponto = origem.map((v, e) => v + dir[e] * tMin) as Vec3;
  ponto[face.eixo] = face.sinal > 0 ? c.max[face.eixo] : c.min[face.eixo];
  return { face, ponto };
}

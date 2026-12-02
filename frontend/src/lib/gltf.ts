// Normalização dimensional de modelos GLTF/GLB para o envelope em milímetros da ficha técnica.
import type { Caixa, Vec3 } from "./cena";

export interface TransformacaoGLTF {
  scale: Vec3;
  offset: Vec3;
}

/** Dimensões locais de destino (mm): usa `modelo.tam` antes de `rot` quando existir, senão `c.tam`. */
export function alvoDimensoesMm(c: Pick<Caixa, "tam" | "modelo">): Vec3 {
  return c.modelo?.tam ?? c.tam;
}

/**
 * Calcula escala e translação locais para centralizar uma malha GLTF de limites `[min, max]` na origem
 * e fazê-la ocupar exatamente `alvoMm` em cada eixo. Eixos degenerados (extensão ~ 0) mantêm escala 1.
 */
export function normalizarCaixaGLTF(min: Vec3, max: Vec3, alvoMm: Vec3): TransformacaoGLTF {
  const scale: Vec3 = [1, 1, 1];
  const offset: Vec3 = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const ext = max[i] - min[i];
    const s = ext > 1e-6 ? alvoMm[i] / ext : 1;
    const centro = (min[i] + max[i]) / 2;
    scale[i] = s;
    offset[i] = -centro * s + 0;
  }
  return { scale, offset };
}

/** Aceita apenas URLs https:// válidas para atribuição de fonte em DadosPeca. */
export function urlSeguraHttps(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" ? u.host : null;
  } catch {
    return null;
  }
}

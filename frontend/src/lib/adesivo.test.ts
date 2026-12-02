import { describe, expect, it } from "vitest";
import { aplicarEfeito, entradaNaCaixa, faceMaisProxima, loteDaFace, malhaAdesivo } from "./adesivo";
import { gabineteModelo } from "./gabinete";
import { lotes } from "./peca";

const caixa = { min: [-1, -1, -1] as [number, number, number], max: [1, 1, 1] as [number, number, number] };
const vertice = (pos: Float32Array, i: number) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];

describe("adesivo no gabinete", () => {
  it("escolhe a face externa mais perto do clique, mesmo acertando o lado de dentro", () => {
    expect(faceMaisProxima(caixa, [0.95, 0, 0.2])).toEqual({ eixo: 0, sinal: 1 });
    expect(faceMaisProxima(caixa, [0, -0.2, -0.97])).toEqual({ eixo: 2, sinal: -1 });
  });

  it("no meio da face fica plano, rente à face", () => {
    const { pos } = malhaAdesivo(caixa, { eixo: 2, sinal: 1 }, [0, 0, 1], 0.5, 0.5, 0, 4, 0);
    for (let i = 0; i < pos.length / 3; i++) expect(vertice(pos, i)[2]).toBeCloseTo(1);
  });

  it("passando da aresta, dobra 90° para a face vizinha mantendo o comprimento", () => {
    // centro a 0.2 da aresta x = 1 na face +Z, largura 1: 0.3 passa da aresta e desce pela face +X
    const n = 10;
    const { pos } = malhaAdesivo(caixa, { eixo: 2, sinal: 1 }, [0.8, 0, 1], 1, 0.2, 0, n, 0);
    const ponta = vertice(pos, n);   // canto direito da primeira linha
    expect(ponta[0]).toBeCloseTo(1);       // ficou na face +X
    expect(ponta[2]).toBeCloseTo(1 - 0.3); // desceu 0.3 pela lateral
  });

  it("na face oposta a imagem não sai espelhada: a direita da imagem é a direita de quem olha", () => {
    const n = 2;
    const frente = malhaAdesivo(caixa, { eixo: 2, sinal: 1 }, [0, 0, 1], 1, 1, 0, n, 0).pos;
    const tras = malhaAdesivo(caixa, { eixo: 2, sinal: -1 }, [0, 0, -1], 1, 1, 0, n, 0).pos;
    expect(vertice(frente, n)[0]).toBeGreaterThan(0);   // vista de +Z, direita = +X
    expect(vertice(tras, n)[0]).toBeLessThan(0);        // vista de -Z, direita = -X
  });
});

describe("adesivo: propriedades em posições aleatórias", () => {
  // gabinete típico em mm (230 x 400 x 380), 300 adesivos com face, ponto, tamanho e rotação sorteados
  const gab = { min: [-115, -200, -190] as [number, number, number], max: [115, 200, 190] as [number, number, number] };
  let semente = 7;
  const sorteio = () => ((semente = (semente * 16807) % 2147483647) / 2147483647);
  const casos = Array.from({ length: 300 }, (_, k) => {
    const face = { eixo: Math.floor(sorteio() * 3) as 0 | 1 | 2, sinal: (sorteio() < 0.5 ? 1 : -1) as 1 | -1 };
    const centro = [0, 1, 2].map((e) => gab.min[e] + sorteio() * (gab.max[e] - gab.min[e])) as [number, number, number];
    centro[face.eixo] = face.sinal > 0 ? gab.max[face.eixo] : gab.min[face.eixo];
    return { face, centro, h: 20 + sorteio() * 180, aspecto: 0.5 + sorteio() * 1.5, rot: k % 3 === 0 ? 0 : -180 + sorteio() * 360 };   // um terço alinhado às arestas
  });

  it("todo vértice fica na superfície do gabinete (sem atravessar nem flutuar) e dentro dos limites", () => {
    for (const c of casos) {
      const { pos } = malhaAdesivo(gab, c.face, c.centro, c.h * c.aspecto, c.h, c.rot, 16, 0);
      for (let i = 0; i < pos.length / 3; i++) {
        const v = vertice(pos, i);
        const naSuperficie = [0, 1, 2].some((e) => Math.abs(v[e] - gab.min[e]) < 1e-3 || Math.abs(v[e] - gab.max[e]) < 1e-3);
        expect(naSuperficie).toBe(true);
        for (let e = 0; e < 3; e++) { expect(v[e]).toBeGreaterThanOrEqual(gab.min[e] - 1e-3); expect(v[e]).toBeLessThanOrEqual(gab.max[e] + 1e-3); }
      }
    }
  });

  it("a dobra não estica: vizinhos na malha ficam à distância do passo (exceto perto de quinas)", () => {
    const n = 16;
    let conferidos = 0, alinhados = 0;
    for (const c of casos) {
      const larg = c.h * c.aspecto, passoX = larg / n;
      const { pos } = malhaAdesivo(gab, c.face, c.centro, larg, c.h, c.rot, n, 0);
      // só adesivos que não chegam a duas arestas ao mesmo tempo (quina dobra em dois eixos: aproximação)
      const raio = Math.hypot(larg, c.h) / 2;
      const perto = [0, 1, 2].filter((e) => e !== c.face.eixo && (c.centro[e] - raio < gab.min[e] || c.centro[e] + raio > gab.max[e]));
      if (perto.length > 1) continue;
      const fundo = gab.max[c.face.eixo] - gab.min[c.face.eixo];
      if (raio > fundo) continue;   // passaria da profundidade e prenderia na quina oposta
      for (let j = 0; j <= n; j++) for (let i = 0; i < n; i++) {
        const a = vertice(pos, j * (n + 1) + i), b = vertice(pos, j * (n + 1) + i + 1);
        const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
        expect(d).toBeLessThanOrEqual(passoX + 1e-3);              // nunca estica
        // alinhado à aresta e os dois na mesma face: distância exata (atravessando a aresta vira corda de 90°, mais curta)
        const faces = (v: number[]) => [0, 1, 2].map((e) => (Math.abs(v[e] - gab.min[e]) < 1e-3 ? -1 : Math.abs(v[e] - gab.max[e]) < 1e-3 ? 1 : 0)).join();
        if (c.rot === 0 && faces(a) === faces(b)) expect(d).toBeCloseTo(passoX, 3);
        conferidos++;
        if (c.rot === 0) alinhados++;
      }
    }
    expect(conferidos).toBeGreaterThan(1000);
    expect(alinhados).toBeGreaterThan(300);
  });
});

it("os triângulos apontam para fora em toda face (só a frente do adesivo é desenhada; por dentro do gabinete não aparece)", () => {
  for (const eixo of [0, 1, 2] as const) for (const sinal of [1, -1] as const) {
    const centro: [number, number, number] = [0, 0, 0];
    centro[eixo] = sinal;
    const { pos, indices } = malhaAdesivo(caixa, { eixo, sinal }, centro, 0.5, 0.5, 30, 2, 0);
    const [a, b, c] = [indices[0], indices[1], indices[2]].map((i) => vertice(pos, i));
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    expect(Math.sign(normal[eixo])).toBe(sinal);
  }
});

describe("efeitos do adesivo nos pixels", () => {
  const px = () => new Uint8ClampedArray([200, 50, 30, 255, 10, 120, 240, 128]);
  it("preto e branco deixa R = G = B e mantém o alfa", () => {
    const p = px(); aplicarEfeito(p, "pb");
    expect(p[0]).toBe(p[1]); expect(p[1]).toBe(p[2]); expect(p[7]).toBe(128);
  });
  it("inverter troca cada canal pelo complemento", () => {
    const p = px(); aplicarEfeito(p, "inverter");
    expect([...p.slice(0, 3)]).toEqual([55, 205, 225]);
  });
  it("sépia puxa para o marrom (R >= G >= B), vibrante satura e desbotado aproxima do cinza", () => {
    const s = px(); aplicarEfeito(s, "sepia"); expect(s[4] >= s[5] && s[5] >= s[6]).toBe(true);
    const v = px(); aplicarEfeito(v, "vibrante"); expect(v[0] - v[2]).toBeGreaterThan(200 - 30);
    const d = px(); aplicarEfeito(d, "desbotado"); expect(Math.abs(d[0] - d[2])).toBeLessThan(200 - 30);
  });
  it("nenhum não mexe", () => { const p = px(); aplicarEfeito(p, "nenhum"); expect([...p]).toEqual([...px()]); });
});

describe("adesivo anda com o painel quando o gabinete abre", () => {
  const grupos = lotes(gabineteModelo({ formato: "mid", lateral: "vidro" }).partes);
  const nomes = (i: number) => grupos[i].subs.map((s) => s.id);
  it.each([
    [[-1, 0, 0], "frente"], [[1, 0, 0], "traseira"], [[0, 1, 0], "topo"], [[0, -1, 0], "fundo"], [[0, 0, 1], "vidro"], [[0, 0, -1], "bandeja"],
  ] as const)("normal %j vai com o painel %s", (normal, painel) => {
    const i = loteDaFace(grupos, [...normal]);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(nomes(i)).toContain(painel);
  });
  it("sem lote naquela direção, fica com a peça (-1)", () => {
    expect(loteDaFace([{ subs: [], explode: [0, 0, 0] }], [1, 0, 0])).toBe(-1);
  });
});

describe("clique: entrada do raio na caixa", () => {
  it("de frente, entra na face +Z exatamente sob o cursor", () => {
    expect(entradaNaCaixa(caixa, [0.3, -0.2, 5], [0, 0, -1])).toEqual({ face: { eixo: 2, sinal: 1 }, ponto: [0.3, -0.2, 1] });
  });
  it("em perspectiva, o ponto é o da superfície, não o de um objeto lá dentro", () => {
    // raio inclinado: entra no topo (+Y) antes de chegar às laterais
    const r = entradaNaCaixa(caixa, [0, 5, 0.5], [0.1, -1, 0])!;
    expect(r.face).toEqual({ eixo: 1, sinal: 1 });
    expect(r.ponto[0]).toBeCloseTo(0.4); expect(r.ponto[1]).toBe(1); expect(r.ponto[2]).toBeCloseTo(0.5);
  });
  it("raio que passa ao lado ou câmera dentro da caixa: null", () => {
    expect(entradaNaCaixa(caixa, [3, 0, 5], [0, 0, -1])).toBeNull();
    expect(entradaNaCaixa(caixa, [0, 0, 0], [0, 0, -1])).toBeNull();
  });
});

describe("adesivo sob um filtro", () => {
  const grupos = lotes(gabineteModelo({ formato: "mid", lateral: "vidro" }).partes);
  const ids = (i: number) => grupos[i].subs.map((s) => s.id);
  it("colado sobre o filtro do topo, vai com o filtro; fora dele, com a chapa do topo", () => {
    const filtro = grupos.flatMap((l) => l.subs).find((s) => s.id === "filtro-topo")!;
    expect(ids(loteDaFace(grupos, [0, 1, 0], [filtro.pos[0], 999, filtro.pos[2]]))).toContain("filtro-topo");
    const topo = grupos.flatMap((l) => l.subs).find((s) => s.id === "topo")!;
    const canto: [number, number, number] = [topo.pos[0] - topo.tam[0] / 2 + 5, 999, topo.pos[2] - topo.tam[2] / 2 + 5];
    expect(ids(loteDaFace(grupos, [0, 1, 0], canto))).toContain("topo");
  });
});

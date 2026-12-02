import { Box3, CylinderGeometry, Group, Mesh, MeshBasicMaterial, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { aioRadiadorModelo } from "./aio";
import type { Vec3 } from "./cena";
import { coolerModelo } from "./cpu";
import { fonteModelo, gabineteModelo } from "./gabinete";
import { alvoDimensoesMm, normalizarCaixaGLTF, urlSeguraHttps } from "./gltf";
import { gpuModelo } from "./gpu";
import { type Modelo, lotes } from "./peca";
import { placaMaeModelo } from "./placa";
import { geometriaPa, geometriaShroud, malhaLote } from "../components/Peca3D";

function aplicar(ponto: Vec3, scale: Vec3, offset: Vec3): Vec3 {
  return [
    ponto[0] * scale[0] + offset[0],
    ponto[1] * scale[1] + offset[1],
    ponto[2] * scale[2] + offset[2],
  ];
}

describe("normalizarCaixaGLTF", () => {
  it("normaliza cubo unitário centrado para specs.dimensoes da GPU", () => {
    const modelo = gpuModelo({ dimensoes: { c: 240, a: 120, l: 40 } });
    expect(modelo.tam).toEqual([240, 40, 120]);
    const { scale, offset } = normalizarCaixaGLTF([-0.5, -0.5, -0.5], [0.5, 0.5, 0.5], modelo.tam);
    expect(scale).toEqual([240, 40, 120]);
    expect(offset).toEqual([0, 0, 0]);
    const pMin = aplicar([-0.5, -0.5, -0.5], scale, offset);
    const pMax = aplicar([0.5, 0.5, 0.5], scale, offset);
    expect(pMin).toEqual([-120, -20, -60]);
    expect(pMax).toEqual([120, 20, 60]);
  });

  it("centraliza e escala modelo assimétrico e fora da origem para gabinete, cooler e placa-mãe", () => {
    const casos: [string, Vec3][] = [
      ["gabinete", gabineteModelo({ dimensoes: { c: 480, a: 491, l: 235 } }).tam],
      ["cooler", coolerModelo({ altura_mm: 165, fans: 2 }).tam],
      ["placa_mae", placaMaeModelo({ form_factor: "ATX" }).tam],
    ];
    const minBruto: Vec3 = [1.5, -2.0, 0.25];
    const maxBruto: Vec3 = [5.5, 6.0, 2.25];

    for (const [, alvo] of casos) {
      const { scale, offset } = normalizarCaixaGLTF(minBruto, maxBruto, alvo);
      const outMin = aplicar(minBruto, scale, offset);
      const outMax = aplicar(maxBruto, scale, offset);
      for (let i = 0; i < 3; i++) {
        expect(outMin[i]).toBeCloseTo(-alvo[i] / 2, 6);
        expect(outMax[i]).toBeCloseTo(alvo[i] / 2, 6);
        expect(outMax[i] - outMin[i]).toBeCloseTo(alvo[i], 6);
      }
    }
  });

  it("protege eixo degenerado sem gerar NaN ou Infinity", () => {
    const { scale, offset } = normalizarCaixaGLTF([2, 0, -1], [2, 4, 1], [100, 80, 40]);
    expect(scale).toEqual([1, 20, 20]);
    expect(offset).toEqual([-2, -40, 0]);
    expect(scale.every(Number.isFinite)).toBe(true);
    expect(offset.every(Number.isFinite)).toBe(true);
  });

  it("alvoDimensoesMm prefere modelo.tam pré-rotação quando disponível", () => {
    const rad = aioRadiadorModelo({ radiador_mm: 360 });
    expect(alvoDimensoesMm({ tam: [rad.tam[1], rad.tam[0], rad.tam[2]], modelo: rad })).toEqual(rad.tam);
    expect(alvoDimensoesMm({ tam: [240, 40, 120] })).toEqual([240, 40, 120]);
  });

  it("urlSeguraHttps aceita apenas URLs https:// válidas", () => {
    expect(urlSeguraHttps("https://example.com/modelo.glb")).toBe("example.com");
    expect(urlSeguraHttps("http://example.com/modelo.glb")).toBeNull();
    expect(urlSeguraHttps("javascript:alert(1)")).toBeNull();
    expect(urlSeguraHttps(null)).toBeNull();
  });

  it("malhaLote separa grupos planos (0) e curvos (1) sem alterar faixas", () => {
    const gpu = gpuModelo({ dimensoes: { c: 240, a: 120, l: 40 } });
    const mistos = lotes(gpu.partes).filter((l) => {
      const m = malhaLote(l);
      return m.misto;
    });
    expect(mistos.length).toBeGreaterThan(0);
    for (const l of mistos) {
      const m = malhaLote(l);
      expect(m.curvo).toBe(false);
      expect(m.geo.groups.length).toBe(l.subs.length);
      const totalVerts = m.geo.groups.reduce((s, g) => s + g.count, 0);
      expect(totalVerts).toBe(m.geo.attributes.position.count);
      expect(m.geo.groups.some((g) => g.materialIndex === 0)).toBe(true);
      expect(m.geo.groups.some((g) => g.materialIndex === 1)).toBe(true);
    }

    const placa = placaMaeModelo({ form_factor: "ATX" });
    const apenasCurvos = lotes(placa.partes).filter((l) => l.subs[0].forma.tipo !== "fan" && malhaLote(l).curvo);
    expect(apenasCurvos.length).toBeGreaterThan(0);
  });
});

function medirCaixaMundoPorVertices(modelo: Modelo, rotacao: Vec3 = [0, 0, 0], spinRad = 0.7): Vec3 {
  const raiz = new Group();
  raiz.rotation.set(rotacao[0], rotacao[1], rotacao[2]);
  const mat = new MeshBasicMaterial();
  const geos: ReturnType<typeof geometriaShroud>[] = [];

  for (const l of lotes(modelo.partes)) {
    const s = l.subs[0];
    const gParte = new Group();
    gParte.position.set(...l.pos);
    if (s.forma.tipo === "fan") {
      const emX = s.forma.eixo === "x";
      const t = emX ? s.tam[0] : s.tam[1];
      const r = Math.min(s.forma.raio, Math.min(s.tam[emX ? 1 : 0], s.tam[2]) / 2);
      const gFan = new Group();
      gFan.rotation.set(emX ? 0 : 0, 0, emX ? -Math.PI / 2 : 0);
      const shroud = geometriaShroud(r, t);
      const hub = new CylinderGeometry(r * 0.32, r * 0.32, t * 0.8, 32);
      const cap = new CylinderGeometry(r * 0.22, r * 0.22, 0.3, 32);
      const pa = geometriaPa(r);
      geos.push(shroud, hub, cap, pa);
      gFan.add(new Mesh(shroud, mat));
      const gSpin = new Group();
      gSpin.rotation.y = spinRad;
      gSpin.add(new Mesh(hub, mat));
      const mCap = new Mesh(cap, mat);
      mCap.position.set(0, -t * 0.4 - 0.15, 0);
      gSpin.add(mCap);
      for (let i = 0; i < s.forma.pas; i++) {
        const mPa = new Mesh(pa, mat);
        mPa.rotation.y = (i / s.forma.pas) * Math.PI * 2;
        gSpin.add(mPa);
      }
      gFan.add(gSpin);
      gParte.add(gFan);
    } else {
      const m = malhaLote(l, false);
      geos.push(m.geo);
      gParte.add(new Mesh(m.geo, mat));
    }
    raiz.add(gParte);
  }

  raiz.updateMatrixWorld(true);
  const caixa = new Box3();
  const v = new Vector3();
  raiz.traverse((obj) => {
    const mesh = obj as Mesh;
    if (!mesh.isMesh) return;
    const pos = mesh.geometry?.attributes?.position;
    if (!pos) return;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      caixa.expandByPoint(v);
    }
  });
  const size = new Vector3();
  caixa.getSize(size);
  for (const g of geos) g.dispose();
  mat.dispose();
  return [size.x, size.y, size.z];
}

describe("geometriaShroud e Box3 por vértice em peças com Fan", () => {
  it("shroud ocupa profundidade exata t e permanece dentro de s.tam com pás giradas", () => {
    const casos: [string, number, number][] = [
      ["CPU 140mm", 68, 25],
      ["Radiador 120mm", 58, 25],
      ["GPU 96mm", 48, 12],
    ];
    for (const [, r, t] of casos) {
      const shroud = geometriaShroud(r, t);
      shroud.computeBoundingBox();
      const b = shroud.boundingBox!;
      expect(b.max.x - b.min.x).toBeCloseTo(2 * r, 3);
      expect(b.max.y - b.min.y).toBeCloseTo(t, 3);
      expect(b.max.z - b.min.z).toBeCloseTo(2 * r, 3);
      shroud.dispose();
    }
  });

  it("medição por vértices mantém modelos com Fan dentro de 1.0 mm de specs/tamMm mesmo com pás girando", () => {
    const nhd15 = coolerModelo({ altura_mm: 168, fans: 2, fan_mm: 140 });
    expect(nhd15.tam).toEqual([96, 144, 168]);
    const nhd15Size = medirCaixaMundoPorVertices(nhd15, [0, 0, 0], 0.73);
    for (let i = 0; i < 3; i++) {
      expect(Math.abs(nhd15Size[i] - nhd15.tam[i])).toBeLessThanOrEqual(1.0);
    }

    const lf3 = aioRadiadorModelo({ radiador_mm: 360, fans: 3, fan_mm: 120 });
    expect(lf3.tam).toEqual([52, 360, 120]);
    const lf3Size = medirCaixaMundoPorVertices(lf3, [Math.PI, 0, 0], 1.15);
    for (let i = 0; i < 3; i++) {
      expect(Math.abs(lf3Size[i] - lf3.tam[i])).toBeLessThanOrEqual(1.0);
    }

    const kraken = aioRadiadorModelo({ radiador_mm: 240, fans: 2, fan_mm: 120 });
    const krakenRotTam: Vec3 = [240, 52, 120];
    const krakenSize = medirCaixaMundoPorVertices(kraken, [Math.PI, 0, Math.PI / 2], 0.52);
    for (let i = 0; i < 3; i++) {
      expect(Math.abs(krakenSize[i] - krakenRotTam[i])).toBeLessThanOrEqual(1.0);
    }

    const rtx5060 = gpuModelo({ dimensoes: { c: 240, a: 120, l: 40 }, fans: 2 });
    expect(rtx5060.tam).toEqual([240, 40, 120]);
    const rtx5060Size = medirCaixaMundoPorVertices(rtx5060, [0, 0, 0], 0.9);
    for (let i = 0; i < 3; i++) {
      expect(Math.abs(rtx5060Size[i] - rtx5060.tam[i])).toBeLessThanOrEqual(1.0);
    }

    const ak400 = coolerModelo({ altura_mm: 155, fans: 1, fan_mm: 120, heatpipes: 4 });
    const ak400Fan = ak400.partes.find((p) => p.forma.tipo === "fan")!;
    expect(ak400Fan.tam).toEqual([25, 120, 120]);
    const ak400FanSize = medirCaixaMundoPorVertices({ tam: ak400Fan.tam, partes: [ak400Fan], estimados: [], ancoras: {} }, [0, 0, 0], 0.41);
    expect(ak400FanSize[0]).toBeCloseTo(25, 3);
    expect(ak400FanSize[1]).toBeLessThanOrEqual(120);
    expect(ak400FanSize[2]).toBeLessThanOrEqual(120);
    const ak400Size = medirCaixaMundoPorVertices(ak400, [0, 0, 0], 0.41);
    expect(ak400Size[1]).toBeCloseTo(124, 2);
    expect(ak400Size[2]).toBeCloseTo(155, 2);

    const lancool = gabineteModelo({ dimensoes: { c: 480, a: 491, l: 235 }, fans_inclusos: 3, lateral: "vidro" });
    const lancoolSize = medirCaixaMundoPorVertices(lancool, [0, 0, 0], 0.61);
    for (let i = 0; i < 3; i++) {
      expect(Math.abs(lancoolSize[i] - lancool.tam[i])).toBeLessThanOrEqual(1.0);
    }

    const psu = fonteModelo({});
    const psuSize = medirCaixaMundoPorVertices(psu, [0, 0, 0], 0.85);
    for (let i = 0; i < 3; i++) {
      expect(Math.abs(psuSize[i] - psu.tam[i])).toBeLessThanOrEqual(1.0);
    }
  });
});

import { describe, expect, it } from "vitest";
import { API, type Cena, ehOfertaUnica, formatarConsumoSerper, linkOferta } from "./api";
import { aioBlocoModelo, aioRadiadorModelo } from "./aio";
import { cabosQueAtravessam, foraDoGabinete, montarCabos, montarCena, posicaoTutorial } from "./cena";
import { brl, quadroEm } from "./formato";
import { coolerModelo, cpuModelo } from "./cpu";
import { fonteModelo, gabineteModelo } from "./gabinete";
import { gpuModelo } from "./gpu";
import { ssdModelo } from "./ssd";
import { type Modelo, type PerfilVisual, atravessam, lotes, progressoExplosao } from "./peca";
import { placaMaeModelo } from "./placa";
import { ramModelo } from "./ram";

const gabinete = (gpu_max: number) => ({
  id: "case", tipo: "gabinete" as const, nome: "Gabinete",
  specs: { dimensoes: { c: 376, a: 292, l: 185 }, gpu_max_mm: gpu_max },
});
const gpu = (comp: number) => ({ id: "gpu", tipo: "gpu" as const, nome: "GPU", specs: { comprimento_mm: comp, slots: 2 } });
const mb = { id: "mb", tipo: "placa_mae" as const, nome: "MB", specs: { form_factor: "ITX" } };

describe("montarCena", () => {
  it("dimensiona pela ficha e marca conflito em vermelho", () => {
    const cena: Cena = { pecas: [gabinete(330), mb, gpu(240)], conflitos: [{ id: "x", itens: ["gpu"], descricao: "", severidade: "atencao" }], passos: [] };
    const caixas = montarCena(cena);
    const g = caixas.find((c) => c.id === "gpu")!;
    expect(g.tam[0]).toBe(240);
    expect(g.conflito).toBe(true);
    expect(caixas.find((c) => c.id === "mb")!.conflito).toBe(false);
  });

  it("GPU maior que o gabinete atravessa a parede na geometria", () => {
    const longa = montarCena({ pecas: [gabinete(330), mb, gpu(400)], conflitos: [], passos: [] });
    expect(foraDoGabinete(longa)).toContain("gpu");
    const curta = montarCena({ pecas: [gabinete(330), mb, gpu(240)], conflitos: [], passos: [] });
    expect(foraDoGabinete(curta)).not.toContain("gpu");
  });
});

describe("posicaoTutorial", () => {
  const cena: Cena = { pecas: [gabinete(330), mb, gpu(240)], conflitos: [], passos: [{ tipo: "placa_mae", texto: "" }, { tipo: "gpu", texto: "" }] };
  const [, placa, placaVideo] = montarCena(cena);
  it("esconde passos futuros e anima o atual até a posição final", () => {
    expect(posicaoTutorial(placaVideo, 0, 0.5)).toBeNull();
    expect(posicaoTutorial(placa, 1, 0)).toEqual(placa.pos);
    expect(posicaoTutorial(placaVideo, 1, 1)).toEqual(placaVideo.pos);
    expect(posicaoTutorial(placaVideo, 1, 0)![2]).toBeGreaterThan(placaVideo.pos[2]);
  });
});

describe("quadroEm", () => {
  it("avança na cadência do FPS médio", () => {
    expect(quadroEm(0, 60, 60)).toBe(0);
    expect(quadroEm(1000, 60, 60)).toBe(60);
    expect(quadroEm(1000, 30, 30)).toBe(30);
  });
  it("o quadro do 1% low segura a imagem por mais tempo", () => {
    // 100 FPS médio, 1% low de 20 FPS: o primeiro quadro de cada bloco dura 50 ms
    expect(quadroEm(40, 100, 20)).toBe(0);
    expect(quadroEm(55, 100, 20)).toBe(1);
  });
});

describe("brl", () => {
  it("formata em reais", () => {
    expect(brl(1234.5).replace(/\s/g, " ")).toBe("R$ 1.234,50");
    expect(brl(null)).toBe("sem preço");
  });
});

describe("ofertas e link no clique final", () => {
  it("monta URL de redirecionamento direto no backend para o clique final", () => {
    const href = linkOferta("case-h5-flow", "Mercado Livre", "https://www.google.com/search?tbm=shop&q=NZXT H5 Flow");
    expect(href).toBe(
      `${API}/ofertas/ir?componente_id=case-h5-flow&loja=Mercado+Livre&url=https%3A%2F%2Fwww.google.com%2Fsearch%3Ftbm%3Dshop%26q%3DNZXT+H5+Flow`,
    );
  });

  it("identifica oferta de loja única sem acusar falso positivo em ausência de preço", () => {
    expect(ehOfertaUnica(1)).toBe(true);
    expect(ehOfertaUnica(0)).toBe(false);
    expect(ehOfertaUnica(2)).toBe(false);
    expect(ehOfertaUnica(null)).toBe(false);
  });

  it("formata o contador diário de créditos Serper", () => {
    expect(formatarConsumoSerper({ data: "2026-11-13", usados: 12, limite: 50, restantes: 38 })).toBe("Créditos Serper hoje: 12/50");
    expect(formatarConsumoSerper({ data: "2026-11-13", usados: 50, limite: 50, restantes: 0 })).toBe("Créditos Serper hoje: 50/50 (limite atingido)");
    expect(formatarConsumoSerper(null)).toBe("");
  });
});

describe("gpuModelo", () => {
  const dentro = (m: ReturnType<typeof gpuModelo>) =>
    m.partes.every((p) => p.pos.every((v, i) => Math.abs(v) + p.tam[i] / 2 <= m.tam[i] / 2 + 0.5));

  it("cabe no envelope da ficha e segue fans e conectores", () => {
    const curta = gpuModelo({ dimensoes: { c: 170, a: 120, l: 40 }, slots: 2, conectores: {} });
    const longa = gpuModelo({ dimensoes: { c: 315, a: 120, l: 60 }, slots: 3, conectores: { "8pin": 3 } });
    expect(curta.tam).toEqual([170, 40, 120]);
    expect(dentro(curta) && dentro(longa)).toBe(true);
    expect(curta.partes.filter((p) => p.forma.tipo === "fan")).toHaveLength(1);
    expect(longa.partes.filter((p) => p.forma.tipo === "fan")).toHaveLength(3);
    expect(longa.partes.filter((p) => /^energia-\d$/.test(p.id))).toHaveLength(3);
    expect(curta.estimados).toContain("fans");
    expect(gpuModelo({ dimensoes: { c: 240, a: 120, l: 40 }, fans: 2, backplate: false }).estimados).toEqual(["eletrônica"]);
    expect(curta.partes.find((p) => p.id === "fan-0")!.fonte).toBe("estimado");
    expect(curta.partes.find((p) => p.id === "pcie-x1")!.fonte).toBe("norma");
  });

  it("nenhuma subpeça atravessa outra, em todo o catálogo de tamanhos", () => {
    // heatpipes passam por dentro das aletas e os fans ficam dentro do furo da tampa: contatos de projeto
    const previsto = (a: string, b: string) => [a, b].some((x) => x.startsWith("heatpipe")) && [a, b].includes("aletas")
      || [a, b].some((x) => x.startsWith("fan-")) && [a, b].includes("shroud");
    for (const specs of [
      { dimensoes: { c: 170, a: 120, l: 40 }, vram_gb: 6, tdp: 70, conectores: {} },
      { dimensoes: { c: 242, a: 120, l: 40 }, vram_gb: 12, tdp: 170, conectores: { "8pin": 1 } },
      { dimensoes: { c: 340, a: 120, l: 60 }, vram_gb: 16, tdp: 320, conectores: { "12V-2x6": 1 } },
      { dimensoes: { c: 315, a: 120, l: 60 }, vram_gb: 16, tdp: 304, conectores: { "8pin": 3 } },
    ]) expect(atravessam(gpuModelo(specs)).filter(([a, b]) => !previsto(a, b))).toEqual([]);
  });

  it("explosão escalonada: abre na ordem, fecha na ordem inversa", () => {
    expect(progressoExplosao(0, 5, 0.2, true)).toBeGreaterThan(progressoExplosao(5, 5, 0.2, true));
    expect(progressoExplosao(5, 5, 2, true)).toBe(1);
    expect(progressoExplosao(5, 5, 0.2, false)).toBeLessThan(progressoExplosao(0, 5, 0.2, false));
    expect(progressoExplosao(0, 5, 2, false)).toBe(0);
  });
});

describe("placa-mãe e memória procedurais", () => {
  const dentro = (m: Modelo) => m.partes.every((p) => p.pos.every((v, i) => Math.abs(v) + p.tam[i] / 2 <= m.tam[i] / 2 + 0.5));

  it("placa-mãe cabe no formato e nada se atravessa, em ATX, mATX e ITX", () => {
    for (const ff of ["ATX", "mATX", "ITX"]) {
      const m = placaMaeModelo({ form_factor: ff, socket: "AM5", slots_ram: ff === "ITX" ? 2 : 4 });
      expect(dentro(m)).toBe(true);
      expect(atravessam(m)).toEqual([]);
      expect(m.partes.filter((p) => /^dimm-\d$/.test(p.id))).toHaveLength(ff === "ITX" ? 2 : 4);
    }
  });

  it("memória segue o JEDEC e o número de módulos", () => {
    const m = ramModelo({ ddr: "DDR5", modulos: 2, altura_mm: 34 }, 19);
    expect(m.tam[1]).toBe(133.35);
    expect(dentro(m)).toBe(true);
    expect(atravessam(m)).toEqual([]);
    expect(m.partes.filter((p) => p.id.endsWith("-pcb"))).toHaveLength(2);
    expect(ramModelo({ modulos: 1, altura_mm: 31 }).partes.some((p) => p.nome === "Dissipador")).toBe(false);
  });

  it("encaixes: pente da GPU cai no slot PCIe e os módulos caem nos slots de memória", () => {
    const cena: Cena = {
      pecas: [gabinete(400), { id: "mb", tipo: "placa_mae", nome: "MB", specs: { form_factor: "mATX", slots_ram: 4 } }, gpu(240),
        { id: "ram", tipo: "memoria", nome: "RAM", specs: { ddr: "DDR5", modulos: 2, altura_mm: 34 } }],
      conflitos: [], passos: [],
    };
    const cx = montarCena(cena);
    const de = (id: string) => cx.find((c) => c.id === id)!;
    const mundo = (id: string, sub: string) => { const c = de(id), p = c.modelo!.partes.find((s) => s.id === sub)!; return p.pos.map((v, i) => v + c.pos[i]); };
    const slot = mundo("mb", "pcie-0"), pente = mundo("gpu", "pcie-x16");
    expect(pente[1]).toBeCloseTo(slot[1], 5);
    expect(Math.abs(pente[2] - slot[2])).toBeLessThan(4);          // pente dentro da altura do slot
    expect(mundo("ram", "m0-pcb")[0]).toBeCloseTo(mundo("mb", "dimm-3")[0], 5);
    expect(mundo("ram", "m1-pcb")[0]).toBeCloseTo(mundo("mb", "dimm-1")[0], 5);
    expect(foraDoGabinete(cx)).toEqual([]);
  });
});

describe("CPU e cooler procedurais", () => {
  const dentro = (m: Modelo) => m.partes.every((p) => p.pos.every((v, i) => Math.abs(v) + p.tam[i] / 2 <= m.tam[i] / 2 + 0.5));

  it("CPU segue o encapsulamento do soquete", () => {
    for (const socket of ["AM4", "AM5", "LGA1700"]) {
      const m = cpuModelo({ socket, nucleos: 6 });
      expect(dentro(m)).toBe(true);
      expect(atravessam(m)).toEqual([]);
    }
    expect(cpuModelo({ socket: "LGA1700" }).tam.slice(0, 2)).toEqual([37.5, 45]);
    expect(cpuModelo({ socket: "AM4" }).partes[0].nome).toBe("Pinos (PGA)");
  });

  it("cooler tem a altura da ficha e só os heatpipes atravessam as aletas", () => {
    for (const specs of [{ altura_mm: 155, tdp_suportado: 220 }, { altura_mm: 125, tdp_suportado: 130 }, { altura_mm: 165, tdp_suportado: 260, fans: 2 }]) {
      const m = coolerModelo(specs);
      expect(m.tam[2]).toBe(specs.altura_mm);
      expect(dentro(m)).toBe(true);
      expect(atravessam(m).filter(([a, b]) => !(a === "aletas" && b.startsWith("heatpipe")))).toEqual([]);
      expect(m.partes.filter((p) => p.forma.tipo === "fan")).toHaveLength(specs.fans ?? 1);
    }
  });

  it("cooler apoia na tampa da CPU, que apoia no soquete", () => {
    const cx = montarCena({ pecas: [gabinete(400), mb, { id: "cpu", tipo: "cpu", nome: "CPU", specs: { socket: "AM5" } },
      { id: "cooler", tipo: "cooler", nome: "Cooler", specs: { refrigeracao: "ar", altura_mm: 155 } }], conflitos: [], passos: [] });
    const c = cx.find((p) => p.id === "cpu")!, k = cx.find((p) => p.id === "cooler")!;
    expect(k.pos[2] - k.tam[2] / 2).toBeCloseTo(c.pos[2] + c.tam[2] / 2, 5);
  });
});

describe("SSD, fonte e gabinete procedurais", () => {
  const dentro = (m: Modelo) => m.partes.every((p) => p.pos.every((v, i) => Math.abs(v) + p.tam[i] / 2 <= m.tam[i] / 2 + 0.5));
  const limpo = (m: Modelo, previsto: (a: string, b: string) => boolean = () => false) => atravessam(m).filter(([a, b]) => !previsto(a, b));

  it("SSD M.2 2280 segue a norma", () => {
    const m = ssdModelo({ interface: "M.2", capacidade_gb: 2000 });
    expect(m.tam).toEqual([80, 22, 3]);
    expect(dentro(m)).toBe(true);
    expect(limpo(m)).toEqual([]);
    expect(m.partes.filter((p) => p.id.startsWith("nand"))).toHaveLength(3);
  });

  it("fonte ATX e SFX cabem na ficha; só o fan fica dentro do furo da chapa", () => {
    for (const dimensoes of [{ c: 150, a: 86, l: 140 }, { c: 125, a: 63.5, l: 100 }, { c: 180, a: 86, l: 150 }]) {
      const m = fonteModelo({ dimensoes, potencia_w: 650, conectores: { "8pin": 2 } });
      expect(dentro(m)).toBe(true);
      expect(limpo(m, (a, b) => [a, b].includes("fan") && [a, b].includes("base"))).toEqual([]);
    }
  });

  it("gabinete: chapas fecham o volume da ficha e os fans seguem fans_inclusos", () => {
    for (const [dimensoes, fans] of [[{ c: 480, a: 491, l: 235 }, 3], [{ c: 376, a: 292, l: 185 }, 1], [{ c: 430, a: 450, l: 210 }, 0]] as const) {
      const m = gabineteModelo({ dimensoes, fans_inclusos: fans });
      expect(dentro(m)).toBe(true);
      expect(limpo(m)).toEqual([]);
      expect(m.partes.filter((p) => p.forma.tipo === "fan")).toHaveLength(fans);
    }
  });
});

describe("cabos", () => {
  const cena: Cena = { conflitos: [], passos: [], pecas: [
    { id: "case", tipo: "gabinete", nome: "Case", specs: { dimensoes: { c: 480, a: 491, l: 235 }, fans_inclusos: 3 } },
    { id: "mb", tipo: "placa_mae", nome: "MB", specs: { form_factor: "mATX", socket: "AM5", slots_ram: 4 } },
    { id: "cpu", tipo: "cpu", nome: "CPU", specs: { socket: "AM5" } },
    { id: "cooler", tipo: "cooler", nome: "Cooler", specs: { refrigeracao: "ar", altura_mm: 155 } },
    { id: "gpu", tipo: "gpu", nome: "GPU", specs: { dimensoes: { c: 290, a: 120, l: 60 }, conectores: { "8pin": 2 } } },
    { id: "psu", tipo: "fonte", nome: "PSU", specs: { dimensoes: { c: 150, a: 86, l: 140 }, conectores: { "8pin": 2 } } },
  ] };
  const caixas = montarCena(cena), cabos = montarCabos(caixas);

  it("liga fonte à placa-mãe e à GPU; fans e painel frontal à placa", () => {
    expect(cabos.map((c) => c.id).sort()).toEqual(["cabo-atx24", "cabo-audio", "cabo-eps", "cabo-fan-cpu", "cabo-fan-frontal-0", "cabo-fan-frontal-1",
      "cabo-fan-traseiro", "cabo-gpu-0", "cabo-gpu-1", "cabo-painel", "cabo-usb2"]);
    const gab = caixas[0];
    for (const c of cabos) for (const p of c.pontos) p.forEach((v, i) => expect(Math.abs(v)).toBeLessThanOrEqual(gab.tam[i] / 2));
    expect(gab.modelo!.partes.find((p) => p.id === "cobertura")!.forma).toMatchObject({ tipo: "placa", furos: { length: 4 } });
  });

  it("nenhum cabo atravessa uma peça (fora da chegada aos próprios conectores)", () => {
    expect(cabosQueAtravessam(caixas, cabos)).toEqual([]);
    for (const c of cabos) {
      const total = c.pontos.slice(1).reduce((s, p, i) => s + Math.hypot(...p.map((v, k) => v - c.pontos[i][k])), 0);
      let andado = 0;
      for (let i = 1; i < c.pontos.length; i++) {
        const a = c.pontos[i - 1], b = c.pontos[i], seg = Math.hypot(...b.map((v, k) => v - a[k]));
        for (let d = 0; d <= seg; d += 4) {
          const pt = a.map((v, k) => v + ((b[k] - v) * d) / seg), pos = andado + d;
          const perto = pos < 60 || total - pos < 60;
          const bate = caixas.filter((x) => x.tipo !== "gabinete" && !(perto && (x.id === c.de || x.id === c.para)))
            .filter((x) => pt.every((v, k) => Math.abs(v - x.pos[k]) < x.tam[k] / 2 - 0.5)).map((x) => x.id);
          expect([c.id, bate]).toEqual([c.id, []]);
        }
        andado += seg;
      }
    }
  });
});

describe("perfis visuais nos geradores", () => {
  const dentro = (m: Modelo) => m.partes.every((p) => p.pos.every((v, i) => Math.abs(v) + p.tam[i] / 2 <= m.tam[i] / 2 + 0.5));
  const sub = (m: Modelo, id: string) => m.partes.find((p) => p.id === id);

  const perfis: Record<string, PerfilVisual> = {
    "nvidia/founders-edition": {
      chave: "nvidia/founders-edition", tipo: "gpu", fonte: "https://www.nvidia.com/en-us/geforce/graphics-cards/40-series/rtx-4070-family/",
      conector_padrao: "12VHPWR", backplate: true,
      led: { cor: "#f4f7fb", estilo: "logo", intensidade: 0.8 },
      geometria: { shroud: "flow-through", backplate_estilo: "ventilado", fan_estilo: "axial-ring", conector_pos: "central-inclinado" },
    },
    "asus/tuf-gaming": {
      chave: "asus/tuf-gaming", tipo: "gpu", fonte: "https://www.asus.com/motherboards-components/graphics-cards/tuf-gaming/tuf-rtx4070tis-o16g-gaming/",
      conector_padrao: "12VHPWR", backplate: true,
      led: { cor: "#f5b82e", estilo: "barra", intensidade: 1.0 },
      geometria: { shroud: "angular", backplate_estilo: "ventilado", fan_estilo: "axial-ring", conector_pos: "borda" },
    },
    "msi/ventus": {
      chave: "msi/ventus", tipo: "gpu", fonte: "https://storage-asset.msi.com/datasheet/vga/global/GeForce-RTX-4070-VENTUS-2X-12G-OC.pdf",
      conector_padrao: "8pin", backplate: true, led: null,
      geometria: { shroud: "dois-tons", backplate_estilo: "escovado", fan_estilo: "torx", conector_pos: "borda" },
    },
    "noctua/nh-d15": {
      chave: "noctua/nh-d15", tipo: "cooler", fonte: "https://www.noctua.at/en/products/nh-d15-g2", led: null,
      geometria: { tampa_estilo: "torre-dupla" },
    },
    "deepcool/ak-series": {
      chave: "deepcool/ak-series", tipo: "cooler", fonte: "https://www.deepcool.com/products/Cooling/cpuaircoolers/AK400-Performance-CPU-Cooler/2021/15222.shtml", led: null,
      geometria: { tampa_estilo: "matriz" },
    },
    "arctic/liquid-freezer": {
      chave: "arctic/liquid-freezer", tipo: "cooler", fonte: "https://www.arctic.de/en/Liquid-Freezer-III-360/ACFRE00136A",
      led: { cor: "#4da6ff", estilo: "anel", intensidade: 0.9 },
      geometria: { tampa_estilo: "bomba-anel" },
    },
    "lian-li/lancool": {
      chave: "lian-li/lancool", tipo: "gabinete", fonte: "https://lian-li.com/product/lancool-216/", led: null,
      geometria: { frente: "malha", lateral: "vidro", barra_cabos: false },
    },
    "nzxt/h-flow": {
      chave: "nzxt/h-flow", tipo: "gabinete", fonte: "https://nzxt.com/pt-intl/products/h5-flow", led: null,
      geometria: { frente: "perfurada", lateral: "vidro", barra_cabos: true },
    },
    "asus/prime": {
      chave: "asus/prime", tipo: "placa_mae", fonte: "https://www.asus.com/motherboards-components/motherboards/prime/prime-b650m-a-ii/", led: null,
      geometria: { vrm_estilo: "prata" },
    },
    "gigabyte/gaming-x": {
      chave: "gigabyte/gaming-x", tipo: "placa_mae", fonte: "https://www.gigabyte.com/Motherboard/B650-GAMING-X-AX-rev-10-11-12", led: null,
      geometria: { vrm_estilo: "robusto" },
    },
  };

  it("perfil null ou undefined devolve Modelo idêntico ao padrão em todos os geradores", () => {
    const gpuSpecs = { dimensoes: { c: 290, a: 120, l: 50 }, conectores: { "8pin": 2 } };
    expect(gpuModelo(gpuSpecs, null)).toEqual(gpuModelo(gpuSpecs));
    expect(gpuModelo(gpuSpecs, undefined)).toEqual(gpuModelo(gpuSpecs));

    const coolerSpecs = { altura_mm: 155, tdp_suportado: 220, heatpipes: 4, fans: 1 };
    expect(coolerModelo(coolerSpecs, null)).toEqual(coolerModelo(coolerSpecs));
    expect(coolerModelo(coolerSpecs, undefined)).toEqual(coolerModelo(coolerSpecs));

    const aioSpecs = { refrigeracao: "aio", radiador_mm: 240, fans: 2 };
    expect(aioBlocoModelo(aioSpecs, null)).toEqual(aioBlocoModelo(aioSpecs));
    expect(aioBlocoModelo(aioSpecs, undefined)).toEqual(aioBlocoModelo(aioSpecs));
    expect(aioRadiadorModelo(aioSpecs, null)).toEqual(aioRadiadorModelo(aioSpecs));
    expect(aioRadiadorModelo(aioSpecs, undefined)).toEqual(aioRadiadorModelo(aioSpecs));

    const gabSpecs = { dimensoes: { c: 480, a: 491, l: 235 }, fans_inclusos: 3 };
    expect(gabineteModelo(gabSpecs, [], [], undefined, null)).toEqual(gabineteModelo(gabSpecs));
    expect(gabineteModelo(gabSpecs, [], [], undefined, undefined)).toEqual(gabineteModelo(gabSpecs));

    const mbSpecs = { form_factor: "ATX", socket: "AM5", m2_dissipador: true };
    expect(placaMaeModelo(mbSpecs, null)).toEqual(placaMaeModelo(mbSpecs));
    expect(placaMaeModelo(mbSpecs, undefined)).toEqual(placaMaeModelo(mbSpecs));
  });

  it("todos os 10 perfis respeitam envelope ±0.5 mm e não possuem subpeças atravessando outras", () => {
    const gpuExcl = (a: string, b: string) => [a, b].some((x) => x.startsWith("heatpipe")) && [a, b].includes("aletas")
      || [a, b].some((x) => x.startsWith("fan-")) && [a, b].includes("shroud");
    for (const chave of ["nvidia/founders-edition", "asus/tuf-gaming", "msi/ventus"]) {
      for (const specs of [
        { dimensoes: { c: 240, a: 120, l: 40 }, conectores: { "8pin": 1 } },
        { dimensoes: { c: 320, a: 130, l: 60 }, fans: 3 },
      ]) {
        const m = gpuModelo(specs, perfis[chave]);
        expect([chave, dentro(m)]).toEqual([chave, true]);
        expect([chave, atravessam(m).filter(([a, b]) => !gpuExcl(a, b))]).toEqual([chave, []]);
      }
    }

    for (const chave of ["noctua/nh-d15", "deepcool/ak-series"]) {
      const m = coolerModelo({ altura_mm: 165, tdp_suportado: 250, fans: 2, fan_mm: 140, heatpipes: 6 }, perfis[chave]);
      expect([chave, dentro(m)]).toEqual([chave, true]);
      expect([chave, atravessam(m).filter(([a, b]) => !(a === "aletas" && b.startsWith("heatpipe")))]).toEqual([chave, []]);
    }

    const bloco = aioBlocoModelo({ radiador_mm: 360 }, perfis["arctic/liquid-freezer"]);
    const rad = aioRadiadorModelo({ radiador_mm: 360, fans: 3 }, perfis["arctic/liquid-freezer"]);
    expect(dentro(bloco) && dentro(rad)).toBe(true);
    expect(atravessam(bloco)).toEqual([]);
    expect(atravessam(rad)).toEqual([]);

    for (const chave of ["lian-li/lancool", "nzxt/h-flow"]) {
      for (const dimensoes of [{ c: 480, a: 491, l: 235 }, { c: 387, a: 381, l: 230 }]) {
        const m = gabineteModelo({ dimensoes, fans_inclusos: 3 }, [{ x: 0, z: 0 }], [], undefined, perfis[chave]);
        expect([chave, dentro(m)]).toEqual([chave, true]);
        expect([chave, atravessam(m)]).toEqual([chave, []]);
      }
    }

    for (const chave of ["asus/prime", "gigabyte/gaming-x"]) {
      for (const ff of ["ATX", "mATX", "ITX"]) {
        const m = placaMaeModelo({ form_factor: ff, socket: "AM5", m2_dissipador: true, slots_ram: ff === "ITX" ? 2 : 4 }, perfis[chave]);
        expect([chave, ff, dentro(m)]).toEqual([chave, ff, true]);
        expect([chave, ff, atravessam(m)]).toEqual([chave, ff, []]);
      }
    }
  });

  it("geometria declarativa diferencia cada linha de produto e separa lotes LED", () => {
    const specsGpu = { dimensoes: { c: 300, a: 120, l: 50 }, fans: 2 };
    const fe = gpuModelo(specsGpu, perfis["nvidia/founders-edition"]);
    const tuf = gpuModelo(specsGpu, perfis["asus/tuf-gaming"]);
    const ventus = gpuModelo(specsGpu, perfis["msi/ventus"]);

    expect(sub(fe, "backplate-grade")).toBeDefined();
    expect(sub(fe, "shroud-ponte")).toBeDefined();
    expect(sub(fe, "led-gpu")?.tom).toBe("led");
    expect(sub(fe, "energia-0")?.nome).toContain("12VHPWR");
    expect(sub(fe, "energia-0")!.pos[0]).toBeGreaterThan(sub(tuf, "energia-0")!.pos[0]);
    expect(sub(fe, "fan-0")!.forma).toMatchObject({ tipo: "fan", pas: 11 });

    expect(sub(tuf, "shroud")!.tam[2]).toBeLessThan(sub(ventus, "shroud")!.tam[2]);
    expect(sub(tuf, "led-gpu")?.tom).toBe("led");
    expect(sub(ventus, "backplate-friso-0")).toBeDefined();
    expect(sub(ventus, "shroud-parede-0")?.tom).toBe("mid");
    expect(sub(ventus, "fan-0")!.forma).toMatchObject({ tipo: "fan", pas: 7 });
    expect(sub(ventus, "led-gpu")).toBeUndefined();
    expect(lotes(fe.partes).some((l) => l.subs.every((s) => s.tom === "led"))).toBe(true);

    const noctua = coolerModelo({ altura_mm: 168, fans: 2 }, perfis["noctua/nh-d15"]);
    expect(sub(noctua, "tampa")).toBeUndefined();
    expect(sub(noctua, "tampa-0")).toBeDefined();
    expect(sub(noctua, "tampa-1")).toBeDefined();
    expect(sub(noctua, "heatpipe-ponta-0")).toBeDefined();

    const deepcool = coolerModelo({ altura_mm: 155, fans: 1 }, perfis["deepcool/ak-series"]);
    expect(sub(deepcool, "tampa")).toBeDefined();
    expect(sub(deepcool, "tampa-matriz")?.forma.tipo).toBe("grade");

    const arcticBloco = aioBlocoModelo({}, perfis["arctic/liquid-freezer"]);
    const arcticRad = aioRadiadorModelo({ radiador_mm: 360 }, perfis["arctic/liquid-freezer"]);
    expect(sub(arcticBloco, "anel")?.tom).toBe("led");
    expect(sub(arcticBloco, "tampa-miolo")).toBeDefined();
    expect(sub(arcticRad, "led-radiador")?.tom).toBe("led");

    const lancool = gabineteModelo({ dimensoes: { c: 480, a: 491, l: 235 }, fans_inclusos: 3 }, [], [], undefined, perfis["lian-li/lancool"]);
    const hflow = gabineteModelo({ dimensoes: { c: 446, a: 464, l: 227 }, fans_inclusos: 2 }, [], [], undefined, perfis["nzxt/h-flow"]);
    expect(sub(lancool, "barra-cabos")).toBeUndefined();
    expect(sub(hflow, "barra-cabos")).toBeDefined();
    expect(sub(lancool, "entrada-ar")!.tam[2]).toBeGreaterThan(sub(hflow, "entrada-ar")!.tam[2]);

    const prime = placaMaeModelo({ form_factor: "ATX", m2_dissipador: true }, perfis["asus/prime"]);
    const gamingX = placaMaeModelo({ form_factor: "ATX", m2_dissipador: true }, perfis["gigabyte/gaming-x"]);
    expect(sub(prime, "vrm-lateral")?.tom).toBe("metal");
    expect(sub(prime, "m2-dissipador")?.tom).toBe("metal");
    expect(sub(gamingX, "vrm-lateral")?.tom).toBe("lo");
    expect(sub(gamingX, "vrm-lateral")!.tam).toEqual([18, 96, 30]);
    expect(sub(gamingX, "m2-dissipador")?.tam[2]).toBe(5);
    const placaLed = placaMaeModelo({ form_factor: "ATX" }, { ...perfis["gigabyte/gaming-x"], led: { cor: "#ff7a29", estilo: "barra", intensidade: 1 } });
    expect(sub(placaLed, "led-placa")?.tom).toBe("led");

    const itxLed = placaMaeModelo({ form_factor: "ITX", socket: "AM5", slots_ram: 2 }, { ...perfis["asus/prime"], led: { cor: "#ff7a29", estilo: "barra", intensidade: 1 } });
    expect(sub(itxLed, "led-placa")?.tom).toBe("led");
    expect(dentro(itxLed)).toBe(true);
    expect(atravessam(itxLed)).toEqual([]);
  });

  it("coolerModelo com fan 92 mm e 7-8 heatpipes cabe no envelope ±0.5 mm e sem atravessamentos", () => {
    for (const specs of [
      { altura_mm: 130, fan_mm: 92, heatpipes: 7 },
      { altura_mm: 130, fan_mm: 92, heatpipes: 8 },
      { altura_mm: 135, heatpipes: 8 },
    ]) {
      const m = coolerModelo(specs);
      expect(m.partes.filter((p) => p.id.startsWith("heatpipe-"))).toHaveLength(specs.heatpipes);
      expect(dentro(m)).toBe(true);
      expect(atravessam(m).filter(([a, b]) => !(a === "aletas" && b.startsWith("heatpipe")))).toEqual([]);
    }
  });
});

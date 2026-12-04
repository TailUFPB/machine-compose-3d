// Perfis visuais, snapshots por perfil, verificação dimensional via __MC3D_INSPECT__, GLTF opcional + fallback,
// UX 3D (seleção montada, explosão 0-100%, LED, legenda, chips de conflito, perda/recuperação de WebGL) e layout 390 px.
import { type Page, expect, test } from "@playwright/test";
import {
  API,
  PERFIS_PRINCIPAIS,
  abrirCena,
  criarBuild,
  criarGlbCuboMinimo,
  esperarCameraEstavel,
  irParaVista,
} from "./apoio";

interface PerfilVisualDados {
  chave?: string;
  tipo?: string;
  herda?: string | null;
  fonte?: string;
  conector_padrao?: string | null;
  slots_tipicos?: number | string | number[] | null;
  backplate?: boolean | null;
  paleta?: Record<string, string> | null;
  acabamento?: Record<string, { metalness?: number; roughness?: number }> | null;
  led?: { cor: string; estilo?: string; intensidade?: number } | null;
  geometria?: Record<string, unknown> | null;
  modelo?: {
    url: string;
    licenca: string;
    autor: string;
    fonte_url: string;
    tamanho_bytes: number;
    revisado: boolean;
  } | null;
}

interface PerfisApiResposta {
  arquiteturas: Record<string, PerfilVisualDados>;
  perfis: Record<string, PerfilVisualDados>;
}

interface PecaCenaDados {
  id: string;
  tipo: string;
  nome: string;
  specs: Record<string, any>;
  origem?: Record<string, string>;
  perfil_visual?: PerfilVisualDados | null;
}

interface CenaApiDados {
  pecas: PecaCenaDados[];
  conflitos: { id: string; itens: string[]; descricao: string; severidade: string }[];
  passos: { tipo: string; texto: string }[];
  folgas?: { id: string; peca: string; tamanho_mm: number; limite_mm: number; sobra_mm: number; estado: string }[];
  fluxo?: unknown;
}

interface InspecaoPeca {
  id: string;
  name?: string;
  perfil?: string | null;
  tamMm: [number, number, number];
  sizeMm: [number, number, number];
}

const GPU_PADRAO = "rtx-5060-8g";

const PERFIS_OBRIGATORIOS = [
  "nvidia/founders-edition",
  "asus/tuf-gaming",
  "msi/ventus",
  "noctua/nh-d15",
  "deepcool/ak-series",
  "arctic/liquid-freezer",
  "lian-li/lancool",
  "nzxt/h-flow",
  "asus/prime",
  "gigabyte/gaming-x",
] as const;

const ARQUITETURAS_OBRIGATORIAS = [
  "nvidia-rtx-30",
  "nvidia-rtx-40",
  "nvidia-rtx-50",
  "amd-rdna-2",
  "amd-rdna-3",
  "amd-rdna-4",
] as const;

const TIPO_DO_PERFIL: Record<(typeof PERFIS_PRINCIPAIS)[number], "gpu" | "cooler" | "gabinete" | "placa_mae"> = {
  "nvidia/founders-edition": "gpu",
  "asus/tuf-gaming": "gpu",
  "msi/ventus": "gpu",
  "noctua/nh-d15": "cooler",
  "lian-li/lancool": "gabinete",
  "asus/prime": "placa_mae",
};

const slugDe = (chave: string) => chave.replaceAll("/", "-");

async function lerInspecao(page: Page): Promise<InspecaoPeca[]> {
  const bruto = await page.evaluate(() => {
    const fn = (window as unknown as { __MC3D_INSPECT__?: () => unknown }).__MC3D_INSPECT__;
    return typeof fn === "function" ? fn() : null;
  });
  expect(bruto, "window.__MC3D_INSPECT__() deve estar disponível").toBeTruthy();

  const lista: InspecaoPeca[] = Array.isArray(bruto)
    ? bruto
    : Object.entries(bruto as Record<string, Omit<InspecaoPeca, "id">>).map(([id, v]) => ({ id, ...v }));
  expect(lista.length).toBeGreaterThan(0);
  return lista;
}

function conferirCaixa(
  inspecao: InspecaoPeca[],
  pecaId: string,
  esperadoMm?: Partial<[number, number, number]>,
  toleranciaMm = 1.0,
) {
  const item = inspecao.find((x) => x.id === pecaId || x.name === `peca-${pecaId}`);
  expect(item, `peça ${pecaId} presente em __MC3D_INSPECT__`).toBeDefined();
  for (let i = 0; i < 3; i++) {
    expect(Number.isFinite(item!.sizeMm[i])).toBe(true);
    expect(item!.sizeMm[i]).toBeGreaterThan(0);
    expect(Math.abs(item!.sizeMm[i] - item!.tamMm[i])).toBeLessThanOrEqual(toleranciaMm);
    const exp = esperadoMm?.[i];
    if (exp !== undefined) {
      expect(Math.abs(item!.tamMm[i] - exp)).toBeLessThanOrEqual(toleranciaMm);
      expect(Math.abs(item!.sizeMm[i] - exp)).toBeLessThanOrEqual(toleranciaMm);
    }
  }
  return item!;
}

async function selecionarPecaNoCanvas(page: Page, hasTouch: boolean): Promise<string> {
  const cena = page.getByTestId("cena");
  await cena.locator("canvas").scrollIntoViewIfNeeded();
  const caixa = (await cena.locator("canvas").boundingBox())!;
  for (const fy of [0.5, 0.42, 0.58, 0.36, 0.64]) {
    for (const fx of [0.5, 0.42, 0.58, 0.36, 0.64]) {
      const x = caixa.x + caixa.width * fx;
      const y = caixa.y + caixa.height * fy;
      if (hasTouch) {
        await page.touchscreen.tap(x, y);
        await page.waitForTimeout(150);
        await page.touchscreen.tap(x, y);
      } else {
        await page.mouse.click(x, y);
      }
      await page.waitForTimeout(150);
      const aberta = await cena.getAttribute("data-aberta");
      if (aberta) return aberta;
    }
  }
  throw new Error("nenhum ponto da grade selecionou uma peça no canvas");
}

test.describe("API e seed de perfis visuais", () => {
  test("GET /perfis-visuais retorna arquiteturas RTX/RDNA, 10 perfis obrigatórios e fontes HTTPS", async ({ request }) => {
    const resp = await request.get(`${API}/perfis-visuais`);
    expect(resp.ok()).toBe(true);
    const dados = (await resp.json()) as PerfisApiResposta;

    const chavesArq = Object.keys(dados.arquiteturas);
    for (const trecho of ARQUITETURAS_OBRIGATORIAS) {
      expect(chavesArq.some((k) => k.includes(trecho)), `arquitetura ${trecho}`).toBe(true);
    }
    for (const [chave, arq] of Object.entries(dados.arquiteturas)) {
      expect(arq.fonte, `fonte da arquitetura ${chave}`).toMatch(/^https:\/\//);
    }

    for (const chave of PERFIS_OBRIGATORIOS) {
      const p = dados.perfis[chave];
      expect(p, `perfil ${chave}`).toBeDefined();
      expect(p.fonte, `fonte de ${chave}`).toMatch(/^https:\/\//);
      if (p.modelo) {
        expect(p.modelo.tamanho_bytes).toBeLessThanOrEqual(2_097_152);
        expect(p.modelo.revisado).toBe(true);
        expect(p.modelo.licenca).toBeTruthy();
        expect(p.modelo.autor).toBeTruthy();
        expect(p.modelo.fonte_url).toMatch(/^https:\/\//);
      }
    }

    for (const gpuChave of ["nvidia/founders-edition", "asus/tuf-gaming", "msi/ventus"]) {
      const p = dados.perfis[gpuChave];
      expect(p.conector_padrao, `${gpuChave}.conector_padrao herdado`).toBeTruthy();
      expect(p.slots_tipicos, `${gpuChave}.slots_tipicos herdado`).toBeTruthy();
      expect(typeof p.backplate, `${gpuChave}.backplate herdado`).toBe("boolean");
    }
  });

  test("GET /builds/{id}/cena expõe perfil_visual resolvido e fallback null", async ({ request }) => {
    const compResp = await request.get(`${API}/componentes`);
    expect(compResp.ok()).toBe(true);
    const catalogo = (await compResp.json()) as { id: string; tipo: string; perfil_visual?: string | null }[];
    const comPerfil = catalogo.filter((c) => Boolean(c.perfil_visual));
    const semPerfil = catalogo.filter((c) => c.perfil_visual == null);
    expect(comPerfil.length).toBeGreaterThan(0);
    expect(semPerfil.length).toBeGreaterThan(0);

    const perfisResp = await request.get(`${API}/perfis-visuais`);
    const perfisDados = (await perfisResp.json()) as PerfisApiResposta;

    const umPorTipo = ["gpu", "cooler", "gabinete", "placa_mae"]
      .map((t) => comPerfil.find((c) => c.tipo === t)?.id)
      .filter((x): x is string => Boolean(x));
    expect(umPorTipo.length).toBeGreaterThan(0);

    const id = await criarBuild(request, umPorTipo);
    const cenaResp = await request.get(`${API}/builds/${id}/cena`);
    expect(cenaResp.ok()).toBe(true);
    const cena = (await cenaResp.json()) as CenaApiDados;

    const resolvidos = cena.pecas.filter((p) => p.perfil_visual != null);
    const nulos = cena.pecas.filter((p) => p.perfil_visual === null);
    expect(resolvidos.length).toBeGreaterThan(0);
    expect(nulos.length).toBeGreaterThan(0);

    for (const p of resolvidos) {
      expect(p.perfil_visual!.chave).toBeTruthy();
      expect(p.perfil_visual!.fonte).toMatch(/^https:\/\//);
      expect(perfisDados.perfis[p.perfil_visual!.chave!]).toBeDefined();
    }
  });

  test("POST /builds/{id}/cena/previa troca perfil na prévia sem mutar a build", async ({ request }) => {
    const compResp = await request.get(`${API}/componentes`);
    const catalogo = (await compResp.json()) as { id: string; tipo: string; perfil_visual?: string | null }[];
    const gpusComPerfil = catalogo.filter((c) => c.tipo === "gpu" && Boolean(c.perfil_visual) && c.id !== GPU_PADRAO);
    const candidata = gpusComPerfil[0] ?? catalogo.find((c) => c.tipo === "gpu" && c.id !== GPU_PADRAO)!;

    const id = await criarBuild(request);
    const antesCena = (await (await request.get(`${API}/builds/${id}/cena`)).json()) as CenaApiDados;
    const gpuAntes = antesCena.pecas.find((p) => p.tipo === "gpu")!;

    const previaResp = await request.post(`${API}/builds/${id}/cena/previa`, {
      data: { de: gpuAntes.id, para: candidata.id },
    });
    expect(previaResp.ok()).toBe(true);
    const previaCena = (await previaResp.json()) as CenaApiDados;
    const gpuPrevia = previaCena.pecas.find((p) => p.id === candidata.id)!;
    expect(gpuPrevia).toBeDefined();
    if (candidata.perfil_visual) {
      expect(gpuPrevia.perfil_visual?.chave).toBe(candidata.perfil_visual);
    } else {
      expect(gpuPrevia.perfil_visual).toBeNull();
    }

    const depoisCena = (await (await request.get(`${API}/builds/${id}/cena`)).json()) as CenaApiDados;
    expect(depoisCena.pecas.find((p) => p.tipo === "gpu")?.id).toBe(gpuAntes.id);
    expect(depoisCena.pecas.some((p) => p.id === candidata.id)).toBe(false);
  });

  test("POST /perfis-visuais é recusado por ser somente leitura", async ({ request }) => {
    const resp = await request.post(`${API}/perfis-visuais`, {
      data: { chave: "teste/nao-permitido", fonte: "https://example.com" },
    });
    expect(resp.ok()).toBe(false);
    expect([404, 405]).toContain(resp.status());
  });
});

// Os controles e a janela de peças ficam por cima do canvas: o snapshot é só da peça renderizada.
const SO_CANVAS = ".cena-barra, .cena-rodape, .janela-painel, .etiqueta, .legenda, .editor-adesivo { visibility: hidden !important; }";

test.describe("snapshots e dimensões por perfil", () => {
  for (const chave of PERFIS_PRINCIPAIS) {
    test(`perfil ${chave}: snapshot visual e bounding box contra specs.dimensoes`, async ({
      page,
      request,
      browserName,
    }, testInfo) => {
      const tipo = TIPO_DO_PERFIL[chave];
      const trocas =
        tipo === "cooler"
          ? ["case-lancool-216", "clr-nhd15"]
          : tipo === "gabinete"
            ? ["case-lancool-216"]
            : [];
      const id = await criarBuild(request, trocas);
      const perfisResp = await request.get(`${API}/perfis-visuais`);
      const { perfis } = (await perfisResp.json()) as PerfisApiResposta;
      const perfil = perfis[chave];
      expect(perfil).toBeDefined();

      let pecaAlvo: PecaCenaDados | undefined;
      await page.route(`**/builds/${id}/cena`, async (route) => {
        const resp = await route.fetch();
        const json = (await resp.json()) as CenaApiDados;
        json.pecas = json.pecas.map((p) => {
          if (p.tipo === tipo) {
            const atualizado = { ...p, perfil_visual: { ...perfil, chave } };
            pecaAlvo = atualizado;
            return atualizado;
          }
          return p;
        });
        await route.fulfill({ response: resp, json });
      });

      await page.emulateMedia({ reducedMotion: "reduce" });
      const erros = await abrirCena(page, id);
      expect(pecaAlvo).toBeDefined();

      if (tipo === "gabinete") {
        await irParaVista(page, "lateral");
      } else {
        await page.getByTestId(`linha-${pecaAlvo!.id}`).click();
        await expect(page.getByTestId("cena")).toHaveAttribute("data-aberta", pecaAlvo!.id);
        await expect(page.getByTestId("btn-explodir-peca")).toHaveAttribute("aria-pressed", "false");
        await expect(page.getByTestId("slider-explosao-peca")).toHaveValue("0");
      }

      await esperarCameraEstavel(page);
      const inspecao = await lerInspecao(page);
      const dim = pecaAlvo!.specs.dimensoes as { c?: number; a?: number; l?: number } | undefined;

      if (tipo === "gpu" && dim?.c && dim?.a && dim?.l) {
        conferirCaixa(inspecao, pecaAlvo!.id, [dim.c, dim.l, dim.a]);
      } else if (tipo === "gabinete" && dim?.c && dim?.a && dim?.l) {
        conferirCaixa(inspecao, pecaAlvo!.id, [dim.c, dim.a, dim.l]);
      } else if (tipo === "cooler" && pecaAlvo!.specs.altura_mm) {
        conferirCaixa(inspecao, pecaAlvo!.id, [undefined, undefined, Number(pecaAlvo!.specs.altura_mm)]);
      } else if (tipo === "placa_mae" && dim?.c && dim?.a) {
        conferirCaixa(inspecao, pecaAlvo!.id, [dim.c, dim.a, undefined]);
      } else {
        conferirCaixa(inspecao, pecaAlvo!.id);
      }

      if (browserName === "chromium" && !testInfo.project.use.hasTouch) {
        const tela = page.getByTestId("cena").locator("canvas");
        await tela.scrollIntoViewIfNeeded();
        await page.addStyleTag({ content: SO_CANVAS });
        await expect(tela).toHaveScreenshot(`perfil-${slugDe(chave)}.png`, {
          maxDiffPixelRatio: 0.02,
          animations: "disabled",
          timeout: 30000,
        });
      }
      expect(erros).toEqual([]);
    });
  }

  test("perfil_visual null mantém fallback genérico e dimensões exatas", async ({
    page,
    request,
    browserName,
  }, testInfo) => {
    const id = await criarBuild(request);
    let gpuAlvo: PecaCenaDados | undefined;
    await page.route(`**/builds/${id}/cena`, async (route) => {
      const resp = await route.fetch();
      const json = (await resp.json()) as CenaApiDados;
      json.pecas = json.pecas.map((p) => {
        if (p.tipo === "gpu") {
          const atualizado = { ...p, perfil_visual: null };
          gpuAlvo = atualizado;
          return atualizado;
        }
        return p;
      });
      await route.fulfill({ response: resp, json });
    });

    await page.emulateMedia({ reducedMotion: "reduce" });
    const erros = await abrirCena(page, id);
    expect(gpuAlvo).toBeDefined();

    await page.getByTestId(`linha-${gpuAlvo!.id}`).click();
    await esperarCameraEstavel(page);
    const inspecao = await lerInspecao(page);
    const dim = gpuAlvo!.specs.dimensoes as { c: number; a: number; l: number };
    conferirCaixa(inspecao, gpuAlvo!.id, [dim.c, dim.l, dim.a]);

    if (browserName === "chromium" && !testInfo.project.use.hasTouch) {
      const tela = page.getByTestId("cena").locator("canvas");
      await tela.scrollIntoViewIfNeeded();
      await page.addStyleTag({ content: SO_CANVAS });
      await expect(tela).toHaveScreenshot("perfil-generico-null.png", {
        maxDiffPixelRatio: 0.02,
        animations: "disabled",
        timeout: 30000,
      });
    }
    expect(erros).toEqual([]);
  });

  test("integração sem mocks com SKUs reais (AIO + SATA + gabinete) e invariante de conflito 10 mm", async ({
    page,
    request,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const idAio = await criarBuild(request, ["case-lancool-216", "clr-lf3-360", "ssd-mx500-1t"]);
    const errosAio = await abrirCena(page, idAio);
    await esperarCameraEstavel(page);
    const inspecaoAio = await lerInspecao(page);
    conferirCaixa(inspecaoAio, "case-lancool-216", [480, 491, 235]);
    expect(errosAio).toEqual([]);

    const idConflito = await criarBuild(request, ["case-nr200p", "rtx-4080s"]);
    const perfis = ((await (await request.get(`${API}/perfis-visuais`)).json()) as PerfisApiResposta).perfis;
    await page.route(`**/builds/${idConflito}/cena`, async (route) => {
      const resp = await route.fetch();
      const json = (await resp.json()) as CenaApiDados;
      json.pecas = json.pecas.map((p) =>
        p.id === "rtx-4080s" ? { ...p, perfil_visual: { ...perfis["asus/tuf-gaming"], chave: "asus/tuf-gaming" } } : p,
      );
      await route.fulfill({ response: resp, json });
    });

    const errosConflito = await abrirCena(page, idConflito);
    await esperarCameraEstavel(page);
    const inspecaoConflito = await lerInspecao(page);
    conferirCaixa(inspecaoConflito, "rtx-4080s", [340, 60, 120]);
    await expect(page.locator('[data-testid^="chip-conflito-"]').filter({ hasText: "GPU de 340 mm não cabe" })).toContainText(
      "passa 10 mm",
    );
    await expect(page.getByTestId("medida-cena").filter({ hasText: "passa 10 mm" })).toHaveCount(1);
    await expect(page.getByTestId("folga-gpu")).toContainText("passa 10 mm");
    expect(errosConflito).toEqual([]);
  });
});

test.describe("GLTF opcional, normalização Box3 e fallback", () => {
  test("carrega .glb via fixture, normaliza escala por Box3, exibe licença/autor e alterna para procedural ao explodir", async ({
    page,
    request,
  }) => {
    const glb = criarGlbCuboMinimo();
    const id = await criarBuild(request);

    await page.route("**/__fixture__/gpu-teste.glb", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "model/gltf-binary",
        body: glb,
      });
    });

    await page.route(`**/builds/${id}/cena`, async (route) => {
      const resp = await route.fetch();
      const json = (await resp.json()) as CenaApiDados;
      json.pecas = json.pecas.map((p) =>
        p.tipo === "gpu"
          ? {
              ...p,
              perfil_visual: {
                chave: "teste/gltf-cubo",
                tipo: "gpu",
                fonte: "https://example.com/gpu",
                modelo: {
                  url: "/__fixture__/gpu-teste.glb",
                  licenca: "CC0-1.0",
                  autor: "Equipe MC3D",
                  fonte_url: "https://example.com/gpu-glb",
                  tamanho_bytes: glb.length,
                  revisado: true,
                },
              },
            }
          : p,
      );
      await route.fulfill({ response: resp, json });
    });

    await page.emulateMedia({ reducedMotion: "reduce" });
    const erros = await abrirCena(page, id);
    await page.getByTestId(`linha-${GPU_PADRAO}`).click();
    await expect(page.getByTestId("dados-peca")).toContainText("CC0-1.0");
    await expect(page.getByTestId("dados-peca")).toContainText("Equipe MC3D");
    await expect(page.getByTestId("dados-peca")).toContainText("example.com");

    await esperarCameraEstavel(page);
    const inspecao = await lerInspecao(page);
    conferirCaixa(inspecao, GPU_PADRAO, [240, 40, 120]);

    const btnExplodir = page.getByTestId("btn-explodir-peca");
    await btnExplodir.click();
    await expect(btnExplodir).toHaveText("Recolher");
    await expect(page.getByTestId("slider-explosao-peca")).toHaveValue("100");
    await page.waitForTimeout(300);

    await btnExplodir.click();
    await expect(btnExplodir).toHaveText("Explodir");
    await expect(page.getByTestId("slider-explosao-peca")).toHaveValue("0");
    await esperarCameraEstavel(page, 400);
    conferirCaixa(await lerInspecao(page), GPU_PADRAO, [240, 40, 120]);
    expect(erros).toEqual([]);
  });

  for (const caso of [
    {
      nome: "falha 404 no .glb cai imediatamente no Peca3D procedural sem pageerror",
      rota: "**/__fixture__/quebrado.glb",
      url: "/__fixture__/quebrado.glb",
      chave: "teste/gltf-quebrado",
      resposta: { status: 404, body: "Not Found" },
    },
    {
      nome: "arquivo .glb corrompido (200 OK) cai imediatamente no Peca3D procedural sem pageerror",
      rota: "**/__fixture__/corrompido.glb",
      url: "/__fixture__/corrompido.glb",
      chave: "teste/gltf-corrompido",
      resposta: {
        status: 200,
        contentType: "model/gltf-binary",
        body: Buffer.from("glb-corrompido-invalido"),
      },
    },
  ]) {
    test(caso.nome, async ({ page, request }) => {
      const id = await criarBuild(request);
      const errosPagina: string[] = [];
      page.on("pageerror", (e) => errosPagina.push(e.message));

      await page.route(caso.rota, async (route) => {
        await route.fulfill(caso.resposta);
      });

      await page.route(`**/builds/${id}/cena`, async (route) => {
        const resp = await route.fetch();
        const json = (await resp.json()) as CenaApiDados;
        json.pecas = json.pecas.map((p) =>
          p.tipo === "gpu"
            ? {
                ...p,
                perfil_visual: {
                  chave: caso.chave,
                  tipo: "gpu",
                  fonte: "https://example.com/gpu",
                  modelo: {
                    url: caso.url,
                    licenca: "CC0-1.0",
                    autor: "Equipe MC3D",
                    fonte_url: "https://example.com/gpu-glb",
                    tamanho_bytes: 512,
                    revisado: true,
                  },
                },
              }
            : p,
        );
        await route.fulfill({ response: resp, json });
      });

      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/");
      await page.getByLabel("Trocar de build").selectOption(id);
      await page.getByRole("navigation", { name: "Etapas" }).getByRole("link", { name: "3D" }).click();
      await expect(page.getByTestId("cena").locator("canvas")).toBeVisible();
      await expect(page.locator("canvas[data-alvo]")).toBeVisible();
      await page.getByRole("button", { name: "Peças da build" }).click();

      await page.getByTestId(`linha-${GPU_PADRAO}`).click();
      await esperarCameraEstavel(page);

      const inspecao = await lerInspecao(page);
      conferirCaixa(inspecao, GPU_PADRAO, [240, 40, 120]);
      await page.getByTestId("btn-explodir-peca").click();
      await expect(page.getByTestId("btn-explodir-peca")).toHaveText("Recolher");
      expect(errosPagina).toEqual([]);
    });
  }
});

test.describe("UX 3D, controles, conflitos e resiliência WebGL", () => {
  test("remove barra Abrir peça, seleciona montada via painel/canvas e controla slider, LED, legenda e modos", async ({
    page,
    request,
  }, testInfo) => {
    test.slow();   // 25-40 s com GPU de software; no runner do CI (2 vCPU) passa dos 60 s
    const id = await criarBuild(request);
    const erros = await abrirCena(page, id);

    await expect(page.locator('[data-testid^="abrir-"]')).toHaveCount(0);
    await expect(page.getByRole("group", { name: "Abrir peça em vista explodida" })).toHaveCount(0);

    await page.getByTestId(`linha-${GPU_PADRAO}`).click();
    await expect(page.getByTestId("cena")).toHaveAttribute("data-aberta", GPU_PADRAO);

    const btnExplodir = page.getByTestId("btn-explodir-peca");
    const slider = page.getByTestId("slider-explosao-peca");
    await expect(btnExplodir).toHaveText("Explodir");
    await expect(btnExplodir).toHaveAttribute("aria-pressed", "false");
    await expect(slider).toHaveValue("0");

    await slider.fill("1");
    await expect(slider).toHaveValue("1");
    await expect(btnExplodir).toHaveText("Recolher");
    await slider.fill("50");
    await expect(slider).toHaveValue("50");
    await slider.fill("99");
    await expect(slider).toHaveValue("99");

    await slider.focus();
    await page.keyboard.press("End");
    await expect(slider).toHaveValue("100");
    await page.keyboard.press("ArrowLeft");
    expect(Number(await slider.inputValue())).toBeLessThan(100);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Home");
    await expect(slider).toHaveValue("0");
    await expect(btnExplodir).toHaveText("Explodir");

    await btnExplodir.click();
    await expect(btnExplodir).toHaveText("Recolher");
    await expect(slider).toHaveValue("100");
    await btnExplodir.click();
    await expect(btnExplodir).toHaveText("Explodir");
    await expect(slider).toHaveValue("0");

    await page.getByRole("button", { name: "Voltar à lista" }).click();
    await expect(page.getByTestId("cena")).toHaveAttribute("data-aberta", "");

    await irParaVista(page, "lateral");
    await esperarCameraEstavel(page);
    const selecionadaCanvas = await selecionarPecaNoCanvas(page, Boolean(testInfo.project.use.hasTouch));
    expect(selecionadaCanvas).not.toBe("");
    await expect(btnExplodir).toHaveText("Explodir");
    await expect(btnExplodir).toHaveAttribute("aria-pressed", "false");
    await expect(slider).toHaveValue("0");

    await page.getByRole("button", { name: "Voltar à lista" }).click();

    const toggleLed = page.getByTestId("toggle-led");
    const ledInicial = await toggleLed.getAttribute("aria-pressed");
    await toggleLed.click();
    await expect(toggleLed).toHaveAttribute("aria-pressed", ledInicial === "true" ? "false" : "true");
    await toggleLed.click();
    await expect(toggleLed).toHaveAttribute("aria-pressed", ledInicial ?? "false");

    const toggleLegenda = page.getByTestId("toggle-legenda");
    const legendaAntes = await page.locator(".legenda").isVisible();
    await toggleLegenda.click();
    expect(await page.locator(".legenda").isVisible()).toBe(!legendaAntes);
    await toggleLegenda.click();
    expect(await page.locator(".legenda").isVisible()).toBe(legendaAntes);

    const modoExplodida = page.getByTestId("explodir");
    await modoExplodida.click();
    await expect(modoExplodida).toHaveAttribute("aria-pressed", "true");
    await modoExplodida.click();
    await expect(modoExplodida).toHaveAttribute("aria-pressed", "false");

    expect(erros).toEqual([]);
  });

  test("chips de conflito não se sobrepõem e focam a câmera suavemente", async ({ page, request }) => {
    const id = await criarBuild(request, ["case-nr200p", "rtx-4080s", "clr-nhd15"]);
    const erros = await abrirCena(page, id);
    const chips = page.locator('[data-testid^="chip-conflito-"]');
    const total = await chips.count();
    expect(total).toBeGreaterThanOrEqual(2);

    const caixas = [];
    for (let i = 0; i < total; i++) {
      const box = await chips.nth(i).boundingBox();
      expect(box).not.toBeNull();
      caixas.push(box!);
    }
    for (let i = 0; i < caixas.length; i++) {
      for (let j = i + 1; j < caixas.length; j++) {
        const a = caixas[i];
        const b = caixas[j];
        const separados =
          a.x + a.width <= b.x + 1 ||
          b.x + b.width <= a.x + 1 ||
          a.y + a.height <= b.y + 1 ||
          b.y + b.height <= a.y + 1;
        expect(separados, `chips ${i} e ${j} não devem se sobrepor`).toBe(true);
      }
    }

    const canvas = page.getByTestId("cena").locator("canvas");
    await expect(canvas).toHaveAttribute("data-alvo", "0.00,0.00,0.00");
    await chips.first().click();
    await expect(chips.first()).toHaveAttribute("aria-current", "true");
    await esperarCameraEstavel(page);
    await expect(canvas).not.toHaveAttribute("data-alvo", "0.00,0.00,0.00");
    expect(erros).toEqual([]);
  });

  test("perda de contexto WebGL exibe aviso e restauração retoma a interação", async ({ page, request }) => {
    const id = await criarBuild(request);
    const erros = await abrirCena(page, id);

    await page.evaluate(() => {
      const c = document.querySelector('[data-testid="cena"] canvas');
      if (!c) throw new Error("canvas ausente");
      c.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
    });
    const aviso = page.getByTestId("aviso-webgl-contexto");
    await expect(aviso).toBeVisible();
    await expect(aviso).toHaveAttribute("role", "alert");

    await page.evaluate(() => {
      const c = document.querySelector('[data-testid="cena"] canvas');
      if (!c) throw new Error("canvas ausente");
      c.dispatchEvent(new Event("webglcontextrestored"));
    });
    await expect(aviso).toHaveCount(0);

    await page.getByTestId(`linha-${GPU_PADRAO}`).click();
    await expect(page.getByTestId("cena")).toHaveAttribute("data-aberta", GPU_PADRAO);
    await page.getByTestId("btn-explodir-peca").click();
    await expect(page.getByTestId("btn-explodir-peca")).toHaveText("Recolher");
    expect(erros).toEqual([]);
  });

  test("controles, slider e legenda cabem em 390×844 sem estouro horizontal", async ({ page, request }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const id = await criarBuild(request);
    const erros = await abrirCena(page, id);

    await page.getByTestId(`linha-${GPU_PADRAO}`).click();
    await expect(page.getByTestId("btn-explodir-peca")).toBeVisible();
    await expect(page.getByTestId("slider-explosao-peca")).toBeVisible();

    await page.getByTestId("toggle-legenda").click();
    const legenda = page.locator(".legenda");
    await expect(legenda).toBeVisible();
    const boxLegenda = (await legenda.boundingBox())!;
    expect(boxLegenda.x, "legenda x >= 0").toBeGreaterThanOrEqual(0);
    expect(boxLegenda.x + boxLegenda.width, "legenda direita <= 390").toBeLessThanOrEqual(390);

    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

    for (const testId of [
      "explodir",
      "tutorial",
      "fluxo-ar",
      "toggle-led",
      "toggle-legenda",
      "btn-explodir-peca",
      "slider-explosao-peca",
    ]) {
      const loc = page.getByTestId(testId);
      if (await loc.isVisible()) {
        const box = (await loc.boundingBox())!;
        expect(box.x, `${testId} x >= 0`).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, `${testId} direita <= 390`).toBeLessThanOrEqual(390);
      }
    }
    expect(erros).toEqual([]);
  });
});

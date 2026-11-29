// Fluxo de ar na cena (docs/superpowers/specs/2026-11-14-fluxo-de-ar-design.md): botão liga setas e partículas,
// some ao explodir ou selecionar peça, Esc desliga, pacote de ventoinhas aparece, taxa de quadros com o fluxo ligado.
import { type Page, expect, test } from "@playwright/test";
import { API, SOFTWARE_RENDERER_RE, abrirCena, criarBuild, qualidade } from "./apoio";

const cena = (page: Page) => page.getByTestId("cena");
const botao = (page: Page) => page.getByTestId("modo-fluxo");

test.describe("fluxo de ar na cena", () => {
  test("botão liga e desliga o fluxo", async ({ page, request }) => {
    const erros = await abrirCena(page, await criarBuild(request));
    await expect(cena(page)).toHaveAttribute("data-fluxo", "off");
    await botao(page).click();
    await expect(cena(page)).toHaveAttribute("data-fluxo", "on");
    await expect(botao(page)).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("descricao-cena")).toContainText("Fluxo de ar:");
    await page.waitForTimeout(1000);
    await botao(page).click();
    await expect(cena(page)).toHaveAttribute("data-fluxo", "off");
    await expect(page.getByTestId("descricao-cena")).not.toContainText("Fluxo de ar:");
    expect(erros).toEqual([]);
  });

  test("fluxo some ao explodir e ao selecionar peça", async ({ page, request }) => {
    await abrirCena(page, await criarBuild(request));
    await botao(page).click();
    await page.getByTestId("modo-explodida").click();
    await expect(cena(page)).toHaveAttribute("data-fluxo", "off");
    await page.getByTestId("modo-explodida").click();
    await botao(page).click();
    await page.locator('[data-testid^="linha-"]').first().click();
    await expect(cena(page)).toHaveAttribute("data-fluxo", "off");
  });

  test("Esc desliga o fluxo sem fechar nada", async ({ page, request }) => {
    await abrirCena(page, await criarBuild(request));
    await botao(page).click();
    await page.keyboard.press("Escape");
    await expect(cena(page)).toHaveAttribute("data-fluxo", "off");
    await expect(cena(page)).toHaveAttribute("data-aberta", "");
  });

  test("pacote de ventoinhas aparece na cena", async ({ page, request }) => {
    const id = await criarBuild(request, ["case-h5-flow"]);
    await request.delete(`${API}/builds/${id}/itens/ext-fan-3pack`);   // o agente pode já incluir o pacote; garante estado inicial limpo
    await abrirCena(page, id);
    await expect(cena(page)).toHaveAttribute("data-ventoinhas", "1:1");
    expect((await request.post(`${API}/builds/${id}/itens`, { data: { componente_id: "ext-fan-3pack" } })).ok()).toBeTruthy();
    await abrirCena(page, id);
    await expect(cena(page)).toHaveAttribute("data-ventoinhas", "3:2");
  });

  test("botão do fluxo cabe em 390 px", async ({ page, request }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await abrirCena(page, await criarBuild(request));
    const caixa = (await botao(page).boundingBox())!;
    expect(caixa.x).toBeGreaterThanOrEqual(0);
    expect(caixa.x + caixa.width).toBeLessThanOrEqual(390);
  });

  test("taxa de quadros com o fluxo ligado, em Alta", { tag: "@gpu" }, async ({ page, request }) => {
    await qualidade(page, "alta");
    await abrirCena(page, await criarBuild(request));
    await botao(page).click();
    await page.waitForTimeout(2000);
    const renderizador = await page.evaluate(() => {
      const gl = document.createElement("canvas").getContext("webgl2");
      const info = gl?.getExtension("WEBGL_debug_renderer_info");
      return gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "desconhecido";
    });
    const qps = await page.evaluate(() => new Promise<number>((ok) => {
      let n = 0;
      const t0 = performance.now();
      const quadro = (t: number) => { n++; t - t0 < 3000 ? requestAnimationFrame(quadro) : ok((n * 1000) / (t - t0)); };
      requestAnimationFrame(quadro);
    }));
    const relato = `fluxo ligado (Alta) · renderizador: ${renderizador} · ${qps.toFixed(1)} q/s`;
    test.info().annotations.push({ type: "quadros por segundo", description: relato });
    console.log(relato);
    const software = renderizador === "desconhecido" || SOFTWARE_RENDERER_RE.test(renderizador);
    expect(qps, relato).toBeGreaterThanOrEqual(software ? 10 : 30);
  });
});

test.describe("fluxo de ar no painel", () => {
  test("painel mostra o balanço e o calor", async ({ page, request }) => {
    await abrirCena(page, await criarBuild(request));
    const s = page.getByTestId("fluxo-painel");
    await expect(s).toContainText("Entrada");
    await expect(s).toContainText("Saída");
    await expect(s).toContainText("pressão");
    await expect(s).toContainText(/\d+ W/);
  });

  test("clicar no painel liga o fluxo na cena", async ({ page, request }) => {
    await abrirCena(page, await criarBuild(request));
    await page.getByTestId("fluxo-painel").click();
    await expect(cena(page)).toHaveAttribute("data-fluxo", "on");
  });

  test("prévia mostra o fluxo que muda", async ({ page, request }) => {
    await abrirCena(page, await criarBuild(request, ["case-q300l"]));
    await page.getByTestId("linha-rtx-5060-8g").click();
    await page.getByTestId("trocar").click();
    await page.getByTestId("ver-incompativeis").check();
    await page.getByTestId("candidata-rtx-4080s").click();
    await expect(page.getByTestId("diferenca-previa")).toContainText("Ventoinhas recomendadas");
  });
});

test.describe("fluxo de ar: casos de borda", () => {
  test("clicar no painel com a build explodida monta a build e liga o fluxo", async ({ page, request }) => {
    await abrirCena(page, await criarBuild(request));
    await page.getByTestId("modo-explodida").click();
    await page.getByTestId("fluxo-painel").click();
    await expect(cena(page)).toHaveAttribute("data-fluxo", "on");
    await expect(page.getByTestId("modo-explodida")).toHaveAttribute("aria-pressed", "false");
  });

  test("Esc com régua e fluxo ligados tira um de cada vez, sem fechar nada", async ({ page, request }) => {
    await abrirCena(page, await criarBuild(request));
    await botao(page).click();
    await page.getByTestId("folga-gpu").click();
    await expect(cena(page)).toHaveAttribute("data-regua", "gpu");
    await page.keyboard.press("Escape");
    await expect(cena(page)).toHaveAttribute("data-regua", "");
    await expect(cena(page)).toHaveAttribute("data-fluxo", "on");
    await page.keyboard.press("Escape");
    await expect(cena(page)).toHaveAttribute("data-fluxo", "off");
    await expect(cena(page)).toHaveAttribute("data-aberta", "");
  });

  test("Leve com movimento reduzido mostra o fluxo parado, sem erro", async ({ page, request }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await qualidade(page, "leve");
    const erros = await abrirCena(page, await criarBuild(request));
    await botao(page).click();
    await expect(cena(page)).toHaveAttribute("data-fluxo", "on");
    await expect(cena(page)).toHaveAttribute("data-qualidade", "leve");
    await page.waitForTimeout(1000);
    expect(erros).toEqual([]);
  });
});

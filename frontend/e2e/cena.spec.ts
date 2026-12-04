// Cena 3D no navegador: carrega sem erro, seleciona peça montada e alterna explosão (clique, teclado e slider),
// explode a build, conflito leva a câmera, passo a passo avança e volta, controles cabem em 390 px e taxa de quadros.
import { type Page, expect, test } from "@playwright/test";
import { SOFTWARE_RENDERER_RE, abrirCena, criarBuild } from "./apoio";

const GPU = "rtx-5060-8g";
const gpu = (page: Page) => page.getByTestId(`linha-${GPU}`);   // a peça abre pela lista do painel
const aberta = (page: Page) => page.getByTestId("cena");

test.describe("build do seed", () => {
  let id: string;
  test.beforeAll(async ({ request }) => { id = await criarBuild(request); });

  test("a cena carrega sem erro e tem descrição textual", async ({ page }) => {
    const erros = await abrirCena(page, id);
    const canvas = page.getByTestId("cena").locator("canvas");
    const descricao = page.locator(`[id="${await canvas.getAttribute("aria-describedby")}"]`);
    await expect(descricao).toHaveText(/\S/);
    await page.waitForTimeout(1500);
    expect(erros).toEqual([]);
  });

  test("seleciona peça montada por padrão e alterna explosão por clique, teclado e slider", async ({ page }) => {
    const erros = await abrirCena(page, id);
    const btnExplodir = page.getByTestId("btn-explodir-peca");
    const slider = page.getByTestId("slider-explosao-peca");

    await gpu(page).click();
    await expect(page.getByTestId("cena")).toHaveAttribute("data-aberta", GPU);
    await expect(page.getByTestId("dados-peca")).toContainText("Dados desta peça");
    await expect(btnExplodir).toHaveText("Explodir");
    await expect(btnExplodir).toHaveAttribute("aria-pressed", "false");
    await expect(slider).toHaveValue("0");

    await btnExplodir.click();
    await expect(btnExplodir).toHaveText("Recolher");
    await expect(btnExplodir).toHaveAttribute("aria-pressed", "true");
    await expect(slider).toHaveValue("100");

    await slider.fill("50");
    await expect(slider).toHaveValue("50");
    await expect(btnExplodir).toHaveText("Recolher");
    await expect(btnExplodir).toHaveAttribute("aria-pressed", "true");

    await btnExplodir.click();
    await expect(btnExplodir).toHaveText("Explodir");
    await expect(btnExplodir).toHaveAttribute("aria-pressed", "false");
    await expect(slider).toHaveValue("0");

    await page.getByRole("button", { name: "Voltar à lista" }).click();
    await expect(page.getByTestId("dados-peca")).toHaveCount(0);
    await expect(page.getByTestId("cena")).toHaveAttribute("data-aberta", "");

    for (const tecla of ["Enter", "Space"]) {
      await gpu(page).focus();
      await page.keyboard.press(tecla);
      await expect(page.getByTestId("cena")).toHaveAttribute("data-aberta", GPU);
      await expect(btnExplodir).toHaveText("Explodir");
      await expect(btnExplodir).toHaveAttribute("aria-pressed", "false");
      await expect(slider).toHaveValue("0");

      await btnExplodir.focus();
      await page.keyboard.press(tecla);
      await expect(btnExplodir).toHaveText("Recolher");
      await expect(btnExplodir).toHaveAttribute("aria-pressed", "true");
      await expect(slider).toHaveValue("100");

      await page.keyboard.press("Escape");
      await expect(page.getByTestId("cena")).toHaveAttribute("data-aberta", "");
      await expect(page.getByTestId("dados-peca")).toHaveCount(0);
    }
    expect(erros).toEqual([]);
  });

  test("Explodir build liga e desliga, e a peça selecionada volta para a build explodida", async ({ page }) => {
    const erros = await abrirCena(page, id);
    const explodir = page.getByTestId("explodir");
    await expect(explodir).toHaveAccessibleName("Explodir build");
    await explodir.click();
    await expect(explodir).toHaveAttribute("aria-pressed", "true");
    await explodir.click();
    await expect(explodir).toHaveAttribute("aria-pressed", "false");

    await explodir.focus();
    await page.keyboard.press("Enter");
    await expect(explodir).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId(`linha-${GPU}`).click();
    await expect(page.getByTestId("cena")).toHaveAttribute("data-aberta", GPU);
    await expect(page.getByTestId("btn-explodir-peca")).toHaveAttribute("aria-pressed", "false");
    await page.getByTestId("btn-explodir-peca").click();
    await expect(page.getByTestId("btn-explodir-peca")).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Escape");   // fecha só a peça
    await expect(page.getByTestId("cena")).toHaveAttribute("data-aberta", "");
    await expect(explodir).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Escape");   // desfaz a build explodida
    await expect(explodir).toHaveAttribute("aria-pressed", "false");
    await page.waitForTimeout(1500);       // a animação de volta roda sem erro
    expect(erros).toEqual([]);
  });

  test("o passo a passo avança e volta", async ({ page }) => {
    const erros = await abrirCena(page, id);
    await page.getByTestId("tutorial").click();
    const texto = page.getByTestId("passo-texto");
    await expect(texto).toContainText("Passo 1 de");
    const primeiro = await texto.textContent();
    await expect(page.getByTestId("anterior")).toBeDisabled();
    await page.getByTestId("proximo").click();
    await expect(texto).toContainText("Passo 2 de");
    await page.getByTestId("proximo").click();
    await expect(texto).toContainText("Passo 3 de");
    await page.getByTestId("anterior").click();
    await page.getByTestId("anterior").click();
    await expect(texto).toHaveText(primeiro!);
    await page.getByTestId("tutorial").click();
    await expect(texto).toHaveCount(0);
    expect(erros).toEqual([]);
  });

  test("os controles cabem em 390 px de largura", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await abrirCena(page, id);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    for (const b of await page.locator('section[aria-label="Cena 3D"] button').all()) {
      const caixa = (await b.boundingBox())!;
      expect(caixa.x).toBeGreaterThanOrEqual(0);
      expect(caixa.x + caixa.width).toBeLessThanOrEqual(390);
    }
  });

  test("taxa de quadros com a build completa, parada e girando", { tag: "@gpu" }, async ({ page }) => {
    await abrirCena(page, id);
    await page.waitForTimeout(2000);   // câmera assentada, malhas compiladas
    const renderizador = await page.evaluate(() => {
      const gl = document.createElement("canvas").getContext("webgl2");
      const info = gl?.getExtension("WEBGL_debug_renderer_info");
      return gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "desconhecido";
    });
    const software = renderizador === "desconhecido" || SOFTWARE_RENDERER_RE.test(renderizador);
    // sem GPU a cena desenha em ritmo reduzido de propósito (Cena3D, RitmoSoftware): a medida não diz nada
    test.skip(software, `benchmark de quadros precisa de GPU (renderizador: ${renderizador})`);
    const medir = () => page.evaluate(() => new Promise<number>((ok) => {
      let n = 0;
      const t0 = performance.now();
      const quadro = (t: number) => { n++; t - t0 < 3000 ? requestAnimationFrame(quadro) : ok((n * 1000) / (t - t0)); };
      requestAnimationFrame(quadro);
    }));
    const parado = await medir();
    const caixa = (await page.getByTestId("cena").boundingBox())!;
    const [cx, cy] = [caixa.x + caixa.width / 2, caixa.y + caixa.height / 2];
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    const medindo = medir();
    for (let i = 0; i < 150; i++) {   // ~3 s de arraste em vaivém
      await page.mouse.move(cx + 200 * Math.sin(i / 12), cy + 60 * Math.sin(i / 20));
      await page.waitForTimeout(16);
    }
    const girando = await medindo;
    await page.mouse.up();

    const relato = `renderizador: ${renderizador} · parado: ${parado.toFixed(1)} q/s · girando: ${girando.toFixed(1)} q/s`;
    test.info().annotations.push({ type: "quadros por segundo", description: relato });
    console.log(relato);
    const piso = 30;
    expect(parado, relato).toBeGreaterThanOrEqual(piso);
    expect(girando, relato).toBeGreaterThanOrEqual(piso);
  });
});

test.describe("build com conflito físico", () => {
  let id: string;
  // GPU de 340 mm num gabinete que aceita 330 mm
  test.beforeAll(async ({ request }) => { id = await criarBuild(request, ["case-nr200p", "rtx-4080s"]); });
  const daGpu = (page: Page) => page.locator('[data-testid^="chip-conflito-"]').filter({ hasText: "GPU de 340 mm não cabe" });

  test("clicar num conflito da lista leva a câmera até ele", async ({ page }) => {
    const erros = await abrirCena(page, id);
    const canvas = page.getByTestId("cena").locator("canvas");
    await expect(canvas).toHaveAttribute("data-alvo", "0.00,0.00,0.00");   // montada: olha para o centro
    await daGpu(page).click();
    await expect(daGpu(page)).toHaveAttribute("aria-current", "true");
    await expect(canvas).not.toHaveAttribute("data-alvo", "0.00,0.00,0.00");
    // por teclado, de dentro da build explodida: volta à montada e foca
    await page.getByTestId("explodir").click();
    await daGpu(page).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("explodir")).toHaveAttribute("aria-pressed", "false");
    await expect(daGpu(page)).toHaveAttribute("aria-current", "true");
    expect(erros).toEqual([]);
  });

  test("o conflito mostra a medida do excesso na lista e na cena", async ({ page }) => {
    await abrirCena(page, id);
    await expect(daGpu(page)).toContainText(/passa \d+ mm/);
    await expect(page.getByTestId("medida-cena").first()).toHaveText(/passa \d+ mm/);
  });
});

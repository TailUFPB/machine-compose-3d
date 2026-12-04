import { expect, test, type Page } from "@playwright/test";
import { abrirCena, criarBuild, irParaVista } from "./apoio";
import path from "node:path";

async function abrirControles(page: Page, id: string) {
  const erros = await abrirCena(page, id);
  await page.getByText("Tela no gabinete · personalização visual", { exact: true }).click();
  return erros;
}
const pixels = (page: Page) => page.getByRole("img", { name: "Prévia da mídia da tela" }).evaluate((el) => {
  const c = el as HTMLCanvasElement;
  return Array.from(c.getContext("2d")!.getImageData(320, 180, 1, 1).data);
});

test("upload, GIF animado/pausado, link e remoção", async ({ page, request }) => {
  const id = await criarBuild(request), erros = await abrirControles(page, id);
  const upload = page.locator('details input[type="file"]');
  await upload.setInputFiles(path.resolve("e2e/fixtures/retrato.png"));
  await expect(page.locator("details").getByRole("status").first()).toContainText("Mídia pronta");
  await expect(page.getByLabel("Exibir tela no gabinete")).toBeChecked();
  expect(await pixels(page)).toEqual([15, 23, 42, 255]);
  await page.getByTestId("explodir").click();
  await expect(page.getByTestId("explodir")).toHaveAttribute("aria-pressed", "true");
  await upload.setInputFiles(path.resolve("e2e/fixtures/cores.gif"));
  await expect(page.getByRole("button", { name: "Pausar GIF" })).toBeVisible();
  const primeiro = await pixels(page);
  await expect.poll(() => pixels(page)).not.toEqual(primeiro);
  await page.getByRole("button", { name: "Pausar GIF" }).click();
  await page.waitForTimeout(50);
  const parado = await pixels(page);
  await page.waitForTimeout(600);
  expect(await pixels(page)).toEqual(parado);
  await page.route("https://midia.test/tela.gif", (route) => route.fulfill({ path: path.resolve("e2e/fixtures/cores.gif"), contentType: "image/gif", headers: { "access-control-allow-origin": "*" } }));
  await page.getByLabel("Link de imagem ou GIF").fill("https://midia.test/tela.gif");
  await page.getByRole("button", { name: "Carregar link" }).click();
  await expect(page.locator("details").getByRole("status").first()).toContainText("Mídia pronta");
  await page.getByRole("button", { name: "Remover mídia" }).click();
  await expect(page.locator("details").getByRole("status").first()).toContainText("Nenhuma mídia");
  await expect(page.getByLabel("Exibir tela no gabinete")).not.toBeChecked();
  expect(erros).toEqual([]);
});

test("arquivo inválido preserva mídia anterior e informa erro", async ({ page, request }) => {
  const id = await criarBuild(request); await abrirControles(page, id);
  await page.getByRole("button", { name: "Usar imagem inicial" }).click();
  await page.locator('details input[type="file"]').setInputFiles({ name: "falso.png", mimeType: "image/png", buffer: Buffer.from("não é PNG") });
  await expect(page.locator("details").getByRole("alert")).toContainText("conteúdo");
  await expect(page.getByRole("img", { name: "Prévia da mídia da tela" })).toBeVisible();
});

test("galeria seleciona imagem e GIF por miniatura", async ({ page, request }) => {
  const id = await criarBuild(request); const erros = await abrirControles(page, id);
  await page.getByRole("button", { name: "Escolher Órbita" }).click();
  await expect(page.locator("details").getByRole("status").first()).toContainText("Mídia pronta");
  await page.getByRole("button", { name: "Escolher Pulso (GIF)" }).click();
  await expect(page.getByRole("button", { name: "Pausar GIF" })).toBeVisible();
  const primeiro = await pixels(page);
  // O centro é fixo no padrão; comparar o canvas inteiro verifica os anéis móveis.
  const imagem = () => page.getByRole("img", { name: "Prévia da mídia da tela" }).evaluate((c) => (c as HTMLCanvasElement).toDataURL());
  const inicio = await imagem(); await expect.poll(imagem).not.toBe(inicio);
  expect(primeiro[3]).toBe(255); expect(erros).toEqual([]);
});

async function reabrir(page: Page, id: string) {
  await page.reload();
  await page.getByLabel("Trocar de build").selectOption(id);
  await page.getByRole("navigation", { name: "Etapas" }).getByRole("link", { name: "3D" }).click();
  await page.getByText("Tela no gabinete · personalização visual", { exact: true }).click();
}
async function salvo(page: Page) {
  await expect(page.locator("details").getByRole("status").last()).toHaveText("");
}

test("restaura upload, pausa e ativação por build; remoção persiste", async ({ page, request }) => {
  test.slow();   // 25-40 s com GPU de software; no runner do CI (2 vCPU) passa dos 60 s
  const a = await criarBuild(request), b = await criarBuild(request);
  await abrirControles(page, a);
  await page.locator('details input[type="file"]').setInputFiles(path.resolve("e2e/fixtures/cores.gif"));
  await expect(page.getByRole("button", { name: "Pausar GIF" })).toBeVisible();
  await page.getByRole("button", { name: "Pausar GIF" }).click();
  await page.getByLabel("Exibir tela no gabinete").uncheck(); await salvo(page);
  await reabrir(page, a);
  await expect(page.getByRole("button", { name: "Reproduzir GIF" })).toBeVisible();
  await expect(page.getByLabel("Exibir tela no gabinete")).not.toBeChecked();
  await page.getByLabel("Trocar de build").selectOption(b);
  await page.getByRole("navigation", { name: "Etapas" }).getByRole("link", { name: "3D" }).click();
  await page.getByText("Tela no gabinete · personalização visual", { exact: true }).click();
  await expect(page.locator("details").getByRole("status").first()).toContainText("Nenhuma mídia");
  await page.getByLabel("Trocar de build").selectOption(a);
  await page.getByRole("navigation", { name: "Etapas" }).getByRole("link", { name: "3D" }).click();
  await page.getByText("Tela no gabinete · personalização visual", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Reproduzir GIF" })).toBeVisible();
  await page.getByRole("button", { name: "Remover mídia" }).click(); await salvo(page);
  await reabrir(page, a);
  await expect(page.locator("details").getByRole("status").first()).toContainText("Nenhuma mídia");
});

test("quota excedida mantém a mídia utilizável e avisa", async ({ page, request }) => {
  const id = await criarBuild(request); await abrirControles(page, id);
  await page.evaluate(() => { IDBObjectStore.prototype.put = () => { throw new DOMException("quota", "QuotaExceededError"); }; });
  await page.getByRole("button", { name: "Escolher Órbita" }).click();
  await expect(page.locator("details").getByRole("status").last()).toContainText("Sem espaço");
  await expect(page.getByLabel("Exibir tela no gabinete")).toBeChecked();
  await expect(page.getByRole("img", { name: "Prévia da mídia da tela" })).toBeVisible();
});

test("registro corrompido não quebra a cena e pode ser substituído", async ({ page, request }) => {
  const id = await criarBuild(request); await abrirControles(page, id);
  await page.evaluate(async (id) => {
    await new Promise<void>((ok, erro) => {
      const req = indexedDB.open("machine-compose-tela", 1);
      req.onsuccess = () => {
        const db = req.result, tx = db.transaction("builds", "readwrite");
        tx.objectStore("builds").put({ versao: 999 }, id);
        tx.oncomplete = () => { db.close(); ok(); }; tx.onerror = () => erro(tx.error);
      };
    });
  }, id);
  await reabrir(page, id);
  await expect(page.locator("details").getByRole("status").last()).toContainText("Não foi possível");
  await page.getByRole("button", { name: "Escolher Faixas" }).click(); await salvo(page);
  await expect(page.getByLabel("Exibir tela no gabinete")).toBeChecked();
});

test("armazenamento indisponível não impede personalização", async ({ page, request }) => {
  await page.addInitScript(() => { IDBFactory.prototype.open = () => { throw new DOMException("negado", "SecurityError"); }; });
  const id = await criarBuild(request); const erros = await abrirControles(page, id);
  await expect(page.locator("details").getByRole("status").last()).toContainText("Não foi possível");
  await page.getByRole("button", { name: "Escolher Órbita" }).click();
  await expect(page.getByLabel("Exibir tela no gabinete")).toBeChecked();
  expect(erros).toEqual([]);
});

test("mídia de link restaura sem acessar novamente o site externo", async ({ page, request }) => {
  const id = await criarBuild(request); await abrirControles(page, id);
  await page.route("https://midia.test/salvo.gif", (route) => route.fulfill({ path: path.resolve("e2e/fixtures/cores.gif"), contentType: "image/gif" }));
  await page.getByLabel("Link de imagem ou GIF").fill("https://midia.test/salvo.gif");
  await page.getByRole("button", { name: "Carregar link" }).click();
  await expect(page.getByRole("button", { name: "Pausar GIF" })).toBeVisible(); await salvo(page);
  let requisicoes = 0;
  await page.route("https://midia.test/salvo.gif", (route) => { requisicoes++; return route.abort(); });
  await reabrir(page, id);
  await expect(page.getByRole("button", { name: "Pausar GIF" })).toBeVisible();
  expect(requisicoes).toBe(0);
});

test("revisão visual desktop e celular, teclado e vistas explodidas", async ({ page, request }, testInfo) => {
  test.slow();   // 25-40 s com GPU de software; no runner do CI (2 vCPU) passa dos 60 s
  const id = await criarBuild(request); const erros = await abrirControles(page, id);
  const orbita = page.getByRole("button", { name: "Escolher Órbita" });
  await orbita.focus(); await page.keyboard.press("Enter");
  await expect(page.getByLabel("Exibir tela no gabinete")).toBeChecked();
  await irParaVista(page, "lateral"); await page.waitForTimeout(1000);
  await page.getByTestId("cena").screenshot({ path: testInfo.outputPath("montada.png") });
  await page.getByTestId("explodir").click(); await page.waitForTimeout(1200);
  await page.getByTestId("cena").screenshot({ path: testInfo.outputPath("explodida.png") });
  await page.locator('[data-testid^="linha-"]').filter({ hasText: "Gabinete" }).click();
  await page.waitForTimeout(1200);
  await page.getByTestId("cena").screenshot({ path: testInfo.outputPath("gabinete-aberto.png") });
  await page.keyboard.press("Escape"); await page.keyboard.press("Escape");
  await page.waitForTimeout(1200);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: testInfo.outputPath("controles-celular.png"), fullPage: true });
  const cards = await page.getByRole("group", { name: "Galeria de mídias" }).locator("button").all();
  for (const card of cards) {
    const box = (await card.boundingBox())!, img = (await card.locator("img").boundingBox())!;
    expect(img.y + img.height).toBeLessThanOrEqual(box.y + box.height);
  }
  for (const b of await page.locator("details button").all()) {
    const caixa = (await b.boundingBox())!; expect(caixa.x).toBeGreaterThanOrEqual(0); expect(caixa.x + caixa.width).toBeLessThanOrEqual(390);
  }
  expect(erros).toEqual([]);
});

test("remover durante download impede resposta atrasada de reaplicar mídia", async ({ page, request }) => {
  const id = await criarBuild(request); await abrirControles(page, id);
  await page.getByRole("button", { name: "Usar imagem inicial" }).click();
  let liberar: () => void = () => {};
  const aguardar = new Promise<void>((r) => { liberar = r; });
  await page.route("https://midia.test/lento.gif", async (route) => {
    await aguardar;
    await route.fulfill({ path: path.resolve("e2e/fixtures/cores.gif"), contentType: "image/gif" }).catch(() => {});
  });
  await page.getByLabel("Link de imagem ou GIF").fill("https://midia.test/lento.gif");
  await page.getByRole("button", { name: "Carregar link" }).click();
  await expect(page.locator("details").getByRole("status").first()).toContainText("Carregando");
  await page.getByRole("button", { name: "Remover mídia" }).click(); liberar();
  await expect(page.locator("details").getByRole("status").first()).toContainText("Nenhuma mídia");
  await salvo(page); await reabrir(page, id);
  await expect(page.locator("details").getByRole("status").first()).toContainText("Nenhuma mídia");
});

test("preferência de movimento reduzido inicia GIF pausado", async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const id = await criarBuild(request); await abrirControles(page, id);
  await page.getByRole("button", { name: "Escolher Pulso (GIF)" }).click();
  await expect(page.getByRole("button", { name: "Reproduzir GIF" })).toBeVisible();
});

test("JPEG e WebP carregam; dimensões excessivas e GIF corrompido são recusados", async ({ page, request }) => {
  const id = await criarBuild(request); const erros = await abrirControles(page, id);
  const input = page.locator('details input[type="file"]');
  for (const arquivo of ["retrato.jpg", "retrato.webp"]) {
    await input.setInputFiles(path.resolve(`e2e/fixtures/${arquivo}`));
    await expect(page.locator("details").getByRole("status").first()).toContainText("Mídia pronta");
  }
  await input.setInputFiles(path.resolve("e2e/fixtures/grande.png"));
  await expect(page.locator("details").getByRole("alert")).toContainText("pixels");
  await input.setInputFiles({ name: "quebrado.gif", mimeType: "image/gif", buffer: Buffer.from("GIF89a") });
  await expect(page.locator("details").getByRole("alert")).toContainText("GIF");
  await expect(page.getByLabel("Exibir tela no gabinete")).toBeChecked(); expect(erros).toEqual([]);
});

test("logo TAIL anima, pausa e restaura na tela do gabinete", async ({ page, request }, testInfo) => {
  test.slow();   // GIF de 80 quadros 640×360: sem GPU (CI) a decodificação divide a CPU com a cena
  const id = await criarBuild(request); const erros = await abrirControles(page, id);
  await page.getByRole("button", { name: "Escolher TAIL (GIF)" }).click();
  await expect(page.getByRole("button", { name: "Pausar GIF" })).toBeVisible({ timeout: 30_000 });
  const imagem = () => page.getByRole("img", { name: "Prévia da mídia da tela" }).evaluate((c) => (c as HTMLCanvasElement).toDataURL());
  const inicio = await imagem(); await expect.poll(imagem).not.toBe(inicio);
  await page.getByRole("button", { name: "Pausar GIF" }).click(); await page.waitForTimeout(80);
  const parado = await imagem(); await page.waitForTimeout(250); expect(await imagem()).toBe(parado);
  await salvo(page); await reabrir(page, id);
  await expect(page.getByRole("button", { name: "Reproduzir GIF" })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("details")).toContainText("TAIL (GIF)");
  await irParaVista(page, "lateral"); await page.waitForTimeout(1000);
  await page.getByTestId("cena").screenshot({ path: testInfo.outputPath("tail-gabinete.png") });
  expect(erros).toEqual([]);
});

test("cinco animações TAIL fazem parte da galeria padrão e reproduzem no gabinete", async ({ page, request }, testInfo) => {
  test.setTimeout(240_000);   // seis GIFs grandes em sequência; sem GPU (CI) cada um leva até ~30 s
  const id = await criarBuild(request), erros = await abrirControles(page, id);
  const galeria = page.getByRole("group", { name: "Galeria de mídias" });
  await expect(galeria.getByRole("button")).toHaveCount(10);
  const imagem = () => page.getByRole("img", { name: "Prévia da mídia da tela" }).evaluate((c) => (c as HTMLCanvasElement).toDataURL());
  for (const nome of ["Construção", "Coração", "RGB", "Energia", "Asas"]) {
    await galeria.getByRole("button", { name: `Escolher TAIL — ${nome} (GIF)` }).click();
    await expect(page.locator("details").getByRole("status").first()).toContainText("Mídia pronta", { timeout: 45_000 });
    await expect(page.getByRole("button", { name: "Pausar GIF" })).toBeVisible();
    await expect(page.getByLabel("Exibir tela no gabinete")).toBeChecked();
    const inicio = await imagem(); await expect.poll(imagem).not.toBe(inicio);
    // O cache recortado preserva as barras e a imagem na posição correta.
    const fundo = await page.getByRole("img", { name: "Prévia da mídia da tela" }).evaluate((c) =>
      Array.from((c as HTMLCanvasElement).getContext("2d")!.getImageData(10, 180, 1, 1).data));
    expect(fundo).toEqual([7, 19, 33, 255]);
    await page.getByRole("button", { name: "Pausar GIF" }).click(); await page.waitForTimeout(80);
    const parada = await imagem(); await page.waitForTimeout(150); expect(await imagem()).toBe(parada);
    await page.getByRole("button", { name: "Reproduzir GIF" }).click();
  }
  // Inclui a maior animação (180 quadros) na restauração por build.
  await galeria.getByRole("button", { name: "Escolher TAIL — Construção (GIF)" }).click();
  await expect(page.locator("details").getByRole("status").first()).toContainText("Mídia pronta", { timeout: 45_000 });
  await salvo(page); await reabrir(page, id);
  await expect(page.getByRole("button", { name: "Pausar GIF" })).toBeVisible({ timeout: 45_000 });
  await expect(page.locator("details")).toContainText("TAIL — Construção (GIF)");
  await page.locator("details").screenshot({ path: testInfo.outputPath("galeria-padrao.png") });
  expect(erros).toEqual([]);
});

test("baleia naturalista integra a galeria padrão, anima, pausa e restaura", async ({ page, request }, testInfo) => {
  test.setTimeout(180_000);   // 240 quadros 800×400
  const id = await criarBuild(request), erros = await abrirControles(page, id);
  const galeria = page.getByRole("group", { name: "Galeria de mídias" });
  await expect(galeria.getByRole("button")).toHaveCount(10);
  await galeria.getByRole("button", { name: "Escolher Baleia (GIF)" }).click();
  await expect(page.locator("details").getByRole("status").first()).toContainText("Mídia pronta", { timeout: 20_000 });
  await expect(page.getByLabel("Exibir tela no gabinete")).toBeChecked();
  const imagem = () => page.getByRole("img", { name: "Prévia da mídia da tela" }).evaluate((c) => (c as HTMLCanvasElement).toDataURL());
  const inicial = await imagem(); await expect.poll(imagem).not.toBe(inicial);
  await page.getByRole("button", { name: "Pausar GIF" }).click(); await page.waitForTimeout(80);
  const pausada = await imagem(); await page.waitForTimeout(250); expect(await imagem()).toBe(pausada);
  await salvo(page); await reabrir(page, id);
  await expect(page.getByRole("button", { name: "Reproduzir GIF" })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("details")).toContainText("Baleia (GIF)");
  await page.getByRole("button", { name: "Reproduzir GIF" }).click(); await page.waitForTimeout(4000);
  await page.getByRole("button", { name: "Pausar GIF" }).click();
  await irParaVista(page, "lateral"); await page.waitForTimeout(1000);
  await page.getByTestId("cena").screenshot({ path: testInfo.outputPath("baleia-gabinete.png") });
  await page.getByRole("img", { name: "Prévia da mídia da tela" }).screenshot({ path: testInfo.outputPath("baleia-previa.png") });
  expect(erros).toEqual([]);
});

test("resposta inicial atrasada não substitui a build com personalização selecionada", async ({ page, request }) => {
  // A corrida só existe com o StrictMode do next dev (efeito de carga montado duas vezes). No CI o front roda o build
  // de produção, com uma única carga: segurar a 1ª resposta travaria a página em vez de testar a corrida.
  test.skip(Boolean(process.env.CI), "corrida só existe no next dev (StrictMode)");
  const a = await criarBuild(request); await criarBuild(request);
  let liberar: () => void = () => {};
  const gate = new Promise<void>((resolve) => { liberar = resolve; });
  let contador = 0;
  let primeira: import("@playwright/test").Request | null = null;
  await page.route("**/builds", async (route) => {
    const n = ++contador;
    if (n === 1) primeira = route.request();
    const response = await route.fetch();
    if (n === 1) await gate;
    await route.fulfill({ response });
  });
  await abrirControles(page, a);
  await page.getByRole("button", { name: "Usar imagem inicial" }).click(); await salvo(page);
  const atrasada = page.waitForResponse((response) => response.request() === primeira);
  liberar(); await (await atrasada).finished();
  // Wait for the response's React commit rather than an arbitrary network-idle delay.
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await expect(page.getByLabel("Trocar de build")).toHaveValue(a);
  await expect(page.getByLabel("Exibir tela no gabinete")).toBeChecked();
});

test("galeria destaca a seleção, restaura o destaque e limpa ao aplicar outra origem", async ({ page, request }, testInfo) => {
  const id = await criarBuild(request); const erros = await abrirControles(page, id);
  const galeria = page.getByRole("group", { name: "Galeria de mídias" });
  const orbita = galeria.getByRole("button", { name: "Escolher Órbita" });
  const faixas = galeria.getByRole("button", { name: "Escolher Faixas" });
  await expect(galeria.locator('[aria-pressed="true"]')).toHaveCount(0);
  await orbita.click(); await expect(orbita).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Exibir tela no gabinete").uncheck();
  await expect(orbita).toHaveAttribute("aria-pressed", "true");
  await page.locator('details input[type="file"]').setInputFiles({ name: "quebrado.png", mimeType: "image/png", buffer: Buffer.from("não é PNG") });
  await expect(page.locator("details").getByRole("alert")).toBeVisible();
  await expect(orbita).toHaveAttribute("aria-pressed", "true");
  await faixas.focus(); await page.keyboard.press("Enter");
  await expect(faixas).toHaveAttribute("aria-pressed", "true");
  await expect(orbita).toHaveAttribute("aria-pressed", "false");
  await salvo(page); await reabrir(page, id);
  await expect(faixas).toHaveAttribute("aria-pressed", "true");
  await expect(galeria.locator('[aria-pressed="true"]')).toHaveCount(1);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: testInfo.outputPath("selecao-galeria.png"), fullPage: true });
  await page.locator('details input[type="file"]').setInputFiles(path.resolve("e2e/fixtures/retrato.png"));
  await expect(page.locator("details").getByRole("status").first()).toContainText("Mídia pronta");
  await expect(galeria.locator('[aria-pressed="true"]')).toHaveCount(0);
  await orbita.click(); await expect(orbita).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Usar imagem inicial" }).click();
  await expect(galeria.locator('[aria-pressed="true"]')).toHaveCount(0);
  await faixas.click(); await expect(faixas).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Remover mídia" }).click();
  await expect(galeria.locator('[aria-pressed="true"]')).toHaveCount(0);
  expect(erros).toEqual([]);
});

test("restaura destaque de uma escolha salva antes do identificador da galeria", async ({ page, request }) => {
  const id = await criarBuild(request); await abrirControles(page, id);
  const orbita = page.getByRole("button", { name: "Escolher Órbita" });
  await orbita.click(); await expect(orbita).toHaveAttribute("aria-pressed", "true"); await salvo(page);
  await page.evaluate(async (id) => {
    await new Promise<void>((resolve, reject) => {
      const r = indexedDB.open("machine-compose-tela", 1);
      r.onsuccess = () => {
        const db = r.result, tx = db.transaction("builds", "readwrite"), store = tx.objectStore("builds");
        const atual = store.get(id);
        atual.onsuccess = () => { const antigo = atual.result; delete antigo.galeriaId; store.put(antigo, id); };
        tx.oncomplete = () => { db.close(); resolve(); }; tx.onerror = () => reject(tx.error);
      };
    });
  }, id);
  await reabrir(page, id); await expect(orbita).toHaveAttribute("aria-pressed", "true");
});

const LINK_TENOR_TESTE = "https://tenor.com/pt-BR/view/neymar-microwave-edit-neymar-edit-gif-12158801810963356936";

test("página do Tenor usa o resolvedor e restaura o blob sem nova consulta", async ({ page, request }) => {
  const id = await criarBuild(request), erros = await abrirControles(page, id);
  let consultas = 0;
  await page.route("**/api/midia/tenor?*", (route) => {
    consultas++;
    expect(new URL(route.request().url()).searchParams.get("url")).toBe(LINK_TENOR_TESTE);
    return route.fulfill({ path: path.resolve("e2e/fixtures/cores.gif"), contentType: "image/gif" });
  });
  const galeria = page.getByRole("group", { name: "Galeria de mídias" });
  await page.getByRole("button", { name: "Escolher Órbita" }).click();
  await expect(galeria.locator('[aria-pressed="true"]')).toHaveCount(1);
  await page.getByLabel("Link de imagem ou GIF").fill(LINK_TENOR_TESTE);
  await page.getByRole("button", { name: "Carregar link" }).click();
  await expect(page.getByRole("button", { name: "Pausar GIF" })).toBeVisible();
  await expect(page.locator("details")).toContainText("GIF do Tenor");
  await expect(galeria.locator('[aria-pressed="true"]')).toHaveCount(0);
  const inicio = await pixels(page); await expect.poll(() => pixels(page)).not.toEqual(inicio);
  await page.getByRole("button", { name: "Pausar GIF" }).click(); await salvo(page);
  await reabrir(page, id);
  await expect(page.getByRole("button", { name: "Reproduzir GIF" })).toBeVisible();
  await expect(galeria.locator('[aria-pressed="true"]')).toHaveCount(0);
  expect(consultas).toBe(1); expect(erros).toEqual([]);
});

test("erro do Tenor mantém a seleção anterior e mostra orientação específica", async ({ page, request }) => {
  const id = await criarBuild(request); await abrirControles(page, id);
  const faixas = page.getByRole("button", { name: "Escolher Faixas" });
  await faixas.click(); await expect(faixas).toHaveAttribute("aria-pressed", "true");
  await page.route("**/api/midia/tenor?*", (route) => route.fulfill({ status: 413, contentType: "application/json", body: JSON.stringify({ erro: "As versões deste GIF no Tenor excedem o limite de 8 MB." }) }));
  await page.getByLabel("Link de imagem ou GIF").fill(LINK_TENOR_TESTE);
  await page.getByRole("button", { name: "Carregar link" }).click();
  await expect(page.locator("details").getByRole("alert")).toContainText("8 MB");
  await expect(faixas).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("img", { name: "Prévia da mídia da tela" })).toBeVisible();
});

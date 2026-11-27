import { expect, test, type Page } from "@playwright/test";
import { abrirCena, criarBuild, qualidade } from "./apoio";
import path from "node:path";

async function abrirControles(page: Page, id: string) {
  await qualidade(page, "leve");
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
  const upload = page.locator('input[type="file"]');
  await upload.setInputFiles(path.resolve("e2e/fixtures/retrato.png"));
  await expect(page.getByRole("status")).toContainText("Mídia pronta");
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
  await page.getByLabel("Link direto de imagem ou GIF").fill("https://midia.test/tela.gif");
  await page.getByRole("button", { name: "Carregar link" }).click();
  await expect(page.getByRole("status")).toContainText("Mídia pronta");
  await page.getByRole("button", { name: "Remover mídia" }).click();
  await expect(page.getByRole("status")).toContainText("Nenhuma mídia");
  await expect(page.getByLabel("Exibir tela no gabinete")).not.toBeChecked();
  expect(erros).toEqual([]);
});

test("arquivo inválido preserva mídia anterior e informa erro", async ({ page, request }) => {
  const id = await criarBuild(request); await abrirControles(page, id);
  await page.getByRole("button", { name: "Usar imagem inicial" }).click();
  await page.locator('input[type="file"]').setInputFiles({ name: "falso.png", mimeType: "image/png", buffer: Buffer.from("não é PNG") });
  await expect(page.locator("details").getByRole("alert")).toContainText("conteúdo");
  await expect(page.getByRole("img", { name: "Prévia da mídia da tela" })).toBeVisible();
});

test("galeria seleciona imagem e GIF por miniatura", async ({ page, request }) => {
  const id = await criarBuild(request); const erros = await abrirControles(page, id);
  await page.getByRole("button", { name: "Escolher Órbita" }).click();
  await expect(page.getByRole("status")).toContainText("Mídia pronta");
  await page.getByRole("button", { name: "Escolher Pulso (GIF)" }).click();
  await expect(page.getByRole("button", { name: "Pausar GIF" })).toBeVisible();
  const primeiro = await pixels(page);
  // O centro é fixo no padrão; comparar o canvas inteiro verifica os anéis móveis.
  const imagem = () => page.getByRole("img", { name: "Prévia da mídia da tela" }).evaluate((c) => (c as HTMLCanvasElement).toDataURL());
  const inicio = await imagem(); await expect.poll(imagem).not.toBe(inicio);
  expect(primeiro[3]).toBe(255); expect(erros).toEqual([]);
});

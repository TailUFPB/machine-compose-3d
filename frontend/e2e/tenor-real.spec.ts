// Teste opt-in da URL real enviada pelo usuário. Os testes padrão não dependem da rede do Tenor.
import { expect, test } from "@playwright/test";
import { abrirCena, criarBuild, qualidade } from "./apoio";

const LINK = "https://tenor.com/pt-BR/view/neymar-microwave-edit-neymar-edit-gif-12158801810963356936";

test("link real enviado: Tenor resolve, anima no gabinete e restaura sem baixar novamente", async ({ page, request }, testInfo) => {
  test.skip(process.env.TENOR_REAL !== "1", "Execute com TENOR_REAL=1 para consultar o Tenor real.");
  test.setTimeout(90_000);
  const id = await criarBuild(request); await qualidade(page, "leve");
  const erros = await abrirCena(page, id);
  await page.getByText("Tela no gabinete · personalização visual", { exact: true }).click();
  await page.getByRole("button", { name: "Escolher Órbita" }).click();
  await expect(page.getByRole("button", { name: "Escolher Órbita" })).toHaveAttribute("aria-pressed", "true");
  let consultas = 0;
  page.on("request", (r) => { if (new URL(r.url()).pathname === "/api/midia/tenor") consultas++; });
  const resposta = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/midia/tenor");
  await page.getByLabel("Link de imagem ou GIF").fill(LINK);
  await page.getByRole("button", { name: "Carregar link" }).click();
  const download = await resposta;
  expect(download.status()).toBe(200); expect(download.headers()["content-type"]).toBe("image/gif");
  const bytes = await download.body(); expect(bytes.length).toBeGreaterThan(1000); expect(bytes.length).toBeLessThanOrEqual(8 * 1024 * 1024);
  await expect(page.getByRole("button", { name: "Pausar GIF" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("group", { name: "Galeria de mídias" }).locator('[aria-pressed="true"]')).toHaveCount(0);
  const imagem = () => page.getByRole("img", { name: "Prévia da mídia da tela" }).evaluate((c) => (c as HTMLCanvasElement).toDataURL());
  const inicio = await imagem(); await expect.poll(imagem, { timeout: 10_000 }).not.toBe(inicio);
  await page.getByRole("button", { name: "Pausar GIF" }).click(); await page.waitForTimeout(80);
  const parado = await imagem(); await page.waitForTimeout(250); expect(await imagem()).toBe(parado);
  await expect(page.locator("details").getByRole("status").last()).toHaveText("");
  await page.getByTestId("vista-lateral").click(); await page.waitForTimeout(1000);
  await page.getByTestId("cena").screenshot({ path: testInfo.outputPath("tenor-real-gabinete.png") });
  await page.reload();
  await page.getByLabel("Trocar de build").selectOption(id);
  await page.getByRole("navigation", { name: "Etapas" }).getByRole("link", { name: "3D" }).click();
  await page.getByText("Tela no gabinete · personalização visual", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Reproduzir GIF" })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("details")).toContainText("GIF do Tenor");
  expect(consultas).toBe(1); expect(erros).toEqual([]);
  await testInfo.attach("resultado-tenor-real", { body: JSON.stringify({ link: LINK, bytes: bytes.length, consultas, animou: true, pausa: true, restaurou: true }), contentType: "application/json" });
});

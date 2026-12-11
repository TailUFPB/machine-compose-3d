// Telemetria do navegador (docs/SPEC-INSTRUMENTACAO.md): os pedidos ao PostHog são interceptados aqui, nada sai da máquina.
import { gunzipSync } from "node:zlib";
import { type Page, type Request, expect, test } from "@playwright/test";
import { API, abrirCena, criarBuild } from "./apoio";

const INGEST = `http://127.0.0.1:${process.env.E2E_INGEST_PORT ?? "3999"}`;

// o posthog-js descarta eventos de navegador automatizado (user agent, userAgentData ou navigator.webdriver): aqui o navegador
// se passa por um Chrome comum, só nestes testes
test.use({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36" });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false });
    Object.defineProperty(Navigator.prototype, "userAgentData", { get: () => undefined });   // marca "HeadlessChrome"
  });
});

interface Evento { event: string; properties: Record<string, any> }

/** O posthog-js manda JSON puro, gzip ou base64 em `data=`; um evento, uma lista ou `{batch}`. */
function decodificar(r: Request): Evento[] {
  const corpo = r.postDataBuffer();
  if (!corpo?.length) return [];
  let texto: string;
  if (corpo[0] === 0x1f && corpo[1] === 0x8b) texto = gunzipSync(corpo).toString("utf8");   // gzip, com ou sem `compression=`
  else {
    texto = corpo.toString("utf8");
    if (texto.startsWith("data=")) texto = Buffer.from(decodeURIComponent(texto.slice(5)), "base64").toString("utf8");
  }
  let dados: any;
  try { dados = JSON.parse(texto); } catch { return []; }
  const lista = Array.isArray(dados) ? dados : dados.batch ?? [dados];
  return lista.filter((e: any) => typeof e?.event === "string");
}

/** Responde 200 a tudo que vai ao PostHog e guarda os eventos enviados. */
async function capturar(page: Page): Promise<Evento[]> {
  const eventos: Evento[] = [];
  await page.route(`${INGEST}/**`, async (route) => {
    const r = route.request();
    if (r.method() === "POST") eventos.push(...decodificar(r));
    const js = new URL(r.url()).pathname.endsWith(".js");
    await route.fulfill({ status: 200, contentType: js ? "application/javascript" : "application/json", body: "{}",
                          headers: { "access-control-allow-origin": "*" } });
  });
  return eventos;
}

const nomes = (eventos: Evento[]) => eventos.map((e) => e.event);

test("pageview, etapa aberta e o mesmo distinct_id nas chamadas à API", async ({ page, request }) => {
  const eventos = await capturar(page);
  const ids = new Set<string>();
  page.on("request", (r) => {
    const id = r.headers()["x-telemetria-id"];
    if (r.url().startsWith(API) && id) ids.add(id);
  });
  const id = await criarBuild(request);
  await page.goto("/");
  await page.getByLabel("Trocar de build").selectOption(id);
  await page.getByRole("navigation", { name: "Etapas" }).getByRole("link", { name: "Jogos" }).click();

  await expect.poll(() => nomes(eventos), { timeout: 20_000 }).toContain("$pageview");
  await expect.poll(() => eventos.filter((e) => e.event === "etapa_aberta").map((e) => e.properties.etapa), { timeout: 20_000 })
    .toContain("jogos");
  const quem = eventos.find((e) => e.event === "$pageview")!.properties.distinct_id;
  expect(quem).toBeTruthy();
  expect([...ids]).toEqual([quem]);
});

test("cena 3D aberta e desempenho medido ao sair da aba", async ({ page, request }) => {
  const eventos = await capturar(page);
  const id = await criarBuild(request);
  await abrirCena(page, id);
  await page.waitForTimeout(1500);   // alguns quadros desenhados
  await page.getByRole("navigation", { name: "Etapas" }).getByRole("link", { name: "Peças" }).click();

  await expect.poll(() => nomes(eventos), { timeout: 20_000 }).toContain("cena_3d_desempenho");
  expect(nomes(eventos)).toContain("cena_3d_aberta");
  const p = eventos.find((e) => e.event === "cena_3d_desempenho")!.properties;
  for (const campo of ["fps_medio", "tempo_primeiro_quadro_ms", "duracao_s", "largura_tela"]) expect(typeof p[campo], campo).toBe("number");
  expect(p.quadros).toBeGreaterThan(0);
  expect(typeof p.gpu_renderer).toBe("string");
  expect(typeof p.modo_leve).toBe("boolean");
});

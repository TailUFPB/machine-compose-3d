// Teste da cena no navegador (docs/SPEC-VISTA-3D-COMPLETA.md, "Cena no navegador"). Roda contra a API com o seed.
import { defineConfig, devices } from "@playwright/test";

const emCI = Boolean(process.env.CI);
const apiPort = process.env.E2E_API_PORT ?? "8000";
const webPort = process.env.E2E_WEB_PORT ?? "3000";
const ingestPort = process.env.E2E_INGEST_PORT ?? "3999";
const apiURL = process.env.NEXT_PUBLIC_API_URL ?? `http://localhost:${apiPort}`;
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${webPort}`;
const corsOrigins = process.env.CORS_ORIGINS ?? `http://localhost:${webPort},http://127.0.0.1:${webPort}`;
const envBase = Object.fromEntries(
  Object.entries(process.env).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
);

const chromiumArgs = emCI
  ? [
      "--ignore-gpu-blocklist",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-webgl",
      "--enable-unsafe-swiftshader",
    ]
  : [
      "--ignore-gpu-blocklist",
      "--enable-gpu",
      process.platform === "darwin" ? "--use-angle=metal" : "--use-gl=angle",
    ];

export default defineConfig({
  testDir: "e2e",
  snapshotPathTemplate: "{testDir}/{testFileName}-snapshots/{arg}-{projectName}{ext}",
  workers: 1, // a página mostra a última build criada: um teste por vez
  timeout: 60_000,
  retries: emCI ? 1 : 0,
  grepInvert: emCI ? /@gpu/ : undefined,
  reporter: emCI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  expect: {
    toHaveScreenshot: {
      maxDiffPixelRatio: 0.02,
      animations: "disabled",
    },
  },
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1280, height: 900 },
        launchOptions: { args: chromiumArgs },
      },
    },
    {
      name: "mobile-chromium",
      testMatch: /(celular|perfis)\.spec\.ts/,
      use: {
        ...devices["Pixel 5"],
        viewport: { width: 390, height: 844 },
        launchOptions: { args: chromiumArgs },
      },
    },
    {
      name: "webkit",
      testMatch: /(celular|perfis)\.spec\.ts/,
      use: {
        ...devices["Desktop Safari"],
        viewport: { width: 1280, height: 900 },
      },
    },
  ],
  webServer: [
    {
      // PostHog falso: a telemetria fica ligada em todos os testes, mas nenhum evento sai da máquina
      command: "node e2e/ingest-falso.mjs",
      url: `http://127.0.0.1:${ingestPort}/saude`,
      env: { ...envBase, E2E_INGEST_PORT: ingestPort },
      reuseExistingServer: !emCI,
    },
    {
      command: `uv run uvicorn app.main:app --host 127.0.0.1 --port ${apiPort}`,
      cwd: "../backend",
      url: `http://localhost:${apiPort}/saude`,
      // POSTHOG_HOST no falso: se o .env do desenvolvedor tiver chave, os eventos da API também não saem da máquina
      env: { ...envBase, CORS_ORIGINS: corsOrigins, POSTHOG_HOST: `http://127.0.0.1:${ingestPort}` },
      reuseExistingServer: !emCI,
      timeout: 120_000,
    },
    {
      // CI: build de produção (o job roda `pnpm build` antes); next dev compila cada página sob demanda e deixa a suíte lenta
      command: emCI
        ? `pnpm exec next start -p ${webPort}`
        : `sh -c "command -v pnpm >/dev/null 2>&1 && pnpm exec next dev -p ${webPort} || corepack pnpm exec next dev -p ${webPort}"`,
      url: baseURL,
      env: { ...envBase, NEXT_PUBLIC_API_URL: apiURL, POSTHOG_API_KEY: "phc_e2e", POSTHOG_BROWSER_HOST: `http://127.0.0.1:${ingestPort}` },
      reuseExistingServer: !emCI,
      timeout: 120_000,
    },
  ],
});

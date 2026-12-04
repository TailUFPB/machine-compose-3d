// Apoio dos testes de navegador: build fixa do seed criada pela API, abertura da aba 3D, estabilidade da câmera e fixture GLB.
import { type APIRequestContext, type Page, expect } from "@playwright/test";

export const API = process.env.NEXT_PUBLIC_API_URL ?? `http://localhost:${process.env.E2E_API_PORT ?? "8000"}`;
export const METAS = { modo: "agente", orcamento: 6000, cep: "", objetivos: { jogos: ["cyberpunk-2077"], resolucao: "1080p", fps_alvo: 60 } };

export const SOFTWARE_RENDERER_RE = /swiftshader|llvmpipe|lavapipe|mesa|software/i;

export const PERFIS_PRINCIPAIS = [
  "nvidia/founders-edition",
  "asus/tuf-gaming",
  "msi/ventus",
  "noctua/nh-d15",
  "lian-li/lancool",
  "asus/prime",
] as const;

/** Build fixa do seed: a proposta do agente (sem LLM é determinística), mais as trocas pedidas. */
export async function criarBuild(request: APIRequestContext, trocas: string[] = []): Promise<string> {
  const post = async (caminho: string, data: unknown = {}) => {
    const r = await request.post(`${API}${caminho}`, { data });
    expect(r.ok(), `${caminho}: ${r.status()}`).toBeTruthy();
    return r.json();
  };
  const { id } = await post("/builds", METAS);
  const proposta = await post(`/builds/${id}/agente`);
  await post(`/builds/${id}/aplicar`, { itens: proposta.itens });
  for (const componente_id of trocas) await post(`/builds/${id}/itens`, { componente_id });
  return id;
}

/** Abre a página na build pedida, na aba 3D, e devolve os erros de console e de página vistos desde então. */
export async function abrirCena(page: Page, id: string): Promise<string[]> {
  const erros: string[] = [];
  page.on("pageerror", (e) => erros.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") erros.push(`console: ${m.text()}`); });
  await page.goto("/");
  await page.getByLabel("Trocar de build").selectOption(id);
  await page.getByRole("navigation", { name: "Etapas" }).getByRole("link", { name: "3D" }).click();
  await expect(page.getByTestId("cena").locator("canvas")).toBeVisible();
  await expect(page.locator("canvas[data-alvo]")).toBeVisible();   // a câmera já rodou ao menos um quadro
  await page.getByRole("button", { name: "Peças da build" }).click();   // a lista fica numa janela flutuante, fechada de início
  return erros;
}

/** Um botão só alterna as vistas (Livre → Frente → Lateral → Topo): clica até chegar na pedida. */
export async function irParaVista(page: Page, v: "livre" | "frente" | "lateral" | "topo"): Promise<void> {
  const botao = page.getByTestId("vista");
  for (let i = 0; i < 4 && (await botao.getAttribute("data-vista")) !== v; i++) await botao.click();
  await expect(botao).toHaveAttribute("data-vista", v);
}

/** Aguarda a transição do foco (1,2 s) e confirma que `data-camera` e `data-alvo` ficaram iguais por 2 quadros desenhados (vale também sem GPU, com poucos quadros). */
export async function esperarCameraEstavel(page: Page, esperaMinimaMs = 1300): Promise<void> {
  if (esperaMinimaMs > 0) await page.waitForTimeout(esperaMinimaMs);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="cena"] canvas[data-camera][data-alvo]');
        if (!canvas) {
          resolve();
          return;
        }
        // estável = câmera igual por 2 quadros desenhados (data-quadro): sem GPU a cena desenha poucos quadros por segundo
        const ler = () => `${canvas.dataset.camera ?? ""}|${canvas.dataset.alvo ?? ""}`;
        const quadro = () => Number(canvas.dataset.quadro) || 0;
        let anterior = ler(), desde = quadro();
        const t0 = performance.now();
        const verificar = () => {
          const atual = ler();
          if (atual !== anterior) { anterior = atual; desde = quadro(); }
          if ((quadro() - desde >= 2 && canvas.dataset.camera && canvas.dataset.alvo) || performance.now() - t0 > 20000) {
            resolve();
            return;
          }
          requestAnimationFrame(verificar);
        };
        requestAnimationFrame(verificar);
      }),
  );
}

/** Gera um arquivo glTF 2.0 binário (.glb) mínimo válido com um cubo unitário 1×1×1 centrado na origem. */
export function criarGlbCuboMinimo(): Buffer {
  const posicoes = new Float32Array([
    -0.5, -0.5, -0.5,
     0.5, -0.5, -0.5,
     0.5,  0.5, -0.5,
    -0.5,  0.5, -0.5,
    -0.5, -0.5,  0.5,
     0.5, -0.5,  0.5,
     0.5,  0.5,  0.5,
    -0.5,  0.5,  0.5,
  ]);
  const indices = new Uint16Array([
    0, 2, 1, 0, 3, 2,
    4, 5, 6, 4, 6, 7,
    0, 1, 5, 0, 5, 4,
    3, 7, 6, 3, 6, 2,
    0, 4, 7, 0, 7, 3,
    1, 2, 6, 1, 6, 5,
  ]);

  const posBytes = Buffer.from(posicoes.buffer);
  const idxBytes = Buffer.from(indices.buffer);
  const binRaw = Buffer.concat([posBytes, idxBytes]);
  const binPad = (4 - (binRaw.length % 4)) % 4;
  const binChunk = Buffer.concat([binRaw, Buffer.alloc(binPad, 0)]);

  const jsonObj = {
    asset: { version: "2.0", generator: "mc3d-fixture" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.68, 0.72, 0.78, 1], metallicFactor: 0.35, roughnessFactor: 0.55 } }],
    buffers: [{ byteLength: binRaw.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: posBytes.length, target: 34962 },
      { buffer: 0, byteOffset: posBytes.length, byteLength: idxBytes.length, target: 34963 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 8, type: "VEC3", min: [-0.5, -0.5, -0.5], max: [0.5, 0.5, 0.5] },
      { bufferView: 1, componentType: 5123, count: 36, type: "SCALAR" },
    ],
  };

  const jsonRaw = Buffer.from(JSON.stringify(jsonObj), "utf8");
  const jsonPad = (4 - (jsonRaw.length % 4)) % 4;
  const jsonChunk = Buffer.concat([jsonRaw, Buffer.alloc(jsonPad, 0x20)]);

  const totalLength = 12 + 8 + jsonChunk.length + 8 + binChunk.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); // "glTF"
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLength, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonChunk.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4); // "JSON"

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binChunk.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4); // "BIN\0"

  return Buffer.concat([header, jsonHeader, jsonChunk, binHeader, binChunk]);
}

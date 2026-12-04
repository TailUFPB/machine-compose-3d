// Aba Peças unificada (issue #46): slots por tipo, resumo ao lado e a compra dentro de cada peça.
import { expect, test } from "@playwright/test";
import { criarBuild } from "./apoio";

test("peças: abas em linha, slot com loja mais barata, resumo e seletor do slot", async ({ page, request }) => {
  const id = await criarBuild(request);
  await page.goto("/#compra");   // endereço antigo cai em Peças
  await page.getByLabel("Trocar de build").selectOption(id);
  const etapas = page.getByRole("navigation", { name: "Etapas" }).getByRole("link");
  await expect(etapas).toHaveText([/Metas/, /Peças/, /3D/, /Revisão/, /Jogos/]);

  const gpu = page.getByTestId("slot-gpu");
  await expect(gpu.getByTestId("item-rtx-5060-8g")).toContainText("Mais barata na");
  const resumo = page.getByRole("complementary", { name: "Resumo da build" });
  await expect(resumo).toContainText("6 de 6 peças essenciais");
  await expect(resumo).toContainText(/R\$\s[\d.]+,\d\d/);

  await gpu.getByText("Ajustar").click();   // quantidade, travar e remover ficam recolhidos
  await gpu.getByRole("button", { name: "Remover" }).click();
  await expect(gpu.getByTestId("item-rtx-5060-8g")).toHaveCount(0);
  await gpu.getByRole("button", { name: "Escolher placa de vídeo" }).click();
  await expect(gpu.locator(".recolher")).toHaveAttribute("data-aberto", "true");
  await gpu.getByRole("button", { name: "Fechar placa de vídeo" }).click();
  await expect(gpu.locator(".seletor")).toHaveCount(0);
  await gpu.getByRole("button", { name: "Escolher placa de vídeo" }).click();
  await gpu.getByRole("button", { name: /^Adicionar / }).first().click();
  await expect(gpu.locator(".item")).toHaveCount(1);
  await expect(gpu.locator(".seletor")).toHaveCount(0);   // tipo único: escolher fecha o seletor
});

"use client";
import { useEffect } from "react";
import { erro } from "@/lib/telemetria";

/** Erro de renderização da página: vai para o PostHog com a etapa aberta e oferece tentar de novo. */
export default function Erro({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => { erro(error, { area: "pagina", etapa: location.hash.slice(1) || null }); }, [error]);
  return (
    <main className="canvas">
      <p className="vazio-bloco" role="alert">Algo deu errado nesta tela.</p>
      <button type="button" onClick={() => retry()}>Tentar de novo</button>
    </main>
  );
}

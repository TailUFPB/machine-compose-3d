"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ItemGaleria } from "@/lib/galeria-tela";
import { imagemInicial } from "./TelaGabinete3D";
import { buscarMidia, carregarMidia, type MidiaTela } from "@/lib/midia-tela";

export function useTelaGabinete() {
  const inicial = useMemo(imagemInicial, []);
  const [midia, setMidia] = useState<MidiaTela | null>(null);
  const [ativa, setAtiva] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [pausada, setPausada] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const pedido = useRef<AbortController | null>(null);
  useEffect(() => () => pedido.current?.abort(), []);
  const cancelar = () => { pedido.current?.abort(); pedido.current = null; setCarregando(false); };
  const carregar = async (origem: Blob | string) => {
    cancelar();
    const p = new AbortController(); pedido.current = p;
    setCarregando(true); setErro("");
    try {
      const blob = typeof origem === "string" ? await buscarMidia(origem, p.signal) : origem;
      const m = await carregarMidia(blob, p.signal);
      if (p.signal.aborted) return;
      setMidia(m); setAtiva(true);
    } catch (e) {
      if (!p.signal.aborted) setErro(e instanceof Error ? e.message : "Falha ao carregar a mídia.");
    } finally { if (!p.signal.aborted) setCarregando(false); }
  };
  return { imagem: midia?.canvas ?? null, midia, ativa, setAtiva, carregando, erro, upload: carregar, carregarLink: carregar, pausada, setPausada,
    escolherGaleria: (item: ItemGaleria) => carregar(new URL(item.arquivo, window.location.origin).href),
    escolherInicial: () => { cancelar(); setMidia({ canvas: inicial, animada: false }); setAtiva(true); setErro(""); },
    remover: () => { cancelar(); setMidia(null); setAtiva(false); setErro(""); },
  };
}
export type ControleTela = ReturnType<typeof useTelaGabinete>;

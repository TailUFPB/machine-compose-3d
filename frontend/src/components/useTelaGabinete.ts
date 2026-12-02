"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { GALERIA_TELA, type ItemGaleria } from "@/lib/galeria-tela";
import { imagemInicial } from "./TelaGabinete3D";
import { ehLinkTenor } from "@/lib/link-tenor";
import { buscarMidia, carregarMidia, type MidiaTela } from "@/lib/midia-tela";
import { guardarTela, lerTela, mensagemPersistencia, type RegistroTela } from "@/lib/persistencia-tela";

export function useTelaGabinete(buildId?: string) {
  const inicial = useMemo(imagemInicial, []);
  const [midia, setMidia] = useState<MidiaTela | null>(null);
  const [galeriaId, definirGaleriaId] = useState<string | null>(null);
  const [ativa, definirAtiva] = useState(false);
  const [pausada, definirPausada] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [carregando, setCarregando] = useState(false);
  const [restaurando, setRestaurando] = useState(true);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [salvando, setSalvando] = useState(false);
  const registro = useRef<RegistroTela | null>(null);
  const pedido = useRef<AbortController | null>(null);
  const fila = useRef<Promise<void>>(Promise.resolve());
  const vivo = useRef(true);
  const versaoGravacao = useRef(0);
  useEffect(() => {
    vivo.current = true;
    const p = new AbortController();
    setRestaurando(true);
    void (async () => {
      try {
        const r = buildId ? await lerTela(buildId) : null;
        if (p.signal.aborted) return;
        if (r) {
          const m = r.inicial ? { canvas: inicial, animada: false } : r.blob ? await carregarMidia(r.blob, p.signal) : null;
          if (p.signal.aborted) return;
          const pausa = r.pausada || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          // Compatibilidade com registros anteriores ao identificador da galeria.
          const selecionada = r.galeriaId === undefined ? GALERIA_TELA.find((item) => item.titulo === r.titulo)?.id ?? null : r.galeriaId;
          registro.current = { ...r, pausada: pausa, galeriaId: selecionada };
          definirGaleriaId(selecionada);
          setMidia(m); definirAtiva(r.ativa); definirPausada(pausa);
        }
      } catch (e) { if (!p.signal.aborted) setAviso(mensagemPersistencia(e)); }
      finally { if (!p.signal.aborted) setRestaurando(false); }
    })();
    return () => { vivo.current = false; p.abort(); pedido.current?.abort(); };
  }, [buildId, inicial]);

  const salvar = (r: RegistroTela | null) => {
    registro.current = r;
    if (!buildId) return;
    const v = ++versaoGravacao.current;
    setSalvando(true);
    fila.current = fila.current.then(() => guardarTela(buildId, r)).then(() => {
      if (vivo.current && v === versaoGravacao.current) setAviso("");
    }).catch((e: unknown) => {
      if (vivo.current && v === versaoGravacao.current) setAviso(mensagemPersistencia(e));
    }).finally(() => { if (vivo.current && v === versaoGravacao.current) setSalvando(false); });
  };
  const cancelar = () => { pedido.current?.abort(); pedido.current = null; setCarregando(false); };
  const carregar = async (origem: Blob | string, titulo = "Mídia do usuário", idGaleria: string | null = null) => {
    cancelar();
    const p = new AbortController(); pedido.current = p;
    setCarregando(true); setErro("");
    try {
      const blob = typeof origem === "string" ? await buscarMidia(origem, p.signal) : origem;
      const m = await carregarMidia(blob, p.signal);
      if (p.signal.aborted) return;
      setMidia(m); definirAtiva(true); definirGaleriaId(idGaleria);
      salvar({ versao: 1, blob, inicial: false, ativa: true, pausada, titulo, galeriaId: idGaleria });
    } catch (e) {
      if (!p.signal.aborted) setErro(e instanceof Error ? e.message : "Falha ao carregar a mídia.");
    } finally { if (!p.signal.aborted) setCarregando(false); }
  };
  return { imagem: midia?.canvas ?? null, midia, galeriaId, ativa, carregando, restaurando, salvando, erro, aviso,
    titulo: registro.current?.titulo ?? "",
    upload: (blob: Blob) => carregar(blob), carregarLink: (url: string) => carregar(url, ehLinkTenor(url) ? "GIF do Tenor" : "Mídia por link"), pausada,
    setAtiva: (v: boolean) => { definirAtiva(v); if (registro.current) salvar({ ...registro.current, ativa: v }); },
    setPausada: (v: boolean) => { definirPausada(v); if (registro.current) salvar({ ...registro.current, pausada: v }); },
    escolherGaleria: (item: ItemGaleria) => carregar(new URL(item.arquivo, window.location.origin).href, item.titulo, item.id),
    escolherInicial: () => {
      cancelar(); definirGaleriaId(null); setMidia({ canvas: inicial, animada: false }); definirAtiva(true); setErro("");
      salvar({ versao: 1, blob: null, inicial: true, ativa: true, pausada, titulo: "Imagem inicial", galeriaId: null });
    },
    remover: () => { cancelar(); definirGaleriaId(null); setMidia(null); definirAtiva(false); setErro(""); salvar(null); },
  };
}
export type ControleTela = ReturnType<typeof useTelaGabinete>;

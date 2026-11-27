"use client";
import { useMemo, useState } from "react";
import { imagemInicial } from "./TelaGabinete3D";

export function useTelaGabinete() {
  const inicial = useMemo(imagemInicial, []);
  const [imagem, setImagem] = useState<HTMLCanvasElement | null>(null);
  const [ativa, setAtiva] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  return { imagem, ativa, setAtiva, carregando, setCarregando, erro, setErro,
    escolherInicial: () => { setImagem(inicial); setAtiva(true); setErro(""); },
    remover: () => { setImagem(null); setAtiva(false); setErro(""); },
  };
}
export type ControleTela = ReturnType<typeof useTelaGabinete>;

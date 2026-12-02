"use client";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";

/** Mantém o painel montado apenas durante a saída, sem permitir foco enquanto fecha. */
export default function Recolher({ aberto, children }: { aberto: boolean; children: ReactNode }) {
  const [presente, setPresente] = useState(aberto);
  const ultimo = useRef(children);
  useLayoutEffect(() => { if (aberto) ultimo.current = children; }, [aberto, children]);
  useEffect(() => {
    if (aberto) { setPresente(true); return; }
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { setPresente(false); return; }
    const timer = window.setTimeout(() => setPresente(false), 240);
    return () => clearTimeout(timer);
  }, [aberto]);
  if (!aberto && !presente) return null;
  return <div className="recolher" data-aberto={aberto} inert={!aberto} aria-hidden={!aberto}><div className="recolher-conteudo">{aberto ? children : ultimo.current}</div></div>;
}

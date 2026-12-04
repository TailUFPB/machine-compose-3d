"use client";
import { useId } from "react";
import rig from "../../public/assets/npc/rig.json";

type Parte = (typeof rig.parts)[number];

/** A imagem original é compartilhada por todas as máscaras, sem redimensionar os pixels. */
export default function NpcRig() {
  const id = useId();
  const desenhar = (parte: Parte) => {
    const { pivot, id: nome } = parte;
    const filhos = rig.parts.filter(p => p.parent === nome);
    return <g key={nome} className={`npc-parte npc-${nome}`} data-parte={nome} style={{ transformOrigin: `${pivot[0]}px ${pivot[1]}px` }}>
      {nome === "cabeca" && <g fill="#ffb779"><path d="M393 353H478V436H393Z M551 352H627V436H551Z M460 475H563V510H460Z" /></g>}
      <use href={`#${id}-fonte`} clipPath={`url(#${id}-${nome})`} />
      {filhos.map(desenhar)}
      {nome === "cabeca" && <g className="npc-piscada"><path fill="#ffb779" d="M414 377H462V435H414Z M551 377H603V435H551Z"/><path fill="#643320" d="M414 401H462V413H414Z M551 401H603V413H551Z"/></g>}
    </g>;
  };
  return <svg className="npc-rig" viewBox={rig.viewBox.join(" ")} aria-hidden="true">
    <defs>
      <image id={`${id}-fonte`} href={rig.source} width={rig.width} height={rig.height} />
      {rig.parts.map(p => <clipPath key={p.id} id={`${id}-${p.id}`} clipPathUnits="userSpaceOnUse"><path d={`${p.path} ${"holes" in p ? p.holes?.join(" ") ?? "" : ""}`} clipRule="evenodd" /></clipPath>)}
    </defs>
    <g className="npc-raiz">{rig.parts.filter(p => p.parent === null).map(desenhar)}</g>
    {/* Área que dispara a pose de proteção; fica fora da raiz para não fugir do cursor quando ele agacha. */}
    <rect className="npc-alvo" x="430" y="1020" width="165" height="180" fill="none" pointerEvents="all" />
  </svg>;
}

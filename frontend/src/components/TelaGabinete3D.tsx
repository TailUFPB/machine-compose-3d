"use client";
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CanvasTexture, Group, SRGBColorSpace } from "three";
import { geometriaTela, TELA } from "@/lib/tela-gabinete";
import type { Vec3 } from "@/lib/cena";

export function imagemInicial() {
  const canvas = document.createElement("canvas");
  canvas.width = 640; canvas.height = 360;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = TELA.fundo; ctx.fillRect(0, 0, 640, 360);
  ctx.fillStyle = "#5eead4"; ctx.font = "bold 52px sans-serif";
  ctx.textAlign = "center"; ctx.fillText("MEU PC", 320, 175);
  ctx.fillStyle = "#cbd5e1"; ctx.font = "24px sans-serif";
  ctx.fillText("Tela personalizada", 320, 222);
  return canvas;
}

/** Chassi independente dos painéis explodidos; sem raycast para não interceptar a seleção de peças. */
export default function TelaGabinete3D({ tam, posicao, imagem, atualizar, pausada = false, visivel = true }: {
  tam: Vec3; posicao: (t: number) => Vec3 | null; imagem: HTMLCanvasElement;
  atualizar?: (dt: number) => boolean; pausada?: boolean; visivel?: boolean;
}) {
  const grupo = useRef<Group>(null);
  const g = geometriaTela(tam);
  const textura = useMemo(() => {
    const t = new CanvasTexture(imagem); t.colorSpace = SRGBColorSpace;
    return t;
  }, [imagem]);
  useEffect(() => () => textura.dispose(), [textura]);
  useFrame(({ clock }, dt) => {
    const p = posicao(clock.elapsedTime);
    if (grupo.current) {
      grupo.current.visible = visivel && p !== null;
      if (p) grupo.current.position.set(...p.map((v, i) => (v + g.pos[i]) / 100) as Vec3);
    }
    if (visivel && !pausada && atualizar?.(dt)) textura.needsUpdate = true;
  });
  return <group ref={grupo} name="tela-decorativa" scale={0.01}>
    <mesh raycast={() => null}>
      <boxGeometry args={[g.largura + 2 * g.moldura, g.altura + 2 * g.moldura, g.profundidade]} />
      <meshStandardMaterial color={TELA.corMoldura} roughness={0.6} />
    </mesh>
    <mesh position={[0, 0, g.profundidade / 2 + 0.1]} raycast={() => null}>
      <planeGeometry args={[g.largura, g.altura]} />
      <meshBasicMaterial map={textura} toneMapped={false} />
    </mesh>
  </group>;
}

"use client";
// Desempenho da cena 3D no aparelho de quem usa (docs/SPEC-INSTRUMENTACAO.md): conta quadros sem estado React e manda um
// evento só, ao sair da aba 3D ou fechar a página.
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import type { WebGLRenderer } from "three";
import { fpsP5 } from "@/lib/desempenho";
import { evento } from "@/lib/telemetria";

const MAX_AMOSTRAS = 20_000;   // ~5 min a 60 FPS; depois disso a média segue, o p5 usa o começo

function gpu(gl: WebGLRenderer): string {
  try {
    const c = gl.getContext();
    const ext = c.getExtension("WEBGL_debug_renderer_info");
    return String(c.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : c.RENDERER));
  } catch { return "desconhecida"; }
}

export default function MedidorDesempenho({ leve }: { leve: boolean }) {
  const gl = useThree((s) => s.gl);
  const m = useRef({ inicio: 0, primeiro: 0, quadros: 0, deltas: [] as number[] });
  useFrame((_, dt) => {
    const x = m.current;
    if (!x.quadros) x.primeiro = performance.now() - x.inicio;
    x.quadros++;
    if (x.deltas.length < MAX_AMOSTRAS) x.deltas.push(dt);
  });
  useEffect(() => {
    m.current = { inicio: performance.now(), primeiro: 0, quadros: 0, deltas: [] };
    evento("cena_3d_aberta", { modo_leve: leve });
    let enviado = false;
    const enviar = () => {
      const x = m.current;
      if (enviado || !x.quadros) return;   // sem quadro desenhado não há o que medir
      enviado = true;
      const duracao = (performance.now() - x.inicio) / 1000;
      evento("cena_3d_desempenho", {
        fps_medio: Math.round((x.quadros / duracao) * 10) / 10, fps_p5: fpsP5(x.deltas), quadros: x.quadros,
        tempo_primeiro_quadro_ms: Math.round(x.primeiro), duracao_s: Math.round(duracao * 10) / 10,
        gpu_renderer: gpu(gl), largura_tela: innerWidth, modo_leve: leve,   // modo leve desenha sob demanda: FPS não é teto
      });
    };
    addEventListener("pagehide", enviar);
    return () => { removeEventListener("pagehide", enviar); enviar(); };
  }, [gl, leve]);
  return null;
}

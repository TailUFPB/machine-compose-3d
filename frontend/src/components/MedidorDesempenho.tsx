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
  const modoLeve = useRef(leve);   // o Cena3D só descobre o renderizador por software depois de montar: não reinicia a medição
  modoLeve.current = leve;
  useFrame((_, dt) => {
    const x = m.current;
    if (!x.quadros) x.primeiro = performance.now() - x.inicio;
    x.quadros++;
    if (x.deltas.length < MAX_AMOSTRAS) x.deltas.push(dt);
  });
  useEffect(() => {
    m.current = { inicio: performance.now(), primeiro: 0, quadros: 0, deltas: [] };
    evento("cena_3d_aberta");
    let enviado = false;
    const enviar = (aoFechar: boolean) => {
      const x = m.current;
      if (enviado || !x.quadros) return;   // sem quadro desenhado não há o que medir
      enviado = true;
      const agora = performance.now();
      const desenhando = (agora - x.inicio - x.primeiro) / 1000;   // FPS conta do primeiro quadro: a carga dos modelos não entra
      evento("cena_3d_desempenho", {
        fps_medio: desenhando > 0 ? Math.round((x.quadros / desenhando) * 10) / 10 : 0, fps_p5: fpsP5(x.deltas), quadros: x.quadros,
        tempo_primeiro_quadro_ms: Math.round(x.primeiro), duracao_s: Math.round(((agora - x.inicio) / 1000) * 10) / 10,
        gpu_renderer: gpu(gl), largura_tela: innerWidth, modo_leve: modoLeve.current,   // modo leve desenha sob demanda: FPS não é teto
      }, aoFechar);
    };
    const fechar = () => enviar(true);
    addEventListener("pagehide", fechar);
    return () => { removeEventListener("pagehide", fechar); enviar(false); };
  }, [gl]);
  return null;
}

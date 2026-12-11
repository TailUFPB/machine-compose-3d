/** FPS no 5º percentil a partir dos intervalos entre quadros (s): o quadro lento que a pessoa sente, não a média. */
export function fpsP5(deltas: number[]): number {
  if (!deltas.length) return 0;
  const lentos = [...deltas].sort((a, b) => b - a);
  const dt = lentos[Math.max(0, Math.ceil(lentos.length * 0.05) - 1)];   // o mais rápido entre os 5% mais lentos
  return dt > 0 ? Math.round(10 / dt) / 10 : 0;
}

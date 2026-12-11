// PostHog no navegador (docs/SPEC-INSTRUMENTACAO.md). Sem chave do servidor, nada é carregado nem enviado.
import posthog from "posthog-js";

let ligada = false;

export function iniciarTelemetria(chave: string, host: string): void {
  if (!chave || ligada || typeof window === "undefined") return;
  posthog.init(chave, {
    api_host: host,
    ui_host: "https://eu.posthog.com",
    defaults: "2025-11-30",
    person_profiles: "identified_only",   // sem login: todo mundo é anônimo
    capture_exceptions: true,
    capture_performance: { web_vitals: true },
    session_recording: { maskAllInputs: true },   // canvas fica de fora (padrão): gravar a cena 3D pesa e mostra pouco
  });
  ligada = true;
}

/** `aoFechar`: manda já, por beacon. No `pagehide` o posthog-js já esvaziou a fila; um evento só enfileirado se perde. */
export function evento(nome: string, propriedades?: Record<string, unknown>, aoFechar = false): void {
  if (ligada) posthog.capture(nome, propriedades, aoFechar ? { transport: "sendBeacon", send_instantly: true } : undefined);
}

export function erro(e: unknown, propriedades?: Record<string, unknown>): void {
  if (ligada) posthog.captureException(e, propriedades);
}

/** Vai no cabeçalho `X-Telemetria-Id` das chamadas à API, para os eventos do backend caírem na mesma pessoa. */
export function idTelemetria(): string | undefined {
  return ligada ? posthog.get_distinct_id() : undefined;
}

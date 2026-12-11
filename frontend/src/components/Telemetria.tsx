"use client";
import { useEffect } from "react";
import { iniciarTelemetria } from "@/lib/telemetria";

/** Liga o PostHog com a chave lida no servidor na hora da execução (o deploy não tem variável de build). */
export default function Telemetria({ chave, host }: { chave: string; host: string }) {
  useEffect(() => iniciarTelemetria(chave, host), [chave, host]);
  return null;
}

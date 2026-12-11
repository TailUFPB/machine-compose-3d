import type { NextConfig } from "next";

// Só no build do Docker (docs/DEPLOY.md): o navegador chama /backend e o Next repassa para a API na rede interna.
// Sem a variável, dev e testes seguem chamando a API direto em NEXT_PUBLIC_API_URL.
const api = process.env.API_INTERNA_URL;

// PostHog pelo próprio domínio (região EU): bloqueador de anúncio não derruba a coleta (docs/SPEC-INSTRUMENTACAO.md)
const posthog = [
  { source: "/ingest/static/:path*", destination: "https://eu-assets.i.posthog.com/static/:path*" },
  { source: "/ingest/:path*", destination: "https://eu.i.posthog.com/:path*" },
];

const config: NextConfig = {
  reactStrictMode: true,
  skipTrailingSlashRedirect: true,   // a API do PostHog usa barra no fim (/e/, /flags/)
  ...(api && {
    output: "standalone",
    // o proxy dos rewrites corta em 30 s por padrão; o agente com LLM (fallbacks e novas tentativas) passa disso
    experimental: { proxyTimeout: 600_000 },
  }),
  async rewrites() {
    return [...posthog, ...(api ? [{ source: "/backend/:path*", destination: `${api}/:path*` }] : [])];
  },
};
export default config;

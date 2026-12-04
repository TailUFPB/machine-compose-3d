import type { NextConfig } from "next";

// Só no build do Docker (docs/DEPLOY.md): o navegador chama /backend e o Next repassa para a API na rede interna.
// Sem a variável, dev e testes seguem chamando a API direto em NEXT_PUBLIC_API_URL.
const api = process.env.API_INTERNA_URL;

const config: NextConfig = {
  reactStrictMode: true,
  ...(api && {
    output: "standalone",
    // o proxy dos rewrites corta em 30 s por padrão; o agente com LLM (fallbacks e novas tentativas) passa disso
    experimental: { proxyTimeout: 600_000 },
    async rewrites() {
      return [{ source: "/backend/:path*", destination: `${api}/:path*` }];
    },
  }),
};
export default config;

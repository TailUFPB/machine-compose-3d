// PostHog de mentira para os testes de navegador: responde 200 a tudo, sem guardar nada.
// Os testes que olham os eventos interceptam antes (page.route); os demais só precisam que nada saia da máquina.
import { createServer } from "node:http";

createServer((req, res) => {
  res.setHeader("access-control-allow-origin", req.headers.origin ?? "*");
  res.setHeader("access-control-allow-credentials", "true");
  res.setHeader("access-control-allow-headers", req.headers["access-control-request-headers"] ?? "*");
  if (req.method === "OPTIONS") return res.writeHead(204).end();
  req.resume();
  req.on("end", () => {
    res.setHeader("content-type", new URL(req.url, "http://x").pathname.endsWith(".js") ? "application/javascript" : "application/json");
    res.end("{}");
  });
}).listen(Number(process.env.E2E_INGEST_PORT ?? 3999), "127.0.0.1");

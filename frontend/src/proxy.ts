import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

// Senha de acesso do deploy (docs/DEPLOY.md): cobre páginas, estáticos e /backend (o proxy roda antes dos rewrites).
// Sem BASIC_AUTH_USER e BASIC_AUTH_PASSWORD, não pede senha (dev e testes).
const resumo = (s: string) => createHash("sha256").update(s).digest();

export function proxy(request: NextRequest) {
  const { BASIC_AUTH_USER: usuario, BASIC_AUTH_PASSWORD: senha } = process.env;
  if (!usuario || !senha) return NextResponse.next();
  const [tipo, valor] = (request.headers.get("authorization") ?? "").split(" ");
  const enviado = tipo === "Basic" && valor ? Buffer.from(valor, "base64").toString("utf8") : "";
  if (timingSafeEqual(resumo(enviado), resumo(`${usuario}:${senha}`))) return NextResponse.next();
  return new NextResponse("Acesso restrito.", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="machine-compose-3d", charset="UTF-8"' },
  });
}

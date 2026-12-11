import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { proxy } from "./proxy";

const pedir = (auth?: string) =>
  proxy(new NextRequest("http://x/backend/saude", { headers: auth ? { authorization: auth } : {} }));
const basic = (s: string) => `Basic ${Buffer.from(s).toString("base64")}`;

describe("senha de acesso", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("sem as variáveis, não pede senha", () => {
    expect(pedir().status).toBe(200);
  });

  it.each([["", ""], ["equipe", ""], ["", "senha"]])("variáveis vazias ou só uma (%j, %j): não pede senha", (usuario, senha) => {
    vi.stubEnv("BASIC_AUTH_USER", usuario);   // o compose passa "" quando a variável não existe
    vi.stubEnv("BASIC_AUTH_PASSWORD", senha);
    expect(pedir().status).toBe(200);
  });

  it("com as variáveis, só passa com usuário e senha certos", () => {
    vi.stubEnv("BASIC_AUTH_USER", "equipe");
    vi.stubEnv("BASIC_AUTH_PASSWORD", "ç senha:1");
    expect(pedir().status).toBe(401);
    expect(pedir().headers.get("www-authenticate")).toContain("Basic");
    expect(pedir(basic("equipe:errada")).status).toBe(401);
    expect(pedir("Bearer x").status).toBe(401);
    expect(pedir(basic("equipe:ç senha:1")).status).toBe(200);
  });
});

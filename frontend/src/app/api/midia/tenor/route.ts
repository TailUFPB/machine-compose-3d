import { ErroTenor, obterGifTenor } from "@/lib/tenor-servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url).searchParams.get("url");
  if (!url) return Response.json({ erro: "Informe o link do GIF do Tenor." }, { status: 400 });
  try {
    const gif = await obterGifTenor(url, request.signal);
    return new Response(gif, { headers: { "Content-Type": "image/gif", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch (e) {
    return Response.json({ erro: e instanceof ErroTenor ? e.message : "Falha ao carregar o GIF do Tenor." },
      { status: e instanceof ErroTenor ? e.status : 502, headers: { "Cache-Control": "no-store" } });
  }
}

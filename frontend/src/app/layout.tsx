import type { Metadata } from "next";
import { connection } from "next/server";
import { Hanken_Grotesk, Saira_Semi_Condensed } from "next/font/google";
import "./globals.css";
import Telemetria from "@/components/Telemetria";

const texto = Hanken_Grotesk({ subsets: ["latin"], variable: "--font-text" });
const display = Saira_Semi_Condensed({ subsets: ["latin"], weight: ["500", "600"], variable: "--font-display" });

export const metadata: Metadata = {
  title: "Monta PC",
  description: "Planejamento de montagem de PC com revisão de compatibilidade, preço com fonte, 3D e FPS estimado.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await connection();   // lê a chave do PostHog a cada requisição, não no build
  const chave = process.env.POSTHOG_API_KEY ?? "";
  return (
    <html lang="pt-BR" className={`${texto.variable} ${display.variable}`}>
      <body>
        {chave && <Telemetria chave={chave} host={process.env.POSTHOG_BROWSER_HOST || "/ingest"} />}
        {children}
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import { Hanken_Grotesk, Saira_Semi_Condensed } from "next/font/google";
import "./globals.css";

const texto = Hanken_Grotesk({ subsets: ["latin"], variable: "--font-text" });
const display = Saira_Semi_Condensed({ subsets: ["latin"], weight: ["500", "600"], variable: "--font-display" });

export const metadata: Metadata = {
  title: "Monta PC",
  description: "Planejamento de montagem de PC com revisão de compatibilidade, preço com fonte, 3D e FPS estimado.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${texto.variable} ${display.variable}`}>
      <body>{children}</body>
    </html>
  );
}

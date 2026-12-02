"use client";
import { useState } from "react";
import NpcRig from "./NpcRig";

type Etapa = "metas" | "pecas" | "3d" | "revisao" | "jogos";

const dialogos: Record<Etapa, { fala: string; dica: string }> = {
  metas: { fala: "E aí! Bora montar um PC? Me conta quanto você quer gastar pra gente começar.", dica: "Já tem alguma peça? Você pode incluí-la sem comprometer o orçamento." },
  pecas: { fala: "Vamos escolher as peças dessa máquina!", dica: "Processador, placa-mãe e memória precisam ser compatíveis entre si. Confira antes de comprar." },
  "3d": { fala: "Agora dá pra ver como a máquina vai ficar. Clique nas peças pra inspecionar os detalhes.", dica: "Use as réguas de folga e a visualização do fluxo de ar para conferir o espaço dentro do gabinete." },
  revisao: { fala: "Antes de comprar, vamos conferir se está tudo certo com a build.", dica: "Um alerta nem sempre é um impedimento. Confira a descrição e a fonte de cada achado." },
  jogos: { fala: "Hora da verdade! Vamos ver como seus jogos podem rodar nesse PC.", dica: "FPS estimado depende da resolução e das configurações gráficas. O desempenho real pode variar." },
};

export default function GuiaMontagem({ etapa, mensagem, ocupado = false }: { etapa: Etapa; mensagem?: string; ocupado?: boolean }) {
  const { fala, dica } = dialogos[etapa];
  const principal = mensagem ?? fala;
  const [dicaAbertaEm, setDicaAbertaEm] = useState<string | null>(null);
  const chave = `${etapa}:${principal}`;
  const mostrandoDica = dicaAbertaEm === chave && !ocupado;
  const texto = mostrandoDica ? dica : principal;
  return (
    <aside className={`guia-montagem${ocupado ? " guia-ocupado" : ""}`} aria-label="Guia da montagem">
      <div className="guia-personagem" aria-hidden="true" onClick={e => {
        // Reinicia a animação de susto a cada clique, sem estado.
        const el = e.currentTarget; el.classList.remove("npc-susto"); void el.offsetWidth; el.classList.add("npc-susto");
      }}><NpcRig /></div>
      <div className="guia-dialogo">
        <div className="guia-cabecalho"><span>Guia da montagem</span><span className="guia-indicador" aria-hidden="true">{ocupado ? "•••" : "◆"}</span></div>
        <p className="guia-fala" aria-live="polite" key={texto}>{texto}</p>
        <button type="button" className="guia-dica" aria-pressed={mostrandoDica} disabled={ocupado} onClick={() => setDicaAbertaEm(mostrandoDica ? null : chave)}>{mostrandoDica ? "Voltar" : "Mais uma dica"} <span aria-hidden="true">›</span></button>
      </div>
    </aside>
  );
}

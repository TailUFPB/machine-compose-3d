"use client";
import { useEffect, useRef, useState } from "react";
import NpcRig from "./NpcRig";

type Etapa = "metas" | "pecas" | "3d" | "revisao" | "jogos";

const dialogos: Record<Etapa, { fala: string; dica: string }> = {
  metas: { fala: "E aí! Bora montar um PC? Me conta quanto você quer gastar pra gente começar.", dica: "Já tem alguma peça? Você pode incluí-la sem comprometer o orçamento." },
  pecas: { fala: "Vamos escolher as peças dessa máquina!", dica: "Processador, placa-mãe e memória precisam ser compatíveis entre si. Confira antes de comprar." },
  "3d": { fala: "Agora dá pra ver como a máquina vai ficar. Clique nas peças pra inspecionar os detalhes.", dica: "Use as réguas de folga e a visualização do fluxo de ar para conferir o espaço dentro do gabinete." },
  revisao: { fala: "Antes de comprar, vamos conferir se está tudo certo com a build.", dica: "Um alerta nem sempre é um impedimento. Confira a descrição e a fonte de cada achado." },
  jogos: { fala: "Hora da verdade! Vamos ver como seus jogos podem rodar nesse PC.", dica: "FPS estimado depende da resolução e das configurações gráficas. O desempenho real pode variar." },
};

// Easter eggs: cutucar o guia 5 e 10 vezes, e o código clássico de cheat no teclado.
const CHEAT = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];
const CUTUCADAS: Record<number, string> = {
  5: "Ei, para de me cutucar! Tô tentando montar um PC aqui.",
  10: "Tá bom, tá bom. Conquista desbloqueada: Cutucador Profissional.",
};

export default function GuiaMontagem({ etapa, mensagem, ocupado = false }: { etapa: Etapa; mensagem?: string; ocupado?: boolean }) {
  const { fala, dica } = dialogos[etapa];
  const principal = mensagem ?? fala;
  const [dicaAbertaEm, setDicaAbertaEm] = useState<string | null>(null);
  const chave = `${etapa}:${principal}`;
  const mostrandoDica = dicaAbertaEm === chave && !ocupado;
  const [segredo, setSegredo] = useState<{ chave: string; texto: string } | null>(null);
  const secreto = segredo?.chave === chave;
  const texto = secreto ? segredo.texto : mostrandoDica ? dica : principal;
  const personagem = useRef<HTMLDivElement>(null);
  const cutucadas = useRef(0);
  const cheat = useRef(0);
  // Reinicia a animação de susto a cada vez, sem estado.
  const susto = () => { const el = personagem.current; if (!el) return; el.classList.remove("npc-susto"); void el.offsetWidth; el.classList.add("npc-susto"); };
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      cheat.current = k === CHEAT[cheat.current] ? cheat.current + 1 : k === CHEAT[0] ? 1 : 0;
      if (cheat.current < CHEAT.length) return;
      cheat.current = 0;
      setSegredo({ chave, texto: "Cheat ativado! Pena que não existe código pra peça de graça. Eu já tentei." });
      susto();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [chave]);
  return (
    <aside className={`guia-montagem${ocupado ? " guia-ocupado" : ""}`} aria-label="Guia da montagem">
      <div className="guia-personagem" aria-hidden="true" ref={personagem} onClick={() => {
        susto();
        const fala = CUTUCADAS[++cutucadas.current];
        if (fala) setSegredo({ chave, texto: fala });
      }}><NpcRig /></div>
      <div className="guia-dialogo">
        <div className="guia-cabecalho"><span>Guia da montagem</span><span className="guia-indicador" aria-hidden="true">{ocupado ? "•••" : "◆"}</span></div>
        <p className="guia-fala" aria-live="polite" key={texto}>{texto}</p>
        <button type="button" className="guia-dica" aria-pressed={mostrandoDica || secreto} disabled={ocupado} onClick={() => { if (secreto) setSegredo(null); else setDicaAbertaEm(mostrandoDica ? null : chave); }}>{mostrandoDica || secreto ? "Voltar" : "Mais uma dica"} <span aria-hidden="true">›</span></button>
      </div>
    </aside>
  );
}

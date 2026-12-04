type EtapaMascote = "metas" | "pecas" | "3d" | "revisao" | "jogos";

const temas = {
  metas: { cor: "#f4a740", objeto: "alvo" },
  pecas: { cor: "#ed5a32", objeto: "chip" },
  "3d": { cor: "#759be8", objeto: "cubo" },
  revisao: { cor: "#94bd58", objeto: "lupa" },
  jogos: { cor: "#9e89e9", objeto: "controle" },
};

/** Ilustração vetorial original: as juntas animam separadamente do corpo. */
export default function Mascote({ etapa = "pecas", ocupado = false }: { etapa?: EtapaMascote; ocupado?: boolean }) {
  const { cor, objeto } = temas[etapa];
  const cena = etapa === "jogos" ? "jogos" : etapa === "3d" || etapa === "revisao" ? "oficina" : "cpu";
  const enquadramento = { cpu: "55 0 583 595", oficina: "765 38 738 482", jogos: "475 440 600 459" }[cena];
  return (
    <div className={`mascote-quadro mascote-quadro-${cena}${ocupado ? " mascote-ocupado" : ""}`} aria-hidden="true">
      <svg className="mascote-arte" viewBox={enquadramento}>
        <defs><clipPath id={`recorte-arte-${etapa}`}><path d={cena === "jogos" ? "M595 446H758L790 502H861L900 560L1059 620V899H478V691L550 681L564 580L580 532Z" : cena === "cpu" ? "M55 0H638V445L557 446V595H55Z" : "M765 38H1503V520H765Z"} /></clipPath></defs>
        <image href="/oficina-recorte.webp" width="1536" height="1024" clipPath={`url(#recorte-arte-${etapa})`} />
      </svg>
    <svg className={`mascote mascote-${etapa}${ocupado ? " mascote-ocupado" : ""}`} viewBox="12 126 85 80" fill="none" aria-hidden="true">
      <defs>
        <pattern id={`trama-${etapa}`} width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(30)">
          <path d="M0 0h9M0 4.5h9" stroke="#703520" strokeWidth=".65" opacity=".22" />
        </pattern>
      </defs>
      <ellipse cx="170" cy="203" rx="132" ry="12" fill="#9eb5ec" opacity=".65" />
      <path d="m25 92 10 3 4-10 3 11 11 2-10 5-3 12-5-11-11-1 8-6Z" fill="#ef592c" />
      <path className="mascote-estrela" d="m286 25 8 14 16-5-9 14 10 11-16-3-8 15-3-17-17-2 15-8Z" fill="#f5b52e" />
      <path d="M58 42 67 33m-17 1 3-10m244 111 13 2m-9-13 10-5" stroke="#597dc5" strokeWidth="2.5" strokeLinecap="round" />
      <g className="mascote-corpo" stroke="#27251e" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round">
        {/* Calçados, meias e pernas em pose de bancada. */}
        <path d="M130 153q-20 16-30 37l-19-2q-8 1-7 9l46 2 11-12 27-24M178 159l22 30 29-1q9 4 5 12l-55 1-21-32" fill="#f4a740" />
        <path d="m98 181 22 8m68-9 14-5" stroke="#fff8df" strokeWidth="6" />
        <path d="M73 195q12-9 25-7l22 2-1 10H75Zm122-9 29-1q12 0 12 12l-47 3-1-7Z" fill="#527bd2" />
        <path d="m80 199 37 1m79 0 35-1" stroke="#fff8df" strokeWidth="3" />
        {/* Jaqueta de oficina com mangas grandes e costuras. */}
        <path d="M125 101q-30 9-36 39l29 15 7-13-5 24q40 22 87-5l-10-49-22-15Z" fill={cor} />
        <path d="M125 101q-30 9-36 39l29 15 7-13-5 24q40 22 87-5l-10-49-22-15Z" fill={`url(#trama-${etapa})`} stroke="none" />
        <path d="M137 107 151 124 164 102l13 12-13 19 6 38m-37-20 20 3m30-22 14-5" fill="none" />
        <path d="M136 149h19v11h-19Z" fill="#fff1ca" />
        {/* Braço esticado, ferramenta na mão; articulação no ombro. */}
        <g className="mascote-braco">
          <path d="M195 111q13-4 23 8l18-27 17 10q-12 39-37 47-18 5-25-12" fill={cor} />
          <path d="m234 94 18 10 6-10-18-10Z" fill="#f7c49e" />
          <path d="M239 87q-4-12 3-18l8 7 8-5q9 1 7 10l-1 9-7 7Z" fill="#f7c49e" />
          <path d="m249 78 3 8m7-10 1 8" fill="none" />
        </g>
        <path d="M92 140q-5 17 4 21l22 3 11-12-21-8" fill="#f7c49e" />
        <path d="m109 151 8 6m-13-3 7 6" fill="none" />
        {/* Cabeça: monitor retrô, queixo irregular, boné e franja. */}
        <g className="mascote-cabeca">
          <path d="M117 44q20-17 59-12 32 3 36 23l-4 33q-8 19-42 22-33 0-48-15-12-16-1-51Z" fill="#29353a" />
          <path d="M120 47q25-13 63-6 19 4 18 17l-3 26q-13 17-39 15-31-1-38-14-7-15-1-38Z" fill="#fff2cf" />
          <path d="M121 48q19-9 34-7l-17 57q-15-4-19-13-6-17 2-37Z" fill="#f5d99d" stroke="none" />
          <path d="M126 40q-5-22 21-29 30-11 49 13l2 13q-32-9-72 3Z" fill="#406cc3" />
          <path d="M133 39q27-14 65-5l17 7q4 7-9 7l-34-7Z" fill="#729bed" />
          <path d="M161 15q-6 8-4 18" stroke="#252b3d" />
          <path d="M149 22q-7-3-11 4l7 1-2 6 8-9Z" fill="#ffe1a1" stroke="none" />
          <g className="mascote-olhos" fill="#252822" stroke="none">
            <ellipse cx="143" cy="67" rx="4.5" ry="8.5" transform="rotate(-7 143 67)" />
            <ellipse cx="177" cy="65" rx="4.5" ry="8.5" transform="rotate(-7 177 65)" />
          </g>
          <path d="M153 82q9 10 18-1" stroke="#242621" strokeWidth="3" />
          <path d="M130 79h6m47-2h7" stroke="#ee704e" strokeWidth="4" />
          <path d="M209 61q15-7 13 8-2 12-13 12" fill="#f4a740" />
          <path d="M211 67v8" stroke="#fff2cf" strokeWidth="3" />
        </g>
      </g>
      <g className="mascote-objeto" stroke="#27251e" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round">
        {objeto === "chip" && <><g transform="translate(250 60) rotate(14)"><rect x="-21" y="-21" width="42" height="42" rx="5" fill="#59894d" /><rect x="-13" y="-13" width="26" height="26" rx="3" fill="#e7e5d3" />{[-14,-5,5,14].map(n => <path key={n} d={`M${n} -22v-6M${n} 22v6M-22 ${n}h-6M22 ${n}h6`} stroke="#d9a648" strokeWidth="4" />)}<path d="M-7 4 0-7 7 4Z" fill="#f2a83f" /></g></>}
        {objeto === "alvo" && <><circle cx="254" cy="59" r="25" fill="#ef6840" /><circle cx="254" cy="59" r="17" fill="#fff2cf" /><circle cx="254" cy="59" r="8" fill="#527bd2" /><path d="m254 59 30-30m-13 3 13-3-3 13" strokeWidth="3" /></>}
        {objeto === "cubo" && <><path d="m254 28 29 16-1 31-28 17-28-17V45Z" fill="#a5b9ee" /><path d="m254 28 29 16-29 17-28-16Z" fill="#fff2cf" /><path d="M254 61v31l28-17 1-31Z" fill="#527bd2" /><path d="M238 51v22" stroke="#fff2cf" /></>}
        {objeto === "lupa" && <><path d="m249 73-13 17" stroke="#27251e" strokeWidth="10" /><path d="m249 73-13 17" stroke="#f0a33d" strokeWidth="5" /><circle cx="258" cy="53" r="23" fill="#e3f0b0" strokeWidth="5" /><path d="m246 52 8 9 17-18" stroke="#4e8641" strokeWidth="4" /></>}
        {objeto === "controle" && <><path d="M233 40q20-8 42 0l9 23q3 15-11 14l-16-12-15 1-14 11q-14-1-10-16Z" fill="#a38bea" /><path d="M234 45v15m-7-7h14" strokeWidth="4" /><circle cx="267" cy="48" r="3" fill="#ef6743" /><circle cx="274" cy="56" r="3" fill="#f4b743" /></>}
      </g>
      <path d="M35 184h31m-22-6h14m225 4h29" stroke="#27251e" strokeWidth="1.4" strokeLinecap="round" />
      {/* Companheiro: ventoinha ambulante, com movimento independente. */}
      <g className="mascote-fan" stroke="#27251e" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M50 166 43 185l-10 1q-5 5 3 7h17l5-20m10 0 6 16 11 1q5 5-2 7H66l-7-20" fill="#e7ab43" />
        <path d="M42 156q-13 1-16 12m44-7q15-2 20-12" fill="none" strokeWidth="4" />
        <path d="M24 166q-9 0-6 7 2 7 9 0m64-23q9-6 2-11-5-3-7 5" fill="#f8d7ac" />
        <rect x="35" y="132" width="43" height="43" rx="9" fill="#7eae66" transform="rotate(-12 56 153)" />
        <circle cx="56" cy="153" r="17" fill="#e9f0b3" />
        <g className="mascote-helice" fill="#91bc5e" stroke="#4d7845" strokeWidth=".9">
          {[0,90,180,270].map(a => <path key={a} transform={`rotate(${a} 56 153)`} d="M56 153q-17-4-8-14 9-5 12 5Z" />)}
        </g>
        <circle cx="56" cy="153" r="8" fill="#fff2cf" />
        <path d="M53 151h.1m6 0h.1m-6 4q3 3 6 0" strokeWidth="2" />
      </g>
    </svg>
    </div>
  );
}

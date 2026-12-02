import { useId } from "react";
import type { Tipo } from "@/lib/api";

type Figurinha = Tipo | "estrela" | "energia" | "coracao";

// Recortes da prancha de ilustração: o fundo permanece fora da silhueta.
const recortes = {
  cpu: { caixa: "1230 795 244 188", contorno: "M1290 798L1409 798 1461 827 1434 909 1390 972 1300 972 1234 943 1231 900Z" },
  gpu: { caixa: "60 825 370 175", contorno: "M63 862L110 829 185 832 207 840 258 827 376 854 426 928 418 946 340 984 147 982 114 997 96 992 84 934Z" },
  memoria: { caixa: "1080 559 253 215", contorno: "M1093 588L1110 571 1130 570 1140 606 1200 578 1308 570 1322 642 1318 703 1290 728 1232 752 1154 769 1109 755 1097 720 1140 686 1090 668Z" },
  cooler: { caixa: "128 596 271 227", contorno: "M166 635L210 608 294 606 354 629 397 672 378 703 365 765 364 804 316 815 272 770 221 785 186 813 162 785 177 737 157 707 157 669Z" },
  fonte: { caixa: "637 872 327 123", contorno: "M640 917L674 875 725 871 790 894 847 897 905 873 959 897 961 927 919 959 889 987 827 992 759 977 695 983 646 965Z" },
  estrela: { caixa: "1367 590 149 138", contorno: "M1406 599L1435 623 1464 594 1460 637 1504 619 1479 656 1514 666 1472 684 1482 721 1449 697 1436 724 1427 691 1383 704 1406 675 1371 656 1412 647Z" },
  energia: { caixa: "467 865 116 113", contorno: "M485 917L525 873 522 907 545 907 512 961 514 929 475 929ZM519 952L559 917 551 945 567 945 538 972 542 957Z" },
  coracao: { caixa: "1090 900 93 85", contorno: "M1091 913H1107V902H1130V914H1142V902H1168V913H1181V941H1168V953H1154V966H1144V980H1128V966H1115V953H1103V941H1091Z" },
} as const;

export default function Sticker({ tipo, className = "" }: { tipo: Figurinha; className?: string }) {
  const id = useId();
  const recorte = recortes[tipo as keyof typeof recortes];
  if (recorte) return <svg className={`sticker sticker-${tipo} ${className}`} viewBox={recorte.caixa} aria-hidden="true">
    <defs><clipPath id={id}><path d={recorte.contorno} /></clipPath></defs>
    <image href="/oficina-recorte.webp" width="1536" height="1024" clipPath={`url(#${id})`} />
  </svg>;
  return <svg className={`sticker sticker-${tipo} ${className}`} viewBox="0 0 64 64" aria-hidden="true" stroke="#171727" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round">
    {tipo === "placa_mae" ? <g transform="rotate(-9 32 32)"><rect x="8" y="7" width="47" height="50" rx="5" fill="#a8cf69"/><rect x="16" y="15" width="20" height="22" fill="#f9dba0"/><path d="M43 14v26M48 14v26M15 44h33M15 50h24" stroke="#3d4280" strokeWidth="4"/><path d="M20 19h12v13H20Z" fill="#7e86e9"/><circle cx="12" cy="11" r="2" fill="#fff0cd"/><circle cx="51" cy="53" r="2" fill="#fff0cd"/></g>
      : tipo === "armazenamento" ? <g transform="rotate(-15 32 32)"><rect x="5" y="17" width="54" height="30" rx="5" fill="#777eea"/><rect x="12" y="23" width="33" height="18" rx="3" fill="#fae1a6"/><path d="M18 29h14m-14 5h10M49 23v18" stroke="#3d4280"/><path d="M53 26h5m-5 6h5m-5 6h5" stroke="#f4b54e" strokeWidth="3"/></g>
      : tipo === "gabinete" ? <g><path d="m14 13 24-6 14 10v39l-27 5-11-9Z" fill="#8588e9"/><path d="m14 13 11 8 27-4-14-10Z" fill="#fce5ba"/><path d="M25 21v40l27-5V17Z" fill="#363a6f"/><circle cx="38" cy="33" r="8" fill="#ff7546"/><circle cx="38" cy="48" r="6" fill="#d8ed81"/><path d="M31 33h14m-7-7v14" stroke="#fce5ba" strokeWidth="1.7"/></g>
      : <g transform="rotate(-15 32 32)"><path d="M14 11h36v40H14Z" fill="#f3a44f"/><path d="M21 19h22v24H21Z" fill="#fce6c1"/><path d="M25 25h14m-14 6h14m-14 6h9" stroke="#484e99"/><path d="M10 20h4m-4 8h4m-4 8h4m-4 8h4m36-24h4m-4 8h4m-4 8h4m-4 8h4" stroke="#d5e77c" strokeWidth="3"/></g>}
  </svg>;
}

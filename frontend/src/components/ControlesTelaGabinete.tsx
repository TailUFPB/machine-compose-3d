"use client";
import { useEffect, useId, useRef, useState } from "react";
import type { ControleTela } from "./useTelaGabinete";
import styles from "./ControlesTelaGabinete.module.css";

export default function ControlesTelaGabinete({ tela }: { tela: ControleTela }) {
  const id = useId();
  const [link, setLink] = useState("");
  const preview = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!tela.imagem || !preview.current) return;
    const c = preview.current;
    c.width = tela.imagem.width; c.height = tela.imagem.height;
    let raf = 0;
    const desenhar = () => { c.getContext("2d")?.drawImage(tela.imagem!, 0, 0); raf = requestAnimationFrame(desenhar); };
    desenhar(); return () => cancelAnimationFrame(raf);
  }, [tela.imagem]);
  return <details className={styles.painel}>
    <summary>Tela no gabinete · personalização visual</summary>
    <div className={styles.conteudo}>
      <p>Decoração virtual. Não altera hardware, preço ou compatibilidade.</p>
      <label><input type="checkbox" checked={tela.ativa} disabled={!tela.imagem} onChange={(e) => tela.setAtiva(e.target.checked)} /> Exibir tela no gabinete</label>
      <label>Enviar imagem (PNG, JPEG, WebP ou GIF; até 8 MB e 2048 × 2048)
        <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => {
          const arquivo = e.target.files?.[0]; e.target.value = "";
          if (arquivo) void tela.upload(arquivo);
        }} />
      </label>
      <form onSubmit={(e) => { e.preventDefault(); void tela.carregarLink(link); }}>
        <label htmlFor={`${id}-url`}>Link direto de imagem ou GIF</label>
        <input id={`${id}-url`} type="url" value={link} required placeholder="https://exemplo.com/animacao.gif" onChange={(e) => setLink(e.target.value)} />
        <button className="btn pequeno" type="submit">Carregar link</button>
      </form>
      {tela.midia?.animada && <button type="button" className="btn pequeno" aria-pressed={tela.pausada} onClick={() => tela.setPausada(!tela.pausada)}>{tela.pausada ? "Reproduzir GIF" : "Pausar GIF"}</button>}
      <div className={styles.acoes}>
        <button type="button" className="btn pequeno" onClick={tela.escolherInicial}>Usar imagem inicial</button>
        <button type="button" className="btn pequeno" onClick={tela.remover} disabled={!tela.imagem && !tela.carregando}>Remover mídia</button>
      </div>
      {tela.imagem && <figure><canvas ref={preview} className={styles.previa} role="img" aria-label="Prévia da mídia da tela" /><figcaption>Prévia da tela</figcaption></figure>}
      <p role="status" aria-live="polite">{tela.carregando ? "Carregando mídia…" : tela.imagem ? "Mídia pronta para exibição." : "Nenhuma mídia selecionada."}</p>
      {tela.erro && <p id={id} role="alert">{tela.erro}</p>}
    </div>
  </details>;
}

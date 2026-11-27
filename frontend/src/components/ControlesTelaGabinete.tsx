"use client";
import { useEffect, useId, useRef } from "react";
import type { ControleTela } from "./useTelaGabinete";
import styles from "./ControlesTelaGabinete.module.css";

export default function ControlesTelaGabinete({ tela }: { tela: ControleTela }) {
  const id = useId();
  const preview = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!tela.imagem || !preview.current) return;
    const c = preview.current;
    c.width = tela.imagem.width; c.height = tela.imagem.height;
    c.getContext("2d")?.drawImage(tela.imagem, 0, 0);
  }, [tela.imagem]);
  return <details className={styles.painel}>
    <summary>Tela no gabinete · personalização visual</summary>
    <div className={styles.conteudo}>
      <p>Decoração virtual. Não altera hardware, preço ou compatibilidade.</p>
      <label><input type="checkbox" checked={tela.ativa} disabled={!tela.imagem} onChange={(e) => tela.setAtiva(e.target.checked)} /> Exibir tela no gabinete</label>
      <label>Enviar imagem (PNG, JPEG ou WebP; até 8 MB e 2048 × 2048)
        <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => {
          const arquivo = e.target.files?.[0]; e.target.value = "";
          if (arquivo) void tela.upload(arquivo);
        }} />
      </label>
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

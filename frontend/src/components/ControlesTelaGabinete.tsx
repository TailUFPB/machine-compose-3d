"use client";
import { useEffect, useId, useRef, useState } from "react";
import type { ControleTela } from "./useTelaGabinete";
import { GALERIA_TELA } from "@/lib/galeria-tela";
import styles from "./ControlesTelaGabinete.module.css";

export default function ControlesTelaGabinete({ tela }: { tela: ControleTela }) {
  const id = useId();
  const [aberta, setAberta] = useState(false);
  const [link, setLink] = useState("");
  const preview = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!aberta || !tela.imagem || !preview.current) return;
    const c = preview.current;
    c.width = tela.imagem.width; c.height = tela.imagem.height;
    let raf = 0;
    const desenhar = () => {
      c.getContext("2d")?.drawImage(tela.imagem!, 0, 0);
      if (tela.midia?.animada && tela.ativa && !tela.pausada) raf = requestAnimationFrame(desenhar);
    };
    desenhar(); return () => cancelAnimationFrame(raf);
  }, [aberta, tela.imagem, tela.midia?.animada, tela.ativa, tela.pausada]);
  return <details className={styles.painel} onToggle={(e) => setAberta(e.currentTarget.open)}>
    <summary>Tela no gabinete · personalização visual</summary>
    <fieldset className={styles.conteudo} disabled={tela.restaurando}>
      <legend className="sr">Personalizar tela decorativa</legend>
      <p>Decoração virtual. Não altera hardware, preço ou compatibilidade.</p>
      <label><input type="checkbox" checked={tela.ativa} disabled={!tela.imagem} onChange={(e) => tela.setAtiva(e.target.checked)} /> Exibir tela no gabinete</label>
      <div className={styles.galeria} role="group" aria-label="Galeria de mídias">
        {GALERIA_TELA.map((item) => <button type="button" className="btn pequeno" key={item.id} onClick={() => void tela.escolherGaleria(item)} aria-label={`Escolher ${item.titulo}`} aria-pressed={tela.galeriaId === item.id}>
          {tela.galeriaId === item.id && <span className={styles.selecionada} aria-hidden="true">✓</span>}
          <img src={item.miniatura} alt="" width={128} height={72} /><span>{item.titulo}</span>
        </button>)}
      </div>
      <small>Padrões CC0 · logo TAIL/UFPB · arte do projeto · <a href="/tela-gabinete/LICENCA.md" target="_blank" rel="noreferrer">Créditos e licenças</a></small>
      <label>Enviar imagem (PNG, JPEG, WebP ou GIF; até 8 MB e 2048 × 2048)
        <input type="file" aria-describedby={tela.erro ? id : undefined} accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => {
          const arquivo = e.target.files?.[0]; e.target.value = "";
          if (arquivo) void tela.upload(arquivo);
        }} />
      </label>
      <form onSubmit={(e) => { e.preventDefault(); void tela.carregarLink(link); }}>
        <label htmlFor={`${id}-url`}>Link de imagem ou GIF</label>
        <input id={`${id}-url`} aria-describedby={tela.erro ? id : undefined} type="url" value={link} required placeholder="https://tenor.com/... ou link direto do arquivo" onChange={(e) => setLink(e.target.value)} />
        <small className={styles.ajuda}>Aceita arquivo direto ou a página de um GIF do Tenor.</small>
        <button className="btn pequeno" type="submit">Carregar link</button>
      </form>
      {tela.midia?.animada && <button type="button" className="btn pequeno" aria-pressed={tela.pausada} onClick={() => tela.setPausada(!tela.pausada)}>{tela.pausada ? "Reproduzir GIF" : "Pausar GIF"}</button>}
      <div className={styles.acoes}>
        <button type="button" className="btn pequeno" onClick={tela.escolherInicial}>Usar imagem inicial</button>
        <button type="button" className="btn pequeno" onClick={tela.remover} disabled={!tela.imagem && !tela.carregando && !tela.aviso}>Remover mídia</button>
      </div>
      {tela.imagem && <figure><canvas ref={preview} className={styles.previa} role="img" aria-label="Prévia da mídia da tela" /><figcaption>Prévia da tela</figcaption></figure>}
      <p role="status" aria-live="polite">{tela.restaurando ? "Restaurando personalização…" : tela.carregando ? "Carregando mídia…" : tela.imagem ? "Mídia pronta para exibição." : "Nenhuma mídia selecionada."}</p>
      {tela.imagem && <small>{tela.titulo} · disponível somente neste navegador, por build.</small>}
      <p role="status">{tela.salvando ? "Salvando personalização…" : tela.aviso}</p>
      {tela.erro && <p id={id} role="alert">{tela.erro}</p>}
    </fieldset>
  </details>;
}

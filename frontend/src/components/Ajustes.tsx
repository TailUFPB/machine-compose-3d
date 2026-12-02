"use client";
import { useEffect, useState } from "react";
import { type Ajustes, type EndpointSalvar, type ProvedorLlm, type ResultadoTeste, apiAjustes } from "@/lib/api";

// Chave digitada fica só no estado desta tela até salvar; o que vem da API é só o final (…1234).
type Linha = EndpointSalvar & { tem_chave?: boolean; chave_final?: string };
const PROVEDORES: ProvedorLlm[] = ["none", "anthropic", "openrouter", "openai"];
const ROTULO: Record<ProvedorLlm, string> = { none: "Desligado (sem IA)", anthropic: "Anthropic", openrouter: "OpenRouter", openai: "OpenAI / compatível" };

function EditorEndpoint({ e, onChange, remover }: { e: Linha; onChange: (e: Linha) => void; remover?: () => void }) {
  return (
    <div className="endpoint">
      <label className="campo"><span>Provedor</span>
        <select value={e.provider} onChange={(x) => onChange({ ...e, provider: x.target.value as ProvedorLlm })}>
          {PROVEDORES.map((p) => <option key={p} value={p}>{ROTULO[p]}</option>)}
        </select>
      </label>
      {e.provider !== "none" && <>
        <label className="campo"><span>Modelo{e.provider === "openrouter" ? "s (vários separados por vírgula = fallback entre modelos)" : ""}</span>
          <input value={e.model} placeholder={e.provider === "anthropic" ? "claude-opus-5-5" : "qwen/qwen3-32b,meta-llama/llama-3.3-70b-instruct"} onChange={(x) => onChange({ ...e, model: x.target.value })} />
        </label>
        <label className="campo"><span>Chave de API {e.tem_chave && <small>salva: {e.chave_final}. Em branco mantém (se trocar o provedor, digite de novo).</small>}</span>
          <input type="password" autoComplete="off" value={e.api_key ?? ""} placeholder={e.tem_chave ? "••••••••" : "cole a chave"} onChange={(x) => onChange({ ...e, api_key: x.target.value })} />
        </label>
        {e.provider === "openai" && <label className="campo"><span>URL base (API compatível)</span>
          <input value={e.base_url} placeholder="https://..." onChange={(x) => onChange({ ...e, base_url: x.target.value })} /></label>}
      </>}
      {remover && <button className="btn texto perigo" onClick={remover}>Remover reserva</button>}
    </div>
  );
}

export default function PainelAjustes({ onFechar }: { onFechar: () => void }) {
  const [atual, setAtual] = useState<Ajustes | null>(null);
  const [llm, setLlm] = useState<Linha | null>(null);
  const [reservas, setReservas] = useState<Linha[]>([]);
  const [busca, setBusca] = useState<"seed" | "serper">("seed");
  const [serperChaves, setSerperChaves] = useState("");
  const [limite, setLimite] = useState(50);
  const [msg, setMsg] = useState<string | null>(null);
  const [teste, setTeste] = useState<ResultadoTeste | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const carregar = (a: Ajustes) => {
    setAtual(a); setLlm({ ...a.llm }); setReservas(a.fallbacks.map((f) => ({ ...f })));
    setBusca(a.busca_provider); setLimite(a.serper_limite_diario); setSerperChaves("");
  };
  useEffect(() => { apiAjustes.ver().then(carregar).catch((e) => setMsg(e.message)); }, []);

  const rodar = async (f: () => Promise<void>) => {
    setOcupado(true); setMsg(null);
    try { await f(); } catch (e: any) { setMsg(e.message); } finally { setOcupado(false); }
  };
  const payload = () => ({
    llm: { ...llm!, api_key: llm!.api_key || null },
    fallbacks: reservas.map((r) => ({ ...r, api_key: r.api_key || null })),
    busca_provider: busca, serper_api_keys: serperChaves.trim() ? serperChaves : null, serper_limite_diario: limite,
  });
  const salvar = () => rodar(async () => { carregar(await apiAjustes.salvar(payload())); setMsg("Salvo. Vale já para as próximas chamadas."); });
  const testar = (serper: boolean) => rodar(async () => { await apiAjustes.salvar(payload()).then(carregar); setTeste(await apiAjustes.testar(serper)); });
  const apagarChaves = (alvo: "llm" | "serper") => rodar(async () => {
    const p = payload();
    if (alvo === "llm") p.llm.api_key = ""; else p.serper_api_keys = "";
    carregar(await apiAjustes.salvar(p)); setMsg("Chave apagada.");
  });

  return (
    <div className="modal ajustes" role="dialog" aria-modal="true" aria-labelledby="titulo-ajustes" onKeyDown={(e) => e.key === "Escape" && onFechar()}>
      <div className="card">
        <div className="card-topo">
          <h2 id="titulo-ajustes">Ajustes</h2>
          <button className="btn icone" onClick={onFechar} aria-label="Fechar ajustes" title="Fechar">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden><path d="M4 4l8 8M12 4l-8 8" /></svg>
          </button>
        </div>
        {!llm || !atual ? <span className="muted" role="status">{msg ?? "Carregando…"}</span> : <>
          <p className="muted">Valem na hora e ficam salvos no servidor, fora do git, por cima do <code>.env</code>. As chaves nunca voltam inteiras para esta tela.</p>

          <section className="secao">
            <div className="card-topo"><h3>IA principal</h3>
              {llm.tem_chave && <button className="btn texto perigo" disabled={ocupado} onClick={() => apagarChaves("llm")}>Apagar chave</button>}</div>
            <EditorEndpoint e={llm} onChange={setLlm} />
          </section>

          <section className="secao">
            <div className="card-topo"><h3>Reservas</h3><span className="meta">tentadas na ordem se a principal falhar</span></div>
            {reservas.map((r, i) => (
              <EditorEndpoint key={r.id ?? i} e={r} onChange={(n) => setReservas(reservas.map((x, j) => (j === i ? n : x)))} remover={() => setReservas(reservas.filter((_, j) => j !== i))} />
            ))}
            {reservas.length === 0 && <p className="vazio">Nenhuma reserva. Sem ela, se a principal falhar o app segue sem IA.</p>}
            <button className="btn" onClick={() => setReservas([...reservas, { provider: "openrouter", model: "", base_url: "" }])}>Adicionar reserva</button>
          </section>

          <section className="secao">
            <div className="card-topo"><h3>Pesquisa de preço (Serper)</h3>
              {atual.serper_chaves.length > 0 && <button className="btn texto perigo" disabled={ocupado} onClick={() => apagarChaves("serper")}>Apagar chaves</button>}</div>
            <div className="campo"><span>Fonte dos preços</span>
              <div className="segmentado" role="group" aria-label="Fonte dos preços">
                <button aria-pressed={busca === "seed"} onClick={() => setBusca("seed")}>Seed (offline)</button>
                <button aria-pressed={busca === "serper"} onClick={() => setBusca("serper")}>Serper (preço real)</button>
              </div>
            </div>
            <label className="campo"><span>Chaves, separadas por vírgula {atual.serper_chaves.length > 0 && <small>salvas: {atual.serper_chaves.join(", ")}. Em branco mantém.</small>}</span>
              <input type="password" autoComplete="off" value={serperChaves} placeholder={atual.serper_chaves.length ? "••••••••" : "cole a(s) chave(s)"} onChange={(e) => setSerperChaves(e.target.value)} /></label>
            <label className="campo"><span>Limite diário de consultas</span>
              <input type="number" min={0} value={limite} onChange={(e) => setLimite(Math.max(0, Number(e.target.value) || 0))} /></label>
          </section>

          {teste && <div className="resultado-teste" role="status">
            {teste.llm.map((t) => <div key={t.endpoint}><span className={`pill ${t.ok ? "pos" : "neg"}`}>{t.ok ? "ok" : "falhou"}</span> {t.endpoint === 0 ? "Principal" : `Reserva ${t.endpoint}`} · {t.provider} · {t.model}{t.erro && <span className="neg"> — {t.erro}</span>}</div>)}
            {teste.llm.length === 0 && <div className="muted">Nenhuma IA configurada para testar.</div>}
            {teste.serper?.map((t, i) => <div key={i}><span className={`pill ${t.ok ? "pos" : "neg"}`}>{t.ok ? "ok" : "falhou"}</span> Serper {t.chave}{t.erro && <span className="neg"> — {t.erro}</span>}</div>)}
          </div>}
          {msg && <span role="alert" className="muted">{msg}</span>}
          <div className="acoes rodape">
            <button className="btn primario" disabled={ocupado} onClick={salvar}>Salvar</button>
            <button className="btn" disabled={ocupado} onClick={() => testar(false)}>Salvar e testar IA</button>
            <button className="btn" disabled={ocupado || (!serperChaves.trim() && !atual.serper_chaves.length)} onClick={() => testar(true)} title="Gasta 1 crédito por chave">Testar Serper</button>
          </div>
        </>}
      </div>
    </div>
  );
}

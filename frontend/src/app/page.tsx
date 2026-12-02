"use client";
import dynamic from "next/dynamic";
import { flushSync } from "react-dom";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Entrada, ErroBloco, Jogos, type Metas, Pecas, PropostaCard, Revisao, useAcao,
} from "@/components/Paineis";
import {
  api, type Build, type Cena, type CenaPrevia, type Componente, type ConsumoSerper, ErroApi, type Folga, formatarConsumoSerper, type Objetivos, type Proposta,
} from "@/lib/api";
import { ultimaVence } from "@/lib/painel";
import { MODOS, rotuloBuild } from "@/lib/formato";

import PainelAjustes from "@/components/Ajustes";
import PainelPeca, { idDaChave } from "@/components/PainelPeca";
import GuiaMontagem from "@/components/GuiaMontagem";
import Sticker from "@/components/Sticker";

const Cena3D = dynamic(() => import("@/components/Cena3D"), { ssr: false, loading: () => <span className="carregando" /> });

const METAS_INICIAIS: Metas = { modo: "agente", orcamento: 6000, cep: "" };

// etapas em linha (issue #46): o que entra, as peças (com resumo e compra), a montagem, a conferência e os jogos
const ETAPAS = [
  { id: "metas", nome: "Metas" },
  { id: "pecas", nome: "Peças" },
  { id: "3d", nome: "3D" },
  { id: "revisao", nome: "Revisão" },
  { id: "jogos", nome: "Jogos" },
] as const;
const INICIO = "pecas";
const conhecida = (v: string) => v === "nova" || ETAPAS.some((e) => e.id === v);

/** Marca: o nome em serifada itálica; o ponto laranja vem do CSS. */
function Marca({ onClick }: { onClick: () => void }) {
  return <a className="marca" href="#" onClick={(e) => { e.preventDefault(); onClick(); }}><Sticker tipo="energia" />Monta PC</a>;
}

/** Troca de aba com View Transition nativa: o canvas anima até a largura nova (a aba 3D ocupa a tela toda). */
function trocarCom(mudar: () => void) {
  if (!document.startViewTransition) return mudar();
  document.startViewTransition(() => flushSync(mudar)).ready.catch(() => {});   // pulada por outra transição: sem erro
}

function useVista(): [string, (v: string) => void] {
  const [vista, setVista] = useState(INICIO);
  const atual = useRef(vista);
  atual.current = vista;
  useEffect(() => {
    const destino = () => { const v = location.hash.slice(1); return conhecida(v) ? v : INICIO; };   // #visao e #compra antigos caem em Peças
    setVista(destino());
    const ler = () => {   // voltar/avançar do navegador; o hashchange disparado pelo próprio ir() não anima de novo
      const v = destino();
      if (v !== atual.current) trocarCom(() => setVista(v));
    };
    addEventListener("hashchange", ler);
    return () => removeEventListener("hashchange", ler);
  }, []);
  const ir = useCallback((v: string) => { trocarCom(() => { location.hash = v; setVista(v); scrollTo(0, 0); }); }, []);
  return [vista, ir];
}

export default function Pagina() {
  const [vista, ir] = useVista();
  const [ajustesAberto, setAjustesAberto] = useState(false);
  const [fonteDados, setFonteDados] = useState("");
  const [consumoSerper, setConsumoSerper] = useState<ConsumoSerper | null>(null);
  const [catalogo, setCatalogo] = useState<Record<string, Componente>>({});
  const [builds, setBuilds] = useState<Build[]>([]);
  const [build, setBuild] = useState<Build | null>(null);
  const [carregado, setCarregado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const [cena, setCena] = useState<Cena | null>(null);
  const [proposta, setProposta] = useState<Proposta | null>(null);
  const [aberta, setAberta] = useState<string | null>(null);       // peça aberta, comum à cena e ao painel
  const [painelAberto, setPainelAberto] = useState(false);          // janela flutuante "Peças da build" na aba 3D
  const [folgaAtiva, setFolgaAtiva] = useState<Folga["id"] | null>(null);   // régua ligada na cena
  const [fluxoLigado, setFluxoLigado] = useState(false);                         // setas e partículas do ar na cena
  const [destaque, setDestaque] = useState<string | null>(null);   // peça sob o mouse, na lista ou na cena
  // Prévia de troca: nunca grava; a última candidata pedida vence (respostas atrasadas são ignoradas)
  const [previa, setPrevia] = useState<{ de: string; para: string; cena: CenaPrevia } | null>(null);
  const [pedindo, setPedindo] = useState<{ de: string; para: string } | null>(null);
  const [erroPrevia, setErroPrevia] = useState<string | null>(null);
  const senhaPrevia = useRef(ultimaVence());
  const agenteAcao = useAcao();

  useEffect(() => {   // a grade do papel acende em volta do cursor (globals.css lê --mx e --my)
    const mover = (e: PointerEvent) => {
      document.documentElement.style.setProperty("--mx", `${e.clientX}px`);
      document.documentElement.style.setProperty("--my", `${e.clientY}px`);
    };
    addEventListener("pointermove", mover);
    return () => removeEventListener("pointermove", mover);
  }, []);

  useEffect(() => {
    let cancelado = false;
    setErro(null);
    Promise.all([api.saude(), api.catalogo(), api.builds()])
      .then(([s, c, b]) => {
        if (cancelado) return;
        setFonteDados(s.dados);
        setConsumoSerper(s.consumo_serper ?? null);
        setCatalogo(Object.fromEntries(c.map((x) => [x.id, x])));
        setBuilds(b);
        if (b.length) setBuild(b[b.length - 1]);
        setCarregado(true);
      })
      .catch(() => { if (!cancelado) setErro("Não deu para falar com a API. Confira se o backend está rodando."); });
    return () => { cancelado = true; };
  }, [tentativa]);

  const atualizar = useCallback((b: Build, nova = false) => {
    setBuild((atual) => nova || atual?.id === b.id ? b : atual);
    setBuilds((xs) => (xs.some((x) => x.id === b.id) ? xs.map((x) => (x.id === b.id ? b : x)) : [...xs, b]));
  }, []);

  const assinatura = build ? JSON.stringify([build.itens, build.achados.map((a) => a.id + a.status)]) : "";
  useEffect(() => {
    if (build && vista === "3d") api.cena(build.id).then(setCena).catch(() => setCena(null));
  }, [vista, build?.id, assinatura]);
  useEffect(() => { setAberta(null); setDestaque(null); }, [build?.id]);
  useEffect(() => { if (aberta) setPainelAberto(true); }, [aberta]);   // peça aberta na cena: o detalhe dela está no painel
  useEffect(() => { setProposta(null); }, [build?.id, build?.objetivos.jogos.join(), build?.objetivos.resolucao, build?.objetivos.fps_alvo]);

  const mensagem = (e: unknown) => (e instanceof ErroApi || e instanceof Error ? e.message : String(e));
  const pedirPrevia = useCallback((de: string, para: string) => {
    if (!build) return;
    const n = senhaPrevia.current.pedir();
    setPedindo({ de, para }); setErroPrevia(null);
    api.previa(build.id, de, para)
      .then((c) => { if (senhaPrevia.current.vale(n)) { setPrevia({ de, para, cena: c }); setPedindo(null); } })
      .catch((e) => { if (senhaPrevia.current.vale(n)) { setErroPrevia(mensagem(e)); setPedindo(null); } });
  }, [build?.id]);
  const cancelarPrevia = useCallback(() => { senhaPrevia.current.pedir(); setPrevia(null); setPedindo(null); }, []);
  const aplicarTroca = useCallback(async () => {
    if (!build || !previa) return;
    try {
      const b = await api.trocar(build.id, previa.de, previa.para);
      cancelarPrevia(); atualizar(b); setAberta(previa.para);
    } catch (e) { setErroPrevia(mensagem(e)); }
  }, [build?.id, previa]);
  // a build mudou (aqui ou em outra aba) ou a aba 3D saiu de cena: a prévia não vale mais
  useEffect(() => { cancelarPrevia(); setErroPrevia(null); }, [build?.id, assinatura, vista]);
  // a régua vale para a build montada: some ao abrir peça, entrar em prévia, trocar de build ou sair da aba
  useEffect(() => { if (aberta || previa || pedindo) setFolgaAtiva(null); }, [aberta, previa, pedindo]);
  useEffect(() => setFolgaAtiva(null), [build?.id, vista]);
  useEffect(() => { if (aberta || previa || pedindo) setFluxoLigado(false); }, [aberta, previa, pedindo]);   // o fluxo vale para a build montada
  useEffect(() => setFluxoLigado(false), [build?.id, vista]);
  const folga = cena?.folgas?.find((f) => f.id === folgaAtiva) ?? null;   // número sempre da cena atual
  useEffect(() => {   // Esc com régua ativa tira só a régua
    if (!folgaAtiva) return;
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") setFolgaAtiva(null); };
    addEventListener("keydown", tecla);
    return () => removeEventListener("keydown", tecla);
  }, [folgaAtiva]);
  useEffect(() => {   // a peça aberta deixou de ser a que está sendo trocada (voltar à lista, clique fora): prévia órfã
    const de = previa?.de ?? pedindo?.de;
    if (de && idDaChave(aberta) !== de) cancelarPrevia();
  }, [aberta]);
  useEffect(() => {   // na prévia, Esc cancela (a cena não fecha a peça aberta por baixo)
    if (!previa && !pedindo) return;
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") cancelarPrevia(); };
    addEventListener("keydown", tecla);
    return () => removeEventListener("keydown", tecla);
  }, [previa, pedindo]);

  const navegar = ir;
  const rotulo = (b: Build) => `${rotuloBuild(b)} · ${MODOS[b.modo].nome}`;
  const abertos = build?.achados.filter((a) => a.status === "aberto") ?? [];
  const bloqueantes = abertos.filter((a) => a.severidade === "bloqueante").length;
  const metasDaBuild = useMemo<Metas>(() => (build ? { modo: build.modo, orcamento: build.orcamento, cep: build.cep } : METAS_INICIAIS), [build?.modo, build?.orcamento, build?.cep]);
  const tiposNaBuild = new Set(build?.itens.map((i) => catalogo[i.componente_id]?.tipo));
  const podeEstimar = tiposNaBuild.has("cpu") && tiposNaBuild.has("gpu");

  const agente = {
    ocupado: agenteAcao.ocupado,
    rodar: () => build && agenteAcao.rodar(async () => setProposta(await api.agente(build.id))),
    proposta: (
      <>
        <ErroBloco erro={agenteAcao.erro} />
        {proposta && build && (
          <PropostaCard proposta={proposta} build={build} catalogo={catalogo} ocupado={agenteAcao.ocupado} onDescartar={() => setProposta(null)}
            onAplicar={(perfil) => agenteAcao.rodar(async () => { atualizar(await api.aplicar(build.id, { proposta: true, perfil })); setProposta(null); })} />
        )}
      </>
    ),
  };

  const [criando, setCriando] = useState(false);   // build nova no modo agente: a tela só muda quando o agente terminar
  const criar = async (f: Metas) => {
    setCriando(true);
    try {
      const b = await api.criar(f);
      atualizar(b, true);
      // modo agente: escolher "Agente" e criar já é o clique que aceita a proposta (perfil padrão; "Montar de novo" mostra as outras).
      // Erro do agente aparece no Resumo (agente.proposta), com a build já criada.
      if (f.modo === "agente") await agenteAcao.rodar(async () => { await api.agente(b.id); atualizar(await api.aplicar(b.id, { proposta: true })); });
      navegar(INICIO);
    } finally { setCriando(false); }
  };
  const salvarMetas = async (f: Metas) => { if (build) { atualizar(await api.atualizar(build.id, f)); navegar(INICIO); } };
  const salvarJogos = async (objetivos: Objetivos) => {
    if (build) atualizar(await api.atualizar(build.id, { objetivos }));
  };
  const limparTudo = async () => {
    if (!confirm("Apagar todas as builds salvas e as preferências deste navegador? Não dá para desfazer.")) return;
    try {
      await api.limpar();
      try { localStorage.clear(); } catch { /* sem armazenamento */ }
      setBuilds([]); setBuild(null); setProposta(null); setCena(null); setErro(null);
      navegar("nova");
    } catch (e) { setErro(mensagem(e)); }
  };
  const semBuild = carregado && !build;
  const vistaAtual = semBuild || criando ? "nova" : vista;
  // etapa feita: o que já dá para afirmar com os dados da build
  const feita: Record<string, boolean> = {
    metas: !!build, pecas: !!build?.itens.length, revisao: !!build?.itens.length && bloqueantes === 0,
  };

  return (
    <>
      <header className="topo">
        <div className="topo-in">
          <Marca onClick={() => navegar(INICIO)} />
          {build && !criando && (
            <nav className="passos" aria-label="Etapas">
              {ETAPAS.map((v, i) => (
                <a key={v.id} href={`#${v.id}`} aria-current={vistaAtual === v.id ? "page" : undefined} onClick={(e) => { e.preventDefault(); navegar(v.id); }}>
                  <span className={`n ${feita[v.id] && vistaAtual !== v.id ? "feito" : ""}`} aria-hidden>{feita[v.id] && vistaAtual !== v.id ? <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M2 5.2l2 2L8 3" /></svg> : i + 1}</span>
                  {v.nome}
                  {feita[v.id] && <span className="sr"> (feito)</span>}
                  {v.id === "revisao" && abertos.length > 0 && <span className={`alerta num ${bloqueantes ? "neg" : ""}`} aria-label={`${abertos.length} abertos`} title="Problemas abertos">{abertos.length} {abertos.length === 1 ? "aberto" : "abertos"}</span>}
                </a>
              ))}
            </nav>
          )}
          <div className="topo-dir">
            {builds.length > 0 && (
              <select value={build?.id ?? ""} aria-label="Trocar de build" disabled={criando} onChange={(e) => { setBuild(builds.find((b) => b.id === e.target.value) ?? null); navegar(INICIO); }}>
                {builds.map((b) => <option key={b.id} value={b.id}>{rotuloBuild(b)}</option>)}
              </select>
            )}
            {builds.length > 0 && <button className="btn" disabled={criando} onClick={limparTudo}>Limpar dados</button>}
            <button className="btn" disabled={criando} onClick={() => navegar("nova")}>Nova build</button>
            <button className="btn icone" onClick={() => setAjustesAberto(true)} aria-label="Ajustes" title="Ajustes">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
              </svg>
            </button>
          </div>
        </div>
      </header>

      {ajustesAberto && <PainelAjustes onFechar={() => setAjustesAberto(false)} />}

      <main className={`canvas ${build && vistaAtual === "3d" ? "largo" : ""}`}>
        {erro && <ErroBloco erro={erro} onTentar={() => setTentativa((t) => t + 1)} />}
        {!carregado && !erro && <><span className="carregando" style={{ width: 320, height: 24 }} /><span className="carregando" /></>}

        {carregado && (vistaAtual === "nova" || vistaAtual === "metas") && (
          <>
            <div className="titulo titulo-ilustrado">
              <div>
                <h1>{vistaAtual === "nova" ? "Nova build" : "Metas da build"}</h1>
                <p className="sub">Defina o orçamento e como você quer escolher as peças. Depois da montagem, confira o desempenho na aba Jogos.</p>
              </div>
              <GuiaMontagem etapa="metas" />
            </div>
            {vistaAtual === "nova"
              ? <Entrada key="nova" inicial={METAS_INICIAIS} onEnviar={criar} onCancelar={build ? () => navegar(INICIO) : undefined} rotulo="Criar build"
                  rotuloOcupado={(f) => (f.modo === "agente" ? "Montando com o agente…" : "Criando…")} />
              : <Entrada key={build?.id} inicial={metasDaBuild} onEnviar={salvarMetas} onCancelar={() => navegar(INICIO)} rotulo="Salvar metas" />}
          </>
        )}

        {build && vistaAtual === "pecas" && <Pecas build={build} catalogo={catalogo} onBuild={atualizar} ir={navegar} agente={agente} podeEstimar={podeEstimar} />}
        {build && vistaAtual === "revisao" && <Revisao build={build} catalogo={catalogo} onBuild={atualizar} />}
        {build && vistaAtual === "jogos" && (
          <Jogos key={build.id} build={build} builds={builds} rotulo={rotulo} onSalvar={salvarJogos}
            podeEstimar={podeEstimar} irParaPecas={() => navegar("pecas")} />
        )}
        {build && vistaAtual === "3d" && (
          <section className="card" aria-label="Cena 3D">
            {cena ? (
              <Cena3D key={build?.id} buildId={build?.id} cena={previa?.cena ?? cena} aberta={aberta} onAberta={setAberta} destaque={destaque}
                onDestaque={setDestaque} previa={previa && { para: previa.para }} escNoPainel={!!(previa || pedindo || folgaAtiva)} folga={folga}
                fluxoLigado={fluxoLigado} onFluxo={setFluxoLigado} onAdesivo={() => setPainelAberto(false)}
                sobre={painelAberto ? (
                  <div className="janela-painel">
                    <button className="btn pequeno fechar" aria-label="Fechar peças da build" onClick={() => { setPainelAberto(false); setAberta(null); }}>✕</button>
                    <PainelPeca build={build} catalogo={catalogo} cena={cena} aberta={aberta} onAberta={setAberta}
                      destaque={destaque} onDestaque={setDestaque} onBuild={atualizar}
                      previa={previa} pedindo={pedindo} erroPrevia={erroPrevia}
                      onPrevia={pedirPrevia} onCancelarPrevia={cancelarPrevia} onAplicarTroca={aplicarTroca}
                      folgaAtiva={folga ? folgaAtiva : null} onFolga={setFolgaAtiva} onFluxo={() => setFluxoLigado(true)} />
                  </div>
                ) : <button className="btn abrir-painel" onClick={() => setPainelAberto(true)}>
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
                    <path d="M5.5 4h8M5.5 8h8M5.5 12h8" /><circle cx="2.5" cy="4" r=".6" fill="currentColor" /><circle cx="2.5" cy="8" r=".6" fill="currentColor" /><circle cx="2.5" cy="12" r=".6" fill="currentColor" />
                  </svg>
                  Peças da build
                </button>} />
            ) : <span className="carregando" />}
          </section>
        )}
        {fonteDados && (
          <p className="fonte-dados">
            {fonteDados}
            {consumoSerper && ` · ${formatarConsumoSerper(consumoSerper)}`}
          </p>
        )}
      </main>
    </>
  );
}

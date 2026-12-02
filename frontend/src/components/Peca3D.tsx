"use client";
// Renderizador único das peças procedurais (lib/peca.ts): leitura de PerfilVisual (paleta, acabamento, LED),
// flatShading desligado apenas em primitivas curvas (fan, cilindro, tubo, curva) e separação entre seleção
// (`aberto`: peça sai montada pela lateral) e explosão (`nivelExplosao`: 0..1 nas subpeças).
import { Edges, Line } from "@react-three/drei";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { type MutableRefObject, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { BoxGeometry, type BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, EdgesGeometry, ExtrudeGeometry, type Group, Matrix4, MeshStandardMaterial, Path, Shape, TubeGeometry, Vector2, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { loteDaFace } from "../lib/adesivo";
import type { Caixa, Vec3 } from "../lib/cena";
import { type Forma, type Lote, type Modelo, type PerfilVisual, type Sub, type Tom, lotes, progressoExplosao } from "../lib/peca";

const TINTA = "#0b131c", ZERO: Vec3 = [0, 0, 0];
const PULSO = new Color("#ff2a1a");   // conflito: tem prioridade sobre o destaque
const COR: Record<Tom, string> = {
  lo: "#2c3d51", mid: "#3f5671", hi: "#7d93ad", lit: "#dfe8ef",
  pcb: "#2a5241", ouro: "#c8a04c", cobre: "#b9774a", metal: "#9aa7b6", escuro: "#16202b", vidro: "#9fc4e8", trilha: "#4f9273", led: "#7dd3fc",
};

/** Acabamento padrão por tom (IBL via Environment permite metalness realista). */
const ACABAMENTO: Partial<Record<Tom, { metalness: number; roughness: number }>> = {
  metal: { metalness: 0.65, roughness: 0.35 }, ouro: { metalness: 0.75, roughness: 0.3 }, cobre: { metalness: 0.72, roughness: 0.34 },
  pcb: { metalness: 0.08, roughness: 0.55 }, lit: { metalness: 0.12, roughness: 0.32 }, vidro: { metalness: 0.1, roughness: 0.1 },
  led: { metalness: 0.1, roughness: 0.25 },
};

const CURVAS = new Set<Forma["tipo"]>(["fan", "cilindro", "tubo", "curva"]);

/** Pá curva: crescente do cubo até a ponta, varrida para trás, no plano xz. */
export function geometriaPa(r: number): BufferGeometry {
  const r0 = r * 0.3, r1 = r * 0.95, varre = 0.95, N = 10;
  const pt = (u: number, larg: number) => { const a = -varre * u * u + larg; const rr = r0 + (r1 - r0) * u; return [rr * Math.cos(a), rr * Math.sin(a)] as const; };
  const forma = new Shape();
  for (let i = 0; i <= N; i++) { const [x, y] = pt(i / N, 0); i ? forma.lineTo(x, y) : forma.moveTo(x, y); }
  for (let i = N; i >= 0; i--) { const [x, y] = pt(i / N, 0.5 - 0.12 * (i / N)); forma.lineTo(x, y); }
  return new ExtrudeGeometry(forma.closePath(), { depth: 0.8, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -0.4, 0);
}

/** Moldura cilíndrica do fan: parede fina fechada ocupando toda a profundidade `t` e raio externo `r`. */
export function geometriaShroud(r: number, t: number): BufferGeometry {
  const rIn = Math.max(r * 0.955, r - 2.0);
  const forma = new Shape().absarc(0, 0, r, 0, Math.PI * 2, false);
  forma.holes.push(new Path().absarc(0, 0, rIn, 0, Math.PI * 2, true));
  return new ExtrudeGeometry(forma, { depth: t, bevelEnabled: false, curveSegments: 24 })
    .rotateX(-Math.PI / 2)
    .translate(0, -t / 2, 0);
}

type De<T extends Forma["tipo"]> = Extract<Forma, { tipo: T }>;

function geometriaAletas(tam: Vec3, { n, passo, esp, eixo }: De<"aletas">): BufferGeometry {
  const placas = Array.from({ length: n }, (_, i) => eixo === "z"
    ? new BoxGeometry(tam[0], tam[1], esp).translate(0, 0, -tam[2] / 2 + passo * (i + 0.5))
    : new BoxGeometry(esp, tam[1], tam[2]).translate(-tam[0] / 2 + passo * (i + 0.5), 0, 0));
  return mergeGeometries(placas);
}

function geometriaGrade(tam: Vec3, f: De<"grade">): BufferGeometry {
  const n = f.n, cheio = f.cheio ?? 0.6;
  const cel = tam.map((v, i) => v / n[i]), lado = cel.map((v, i) => (n[i] > 1 ? v * cheio : v));
  const caixas: BufferGeometry[] = [];
  for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++)
    caixas.push(new BoxGeometry(lado[0], lado[1], lado[2]).translate(
      -tam[0] / 2 + cel[0] * (i + 0.5), -tam[1] / 2 + cel[1] * (j + 0.5), -tam[2] / 2 + cel[2] * (k + 0.5)));
  return mergeGeometries(caixas);
}

function geometriaPlaca(s: Sub, f: De<"placa">): BufferGeometry {
  if (f.eixo === "x") {
    const [t, h, w] = s.tam;
    const forma = new Shape().moveTo(-w / 2, -h / 2).lineTo(w / 2, -h / 2).lineTo(w / 2, h / 2).lineTo(-w / 2, h / 2).closePath();
    // furos em coordenadas da placa (-z, y): rotateY(+90°) leva x_shape → -z_mundo e z_shape → x_mundo
    for (const u of f.furos) forma.holes.push(new Path().absarc(-(u.z - s.pos[2]), (u.y ?? 0) - s.pos[1], u.r, 0, Math.PI * 2, true));
    return new ExtrudeGeometry(forma, { depth: t, bevelEnabled: false, curveSegments: 40 }).translate(0, 0, -t / 2).rotateY(Math.PI / 2);
  }
  const [w, t, h] = s.tam;
  const forma = new Shape().moveTo(-w / 2, -h / 2).lineTo(w / 2, -h / 2).lineTo(w / 2, h / 2).lineTo(-w / 2, h / 2).closePath();
  // furos em coordenadas da placa (x, -z): a rotação abaixo leva o y do Shape para -z
  for (const u of f.furos) forma.holes.push(new Path().absarc((u.x ?? 0) - s.pos[0], -(u.z - s.pos[2]), u.r, 0, Math.PI * 2, true));
  return new ExtrudeGeometry(forma, { depth: t, bevelEnabled: false, curveSegments: 40 }).rotateX(-Math.PI / 2).translate(0, -t / 2, 0);
}

// O Shape vive em XY e extruda em Z; a troca cíclica de eixos leva a extrusão para x ou y (ordem dos pontos em lib/peca.ts).
const GIRO = {
  x: new Matrix4().makeBasis(new Vector3(0, 1, 0), new Vector3(0, 0, 1), new Vector3(1, 0, 0)),
  y: new Matrix4().makeBasis(new Vector3(0, 0, 1), new Vector3(1, 0, 0), new Vector3(0, 1, 0)),
  z: new Matrix4(),
};
function geometriaPerfil(tam: Vec3, f: De<"perfil">): BufferGeometry {
  const comp = tam["xyz".indexOf(f.eixo)];
  return new ExtrudeGeometry(new Shape(f.pontos.map(([a, b]) => new Vector2(a, b))), { depth: comp, bevelEnabled: false })
    .translate(0, 0, -comp / 2).applyMatrix4(GIRO[f.eixo]);
}

/** Geometria de uma subpeça (menos o fan), centrada nela e já na orientação final. */
function geometriaSub(s: Sub): BufferGeometry {
  const f = s.forma;
  switch (f.tipo) {
    case "tubo": return new CylinderGeometry(f.raio, f.raio, s.tam[0], 16).rotateZ(Math.PI / 2);
    case "cilindro": return f.eixo === "z" ? new CylinderGeometry(f.raio, f.raio, s.tam[2], 24).rotateX(Math.PI / 2) : new CylinderGeometry(f.raio, f.raio, s.tam[1], 24);
    case "aletas": return geometriaAletas(s.tam, f);
    case "grade": return geometriaGrade(s.tam, f);
    case "placa": return geometriaPlaca(s, f);
    case "perfil": return geometriaPerfil(s.tam, f);
    case "curva": return new TubeGeometry(new CatmullRomCurve3(f.pontos.map((p) => new Vector3(...p)), false, "catmullrom", 0.25), f.pontos.length * 8, f.raio, 12);
    default: return new BoxGeometry(...s.tam);
  }
}

/** Malha única de um lote: triângulos fundidos, segmentos do contorno, grupos curvos/planos e faixas de rótulo. */
export function malhaLote(l: Lote, comContorno = true) {
  const geos: BufferGeometry[] = [], contorno: number[] = [], faixas: { fim: number; nome: string }[] = [];
  const spans: { inicio: number; contagem: number; curvo: boolean }[] = [];
  let tri = 0, temCurva = false, temPlana = false;
  for (const s of l.subs) {
    const g0 = geometriaSub(s), g = (g0.index ? g0.toNonIndexed() : g0).translate(s.pos[0] - l.pos[0], s.pos[1] - l.pos[1], s.pos[2] - l.pos[2]);
    const contagem = g.attributes.position.count;
    const curvo = CURVAS.has(s.forma.tipo);
    if (curvo) temCurva = true; else temPlana = true;
    spans.push({ inicio: tri * 3, contagem, curvo });
    geos.push(g);
    tri += contagem / 3;
    faixas.push({ fim: tri, nome: rotulo(s) });
    if (comContorno && s.forma.tipo !== "grade") {
      const limiar = curvo ? 35 : 20;
      for (const v of new EdgesGeometry(g, limiar).attributes.position.array) contorno.push(v);   // pinos e trilhas ficam sem contorno
    }
  }
  const geo = mergeGeometries(geos);
  const misto = temCurva && temPlana;
  if (misto) for (const sp of spans) geo.addGroup(sp.inicio, sp.contagem, sp.curvo ? 1 : 0);
  return { geo, contorno, faixas, misto, curvo: temCurva && !temPlana };
}

function Fan({ s, mat, spin, contorno }: { s: Sub & { forma: { tipo: "fan" } }; mat: (t: Tom, curvo: boolean) => MeshStandardMaterial; spin: React.RefObject<Group[]>; contorno: boolean }) {
  const emX = s.forma.eixo === "x";
  const t = emX ? s.tam[0] : s.tam[1], n = s.forma.pas;
  const r = Math.min(s.forma.raio, Math.min(s.tam[emX ? 1 : 0], s.tam[2]) / 2);
  const shroud = useMemo(() => geometriaShroud(r, t), [r, t]);
  const pa = useMemo(() => geometriaPa(r), [r]);
  useEffect(() => () => { shroud.dispose(); pa.dispose(); }, [shroud, pa]);
  const ud = { nome: rotulo(s) };
  return (
    <group rotation={emX ? [0, 0, -Math.PI / 2] : [0, 0, 0]}>
      <mesh geometry={shroud} material={mat("lo", true)} userData={ud}>
        {contorno && <Edges color={TINTA} threshold={40} geometry={shroud} />}
      </mesh>
      <group ref={(g) => { if (!g) return; spin.current.push(g); return () => { spin.current = spin.current.filter((x) => x !== g); }; }}>
        <mesh material={mat("mid", true)} userData={ud}>
          <cylinderGeometry args={[r * 0.32, r * 0.32, t * 0.8, 32]} />
          {contorno && <Edges color={TINTA} threshold={30} />}
        </mesh>
        <mesh material={mat("lit", true)} position={[0, -t * 0.4 - 0.15, 0]} userData={ud}>
          <cylinderGeometry args={[r * 0.22, r * 0.22, 0.3, 32]} />
          {contorno && <Edges color={TINTA} threshold={30} />}
        </mesh>
        {Array.from({ length: n }, (_, i) => (
          <mesh key={i} geometry={pa} material={mat("hi", true)} rotation={[0, (i / n) * Math.PI * 2, 0]} userData={ud}>
            {contorno && <Edges color={TINTA} threshold={30} geometry={pa} />}
          </mesh>
        ))}
      </group>
    </group>
  );
}

const rotulo = (s: Sub) => s.fonte === "estimado" ? `${s.nome} (estimado)` : s.fonte === "norma" ? `${s.nome} (norma)` : s.nome;

const semRaio = () => null;

/** `faz`: projeta sombra (exceto vidro). `recebe`: só na peça aberta ou no gabinete, para o teto/paredes não escurecerem o interior montado. */
function Parte({ l, mat, spin, contorno, faz, recebe }: { l: Lote; mat: (t: Tom, curvo: boolean) => MeshStandardMaterial; spin: React.RefObject<Group[]>; contorno: boolean; faz: boolean; recebe: boolean }) {
  const s = l.subs[0], fan = s.forma.tipo === "fan";
  const m = useMemo(() => (fan ? null : malhaLote(l, contorno)), [l, fan, contorno]);
  useEffect(() => () => m?.geo.dispose(), [m]);
  if (!m) return <Fan s={s as Sub & { forma: { tipo: "fan" } }} mat={mat} spin={spin} contorno={contorno} />;
  const material = m.misto ? [mat(s.tom, false), mat(s.tom, true)] : mat(s.tom, m.curvo);
  // o vidro não intercepta cliques nas peças de dentro
  return (
    <mesh geometry={m.geo} material={material} userData={{ faixas: m.faixas }} castShadow={faz && s.tom !== "vidro"} receiveShadow={recebe} {...(s.tom === "vidro" ? { raycast: semRaio } : {})}>
      {m.contorno.length > 0 && <Line segments points={m.contorno} color={TINTA} lineWidth={1} raycast={semRaio} />}
    </mesh>
  );
}

/** Nome da subpeça sob o ponteiro: o da malha, ou o da faixa de triângulos atingida numa malha fundida. */
function nomeEm(e: { object: { userData: Record<string, any> }; faceIndex?: number | null }): string {
  const { nome, faixas } = e.object.userData as { nome?: string; faixas?: { fim: number; nome: string }[] };
  return nome ?? faixas?.find((f) => (e.faceIndex ?? 0) < f.fim)?.nome ?? "";
}

export interface PecaRenderProps {
  c: Caixa;
  modelo: Modelo;
  escala: number;
  aberto: boolean;
  oculta: boolean;
  reduzido: boolean;
  posicao: (t: number) => Vec3 | null;   // posição montada (tutorial incluso), em mm
  saida: number;                         // quanto a placa sai do gabinete em +Z quando aberta, em mm
  onClick: (e: ThreeEvent<MouseEvent>) => void;
  /** Ponteiro andando sobre a peça (null ao sair): a cena usa para a prévia do adesivo. */
  onMover?: (e: ThreeEvent<PointerEvent> | null) => void;
  /** Desenhados no espaço local da peça (mm, já com a posição e a rotação dela): os adesivos do gabinete andam junto. */
  children?: React.ReactNode;
  /** Presos a um painel (normal da face, no espaço local): quando a peça explode, andam com o painel daquela face. */
  presos?: { normal: Vec3; ponto: Vec3; no: React.ReactNode }[];
  /** O clique atravessa esta peça (colando adesivo: quem recebe é o gabinete atrás dela). */
  passaClique?: boolean;
  onHover: (n: string | null) => void;
  onToque?: (nome: string) => void;      // toque (dedo): a cena decide se mostra o nome ou abre
  destacada?: boolean;                   // hover sincronizado com o painel ou candidata da prévia
  corDestaque?: string;
  moveis?: (t: number) => string[] | undefined;   // prefixos de id das subpeças a que `encaixe` se aplica; ausente = todas
  encaixe?: number | ((t: number) => number);     // subpeças móveis (travas, alavanca, parafusos): 0 = fechadas (padrão), 1 = abertas
  perfil?: PerfilVisual | null;
  explodida?: boolean;
  nivelExplosao?: number;                // 0..1: explosão das subpeças (independente de `aberto`)
  ledLigado?: boolean;
  saidaRef?: MutableRefObject<number>;   // preserva deslocamento +Z contínuo ao alternar GLTF <-> procedural
}

export default function Peca3D({
  c, modelo, escala, aberto, oculta, reduzido, posicao, saida, onClick, onHover,
  encaixe = 0, moveis, destacada = false, corDestaque = "#66c0f4", onToque, onMover, children, presos = [], passaClique = false,
  perfil: perfilProp, nivelExplosao = 0, ledLigado = true, saidaRef,
}: PecaRenderProps) {
  const perfil = perfilProp !== undefined ? perfilProp : c.perfil_visual;
  const destaque = useMemo(() => new Color(corDestaque), [corDestaque]);
  const ledCor = useMemo(() => new Color(perfil?.led?.cor ?? perfil?.paleta?.led ?? COR.led), [perfil]);
  const ledIntensidade = perfil?.led?.intensidade ?? 0.9;
  const maxOrdem = Math.max(...modelo.partes.map((p) => p.ordem));
  const grupos = useMemo(() => lotes(modelo.partes), [modelo]);
  const doLote = (i: number) => presos.filter((p) => loteDaFace(grupos, p.normal, p.ponto) === i).map((p) => p.no);

  const { matsFlat, matsSmooth } = useMemo(() => {
    const flat = {} as Record<Tom, MeshStandardMaterial>;
    const smooth = {} as Record<Tom, MeshStandardMaterial>;
    for (const t of Object.keys(COR) as Tom[]) {
      const cor = t === "led"
        ? (perfil?.led?.cor ?? perfil?.paleta?.led ?? COR.led)
        : (perfil?.paleta?.[t] ?? COR[t]);
      const base = ACABAMENTO[t] ?? {};
      const custom = perfil?.acabamento?.[t] ?? {};
      const props = { color: cor, emissive: "#ff2a1a", emissiveIntensity: 0, ...base, ...custom };
      flat[t] = new MeshStandardMaterial({ ...props, flatShading: true });
      smooth[t] = new MeshStandardMaterial({ ...props, flatShading: false });
      if (t === "vidro") {
        Object.assign(flat[t], { transparent: true, opacity: 0.1, depthWrite: false });
        Object.assign(smooth[t], { transparent: true, opacity: 0.1, depthWrite: false });
      }
    }
    return { matsFlat: flat, matsSmooth: smooth };
  }, [perfil]);
  useEffect(() => () => {
    for (const m of Object.values(matsFlat)) m.dispose();
    for (const m of Object.values(matsSmooth)) m.dispose();
  }, [matsFlat, matsSmooth]);

  const mat = (t: Tom, curvo: boolean) => (curvo ? matsSmooth[t] : matsFlat[t]);
  const raiz = useRef<Group>(null);
  const partes = useRef<(Group | null)[]>([]);
  const spin = useRef<Group[]>([]);
  const saidaLocal = useRef(0);
  const saidaAtual = saidaRef ?? saidaLocal;
  const nivelAtual = useRef(0);

  useLayoutEffect(() => {
    const g = raiz.current;
    if (g) g.position.set(c.pos[0] * escala, c.pos[1] * escala, (c.pos[2] + saidaAtual.current) * escala);
  }, []);

  useFrame(({ clock }, dt) => {
    const g = raiz.current;
    if (!g) return;
    const agora = clock.elapsedTime;
    const base = posicao(agora), encTodas = typeof encaixe === "function" ? encaixe(agora) : encaixe, quais = moveis?.(agora);
    g.visible = base != null && !oculta;
    if (!base) return;

    saidaAtual.current += ((aberto ? saida : 0) - saidaAtual.current) * (reduzido ? 1 : 1 - Math.exp(-dt * 6));
    g.position.set(base[0] * escala, base[1] * escala, (base[2] + saidaAtual.current) * escala);

    const alvoNivel = Math.min(1, Math.max(0, nivelExplosao));
    if (reduzido) {
      nivelAtual.current = alvoNivel;
    } else {
      nivelAtual.current += (alvoNivel - nivelAtual.current) * (1 - Math.exp(-dt * 8));
      if (Math.abs(alvoNivel - nivelAtual.current) < 0.002) nivelAtual.current = alvoNivel;
    }
    const durTotal = maxOrdem * 0.07 + 0.55;

    grupos.forEach((l, i) => {
      const o = partes.current[i];
      if (!o) return;
      const k = nivelAtual.current <= 0 ? 0 : progressoExplosao(l.ordem, maxOrdem, nivelAtual.current * durTotal, true);
      const enc = !quais || quais.some((q) => l.subs[0].id.startsWith(q)) ? encTodas : 0;
      const d = l.movel?.desloca ?? ZERO, gira = l.movel?.gira;
      o.position.set(l.pos[0] + l.explode[0] * k + d[0] * enc, l.pos[1] + l.explode[1] * k + d[1] * enc, l.pos[2] + l.explode[2] * k + d[2] * enc);
      if (gira) o.rotation.set(gira[0] * enc, gira[1] * enc, gira[2] * enc);
    });

    if (!reduzido) for (const f of spin.current) f.rotation.y += dt * (aberto ? 0.4 : 1.6);

    const pulso = c.conflito && !aberto ? 0.35 + 0.35 * Math.sin(agora * 4) : 0;
    for (const mapa of [matsFlat, matsSmooth]) {
      for (const [t, m] of Object.entries(mapa) as [Tom, MeshStandardMaterial][]) {
        if (pulso > 0) {
          m.emissive.copy(PULSO);
          m.emissiveIntensity = pulso;
        } else if (destacada) {
          m.emissive.copy(destaque);
          m.emissiveIntensity = 0.35;
        } else if (t === "led") {
          m.emissive.copy(ledCor);
          m.emissiveIntensity = ledLigado ? ledIntensidade : 0;
        } else {
          m.emissiveIntensity = 0;
        }
      }
    }
  });

  type Ev = Parameters<typeof nomeEm>[0] & { stopPropagation: () => void; pointerType?: string };
  const nome = (e: Ev) => (aberto ? `${c.nome} · ${nomeEm(e)}` : c.nome);
  // no toque, over/out chegam juntos com o dedo e apagariam o nome: o nome vem do estado do toque (onToque)
  const passar = (e: Ev) => { if (e.pointerType === "touch") return; e.stopPropagation(); onHover(nome(e)); };
  const deDedo = useRef(false);
  const nomeGrupo = c.chave === c.id ? `peca-${c.id}` : `peca-${c.chave}`;
  const dadosGrupo = useMemo(() => ({
    id: c.chave === c.id ? c.id : c.chave,
    componentId: c.id,
    tamMm: c.tam,
    perfil: perfil?.chave ?? null,
  }), [c.chave, c.id, c.tam, perfil?.chave]);

  return (
    <group
      ref={raiz}
      name={nomeGrupo}
      userData={dadosGrupo}
      position={[c.pos[0] * escala, c.pos[1] * escala, c.pos[2] * escala]}
      scale={escala}
      rotation={c.rot}
      onPointerDown={(e) => { deDedo.current = e.pointerType === "touch"; }}
      onClick={(e) => { if (passaClique) return; e.stopPropagation(); if (deDedo.current && onToque) onToque(nome(e)); else onClick(e); }}
      onPointerOver={passar} onPointerMove={aberto || onMover ? (e) => { if (aberto) passar(e); onMover?.(e); } : undefined}   // numa malha fundida o rótulo muda sem trocar de objeto
      onPointerOut={(e) => { if (e.pointerType !== "touch") onHover(null); onMover?.(null); }}>
      {grupos.map((l, i) => (
        <group key={l.subs[0].id} ref={(o) => { partes.current[i] = o; }} position={l.pos}>
          <Parte l={l} mat={mat} spin={spin} contorno faz recebe={aberto || c.tipo === "gabinete"} />
          {/* o grupo do lote fica em l.pos: volta à origem da peça para o preso usar as coordenadas dela */}
          <group position={[-l.pos[0], -l.pos[1], -l.pos[2]]}>{doLote(i)}</group>
        </group>
      ))}
      {doLote(-1)}
      {children}
    </group>
  );
}

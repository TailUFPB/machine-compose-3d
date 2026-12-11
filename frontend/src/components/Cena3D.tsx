"use client";
// Cena 3D paramétrica (React Three Fiber): build montada, explodida ou passo a passo.
// Conflito físico vira região vermelha com a medida do excesso; a peça em conflito pulsa.
// Seleção de peça mostra o modelo montado por padrão; controle contextual permite explodir/recolher (0-100%).
import { Edges, Environment, Lightformer, Line, OrbitControls } from "@react-three/drei";
import { Canvas, type ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import { Component, type MutableRefObject, type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import { ACESFilmicToneMapping, Box3, BufferAttribute, BufferGeometry, type Camera, CanvasTexture, CatmullRomCurve3, Color, type Group, type InstancedMesh, type Mesh, MeshLambertMaterial, type MeshStandardMaterial, Object3D, Quaternion, type Scene, SRGBColorSpace, TOUCH, TubeGeometry, Vector3, type WebGLRenderer } from "three";
import type { Cena, Folga } from "@/lib/api";
import { type Cabo, type Caixa, DICAS, DIRECAO, type EstadoPasso, type Regiao, type Regua, type SetaAr, type Vec3, VISTA_DA_FOLGA, type Vista, caminhosDoAr, descricaoCena, descricaoFluxo, envelope, reguaDe, estadoPasso, focoDaPrevia, montarCabos, montarCena, posicaoExplodida, regioesDeConflito, setasDoFluxo } from "@/lib/cena";
import { aplicarEfeito, type Caixa3, entradaNaCaixa, type Face, eixosDaFace, faceMaisProxima, malhaAdesivo } from "@/lib/adesivo";
import { urlSeguraHttps } from "@/lib/gltf";
import { progressoExplosao } from "@/lib/peca";
import Peca3D from "./Peca3D";
import PecaGLTF from "./PecaGLTF";
import TelaGabinete3D from "./TelaGabinete3D";
import ControlesTelaGabinete from "./ControlesTelaGabinete";
import { useTelaGabinete } from "./useTelaGabinete";
import MedidorDesempenho from "./MedidorDesempenho";
import { erro } from "@/lib/telemetria";

const ESCALA = 1 / 100;   // mm -> unidades da cena
const DURACAO_PASSO = 1.2; // s
const ATRASO = 0.09, DUR = 0.6, FADE = 0.2;   // build explodida (s): escalonamento por passo, duração por peça, sumiço dos cabos
const NEGATIVA = "#ff6b5e";                    // reserva do token --negative
const mm = (v: Vec3) => v.map((x) => x * ESCALA) as Vec3;
const rotDe = (c: Caixa) => (c as Caixa & { rot?: Vec3 }).rot;   // Euler XYZ em torno do centro, quando o layout girar a peça
const semRaio = () => null;

/** Toque (dedo) num objeto que só mostra o nome: marca no pointerdown, avisa no clique e não deixa o toque passar adiante.
 *  `ativo` falso (cabo apagado: o raio do three acerta objeto invisível) deixa o toque seguir para o que está atrás. */
function useToque(onToque: () => void, ativo: () => boolean = () => true) {
  const deDedo = useRef(false);
  return {
    onPointerDown: (e: { pointerType: string }) => { deDedo.current = e.pointerType === "touch"; },
    onClick: (e: { stopPropagation: () => void }) => { if (deDedo.current && ativo()) { e.stopPropagation(); onToque(); } },
  };
}

function Peca({ c, posicao, apagada, onHover, onToque }: { c: Caixa; posicao: (t: number) => Vec3 | null; apagada: boolean; onHover: (n: string | null) => void; onToque: () => void }) {
  const toque = useToque(onToque);
  const ref = useRef<Mesh>(null);
  const gab = c.tipo === "gabinete";
  const transparente = gab || apagada;
  const nomeGrupo = c.chave === c.id ? `peca-${c.id}` : `peca-${c.chave}`;
  const dadosGrupo = useMemo(() => ({
    id: c.chave === c.id ? c.id : c.chave,
    componentId: c.id,
    tamMm: c.tam,
    perfil: c.perfil_visual?.chave ?? null,
  }), [c.chave, c.id, c.tam, c.perfil_visual?.chave]);

  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    const pos = posicao(clock.elapsedTime);
    m.visible = pos != null;
    if (pos) m.position.set(pos[0] * ESCALA, pos[1] * ESCALA, pos[2] * ESCALA);
    if (c.conflito) (m.material as MeshStandardMaterial).emissiveIntensity = 0.5 + 0.5 * Math.sin(clock.elapsedTime * 4);
  });
  return (
    <mesh ref={ref} name={nomeGrupo} userData={dadosGrupo} position={mm(c.pos)} rotation={rotDe(c)} {...toque}
      onPointerOver={(e) => { if (!gab && e.pointerType !== "touch") { e.stopPropagation(); onHover(c.nome); } }} onPointerOut={(e) => { if (e.pointerType !== "touch") onHover(null); }}>
      <boxGeometry args={mm(c.tam)} />
      <meshStandardMaterial key={String(transparente)}   // trocar `transparent` exige material novo
        color={c.conflito ? NEGATIVA : c.cor} emissive={c.conflito ? "#ff2a1a" : "#000000"}
        transparent={transparente} opacity={gab ? 0.1 : apagada ? 0.15 : 1} depthWrite={!transparente} metalness={0.2} roughness={0.6}
      />
      {gab && <Edges color="#8f98a0" />}
    </mesh>
  );
}

/** Cabo (ou mangueira) como tubo sobre os pontos da rota, com um plugue em cada ponta; some e volta com um fade curto. */
function Cabo3D({ c, cor, visivel, reduzido, onHover, onToque }: { c: Cabo; cor: string | null; visivel: (t: number) => boolean; reduzido: boolean; onHover: (n: string | null) => void; onToque: () => void }) {
  const geo = useMemo(() => {
    // a curva quase não arredonda, para os trechos ficarem retos
    const curva = new CatmullRomCurve3(c.pontos.map((p) => new Vector3(...mm(p))), false, "catmullrom", 0.08);
    return new TubeGeometry(curva, c.pontos.length * 24, c.raio * ESCALA, 8);
  }, [c]);
  const mat = useMemo(() => new MeshLambertMaterial({ color: c.tipo === "mangueira" ? "#141a22" : cor ?? (c.raio > 2 ? "#5d6f86" : "#c8a04c") }), [c, cor]);
  useEffect(() => () => { geo.dispose(); mat.dispose(); }, [geo, mat]);   // o three não libera sozinho o que vai por prop
  const grupo = useRef<Group>(null);
  const toque = useToque(onToque, () => mat.opacity >= 0.5);
  useFrame(({ clock }, dt) => {
    const alvo = visivel(clock.elapsedTime) ? 1 : 0;
    let op = reduzido ? alvo : mat.opacity + (alvo - mat.opacity) * (1 - Math.exp((-dt * 3) / FADE));
    if (Math.abs(alvo - op) < 0.01) op = alvo;
    if (mat.transparent !== op < 1) { mat.transparent = op < 1; mat.needsUpdate = true; }
    mat.opacity = op;
    if (grupo.current) grupo.current.visible = op > 0;
  });
  return (
    <group ref={grupo} {...toque} onPointerOver={(e) => { if (mat.opacity < 0.5 || e.pointerType === "touch") return; e.stopPropagation(); onHover(c.nome); }}
      onPointerOut={(e) => { if (e.pointerType !== "touch") onHover(null); }}>
      <mesh geometry={geo} material={mat} />
      {c.plugues?.map((p, i) => <mesh key={i} position={mm(p.pos)} material={mat}><boxGeometry args={mm(p.tam)} /></mesh>)}
    </group>
  );
}

const medida = (r?: Regiao) => r?.excessoMm != null ? `passa ${Math.round(r.excessoMm).toLocaleString("pt-BR")} mm` : null;

/** Região do conflito: caixa translúcida com contorno, desenhada por cima de tudo; a etiqueta da medida (HTML, fora do canvas) segue o topo dela. */
function Regiao3D({ r, cor, etiqueta }: { r: Regiao; cor: string; etiqueta: () => HTMLElement | null }) {
  const tam = r.tam.map((v) => Math.max(v, 2)) as Vec3;   // face fina ainda aparece
  const v = useMemo(() => new Vector3(), []);
  useFrame(({ camera, size }) => {
    const el = etiqueta();
    if (!el) return;
    v.set(r.centro[0], r.centro[1] + tam[1] / 2, r.centro[2]).multiplyScalar(ESCALA).project(camera);
    el.style.visibility = v.z < 1 ? "visible" : "hidden";
    el.style.transform = `translate(${((v.x + 1) / 2) * size.width}px, ${((1 - v.y) / 2) * size.height}px) translate(-50%, -130%)`;
  });
  return (
    <mesh position={mm(r.centro)} renderOrder={10} raycast={semRaio}>
      <boxGeometry args={mm(tam)} />
      <meshBasicMaterial color={cor} transparent opacity={0.35} depthTest={false} depthWrite={false} />
      <Edges color={cor} depthTest={false} renderOrder={11} raycast={semRaio} />
    </mesh>
  );
}

const CAM_INICIAL = new Vector3(2.4, 1.8, 7);   // de frente para o vidro lateral
const NOME_VISTA: Record<Vista, string> = { livre: "Livre", frente: "Frente", lateral: "Lateral", topo: "Topo" };
const PROXIMA_VISTA: Record<Vista, Vista> = { livre: "frente", frente: "lateral", lateral: "topo", topo: "livre" };
/** Adesivo colado no gabinete: segue as faces da caixa e dobra nas arestas (lib/adesivo). `rel`: ponto clicado em
 *  frações da meia caixa (-1 a 1), para caber em outro gabinete se ele for trocado; `dx`/`dy`: deslocamento em frações
 *  da meia face, a partir dele. */
interface Adesivo { id: number; url: string; aspecto: number; face: Face; rel: Vec3; tamanho: number; rotacao: number; dx: number; dy: number; efeito: Efeito }
/** Efeitos da textura do adesivo: cor direto nos pixels (lib/adesivo: aplicarEfeito); desfoque reduzindo e ampliando a imagem. */
const EFEITOS = {
  nenhum: "Nenhum", pb: "Preto e branco", sepia: "Sépia", inverter: "Inverter", vibrante: "Vibrante", desbotado: "Desbotado", desfoque: "Desfoque",
} as const;
type Efeito = keyof typeof EFEITOS;
const LADO_MAX = 1024;   // px: imagem maior é reduzida antes de virar textura
const TAMANHO_ADESIVO = { min: 20, max: 300, padrao: 80 };   // mm (altura da imagem)
/** Centro do adesivo na caixa (mm, espaço local): o ponto relativo mais o deslocamento X/Y ao longo da face. */
function centroDe(a: Adesivo, caixa: Caixa3): Vec3 {
  const { direita: [ea, sa], cima: [eb, sb] } = eixosDaFace(a.face);
  const centro = a.rel.map((v, e) => v * (caixa.max[e] - caixa.min[e]) / 2) as Vec3;
  centro[ea] += sa * a.dx * (caixa.max[ea] - caixa.min[ea]) / 2;
  centro[eb] += sb * a.dy * (caixa.max[eb] - caixa.min[eb]) / 2;
  return centro;
}

/** `ordem`: posição na pilha; o mais novo fica por cima de todos (desenha depois e descola um pouco mais da face). */
function Adesivo3D({ a, caixa, ordem, opacidade = 1 }: { a: Adesivo; caixa: Caixa3; ordem: number; opacidade?: number }) {
  // a textura nasce depois da imagem, já no tamanho final: o three reserva o espaço no primeiro envio e não realoca
  // (criada antes, num canvas 300x150, a imagem ficava num canto ou, se maior, nem aparecia)
  const [tex, setTex] = useState<CanvasTexture | null>(null);
  useEffect(() => {
    let vivo = true, t: CanvasTexture | null = null;
    const img = new Image();
    img.onload = () => {
      if (!vivo) return;
      const cv = document.createElement("canvas");
      const k = Math.min(1, LADO_MAX / Math.max(img.naturalWidth, img.naturalHeight));
      cv.width = Math.max(1, Math.round(img.naturalWidth * k)); cv.height = Math.max(1, Math.round(img.naturalHeight * k));
      const x = cv.getContext("2d")!;
      if (a.efeito === "desfoque") {   // reduz a 1/12 e amplia com suavização: borra igual em qualquer navegador
        const p = document.createElement("canvas");
        p.width = Math.max(1, Math.round(cv.width / 12)); p.height = Math.max(1, Math.round(cv.height / 12));
        p.getContext("2d")!.drawImage(img, 0, 0, p.width, p.height);
        x.imageSmoothingQuality = "high";
        x.drawImage(p, 0, 0, cv.width, cv.height);
      } else {
        x.drawImage(img, 0, 0, cv.width, cv.height);
        const d = x.getImageData(0, 0, cv.width, cv.height);
        aplicarEfeito(d.data, a.efeito);
        x.putImageData(d, 0, 0);
      }
      t = new CanvasTexture(cv);
      t.colorSpace = SRGBColorSpace;
      setTex(t);
    };
    img.src = a.url;
    return () => { vivo = false; t?.dispose(); };
  }, [a.url, a.efeito]);
  const geo = useMemo(() => {
    const centro = centroDe(a, caixa);
    const m = malhaAdesivo(caixa, a.face, centro, a.tamanho * a.aspecto, a.tamanho, a.rotacao, 32, 0.4 + ordem * 0.02);   // mm: vive dentro do grupo do gabinete
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(m.pos, 3));
    g.setAttribute("uv", new BufferAttribute(m.uv, 2));
    g.setIndex(m.indices);
    return g;
  }, [a, caixa, ordem]);
  useEffect(() => () => geo.dispose(), [geo]);
  if (!tex) return null;
  return (
    <mesh geometry={geo} raycast={semRaio} renderOrder={2 + ordem}>
      <meshBasicMaterial map={tex} transparent opacity={opacidade} depthWrite={false} polygonOffset polygonOffsetFactor={-4} toneMapped={false} />
    </mesh>
  );
}

/** Modos de luz da cena: céu/chão do hemisfério, luz principal e contraluz. "Natural" é a luz de antes. */
const LUZES = [
  { nome: "Natural", fundo: "#22344a", ceu: "#dbe8ff", chao: "#2a2f3a", hemi: 0.8, sol: "#ffffff", forca: 1.1, contra: 0.45 },
  { nome: "Estúdio", fundo: "#33465e", ceu: "#ffffff", chao: "#4a4f5a", hemi: 1.3, sol: "#ffffff", forca: 1.6, contra: 0.8 },
  { nome: "Quente", fundo: "#2e261f", ceu: "#ffd9a8", chao: "#3a2a20", hemi: 0.7, sol: "#ffb36b", forca: 1.2, contra: 0.3 },
  { nome: "Escura", fundo: "#121a24", ceu: "#8fa3c7", chao: "#101318", hemi: 0.3, sol: "#c7d6ff", forca: 0.45, contra: 0.15 },
  { nome: "Sem luz", fundo: "#06080b", ceu: "#5a6a8a", chao: "#05070a", hemi: 0.08, sol: "#ffffff", forca: 0, contra: 0.05 },
] as const;

/** Cores dos cabos (a mangueira do water cooler não muda); começa no preto; `null` = cores originais de cada cabo. */
const CORES_CABO: { nome: string; cor: string | null }[] = [
  { nome: "Preto", cor: "#16181c" }, { nome: "Original", cor: null }, { nome: "Branco", cor: "#e6e9ee" }, { nome: "Vermelho", cor: "#d0413a" }, { nome: "Azul", cor: "#3d8fd6" }, { nome: "Roxo", cor: "#9a5ad0" },
];
const ROTULO: Partial<Record<Caixa["tipo"], string>> = { gpu: "GPU", placa_mae: "placa-mãe", memoria: "memória", cpu: "CPU", cooler: "cooler", armazenamento: "armazenamento", fonte: "fonte", gabinete: "gabinete" };
const distanciaDe = (maior: number) => maior * ESCALA * 1.5 + 2.2;
const DE_FORA = 4.5;   // distância mínima ao focar algo dentro do gabinete: a câmera fica do lado de fora do vidro

const COR_AR = { entrada: "#4aa3ff", saida: "#ff9a3c" };
const CIMA = new Vector3(0, 1, 0);

/** Seta de uma ventoinha (haste e ponta), por cima de tudo e sem interceptar clique ou toque. */
function SetaVentoinha({ s }: { s: SetaAr }) {
  const d = new Vector3(...s.dir).normalize();
  const giro = new Quaternion().setFromUnitVectors(CIMA, d);
  const centro = new Vector3(...mm(s.pos)).addScaledVector(d, 0.3);
  return (
    <group position={centro} quaternion={giro} renderOrder={12}>
      <mesh raycast={semRaio} renderOrder={12}><cylinderGeometry args={[0.03, 0.03, 0.4, 8]} /><meshBasicMaterial color={COR_AR[s.sentido]} depthTest={false} transparent opacity={0.9} /></mesh>
      <mesh raycast={semRaio} renderOrder={12} position={[0, 0.27, 0]}><coneGeometry args={[0.1, 0.18, 12]} /><meshBasicMaterial color={COR_AR[s.sentido]} depthTest={false} transparent opacity={0.9} /></mesh>
    </group>
  );
}

/** Partículas do ar andando pelos caminhos (frio na entrada, quente na saída); paradas com movimento reduzido. */
function Particulas({ caminhos, n, parado }: { caminhos: Vec3[][]; n: number; parado: boolean }) {
  const curvas = useMemo(() => caminhos.map((c) => new CatmullRomCurve3(c.map((p) => new Vector3(...mm(p))), false, "catmullrom", 0.3)), [caminhos]);
  const ref = useRef<InstancedMesh>(null);
  const tmp = useMemo(() => new Object3D(), []), cor = useMemo(() => new Color(), []);
  const [frio, quente] = useMemo(() => [new Color(COR_AR.entrada), new Color(COR_AR.saida)], []);
  const posicionar = (agora: number) => {
    const m = ref.current;
    if (!m || !curvas.length) return;
    for (let i = 0; i < n; i++) {
      const k = (i / n + agora * 0.12) % 1;
      tmp.position.copy(curvas[i % curvas.length].getPointAt(k));
      tmp.updateMatrix();
      m.setMatrixAt(i, tmp.matrix);
      m.setColorAt(i, cor.copy(frio).lerp(quente, k));
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  };
  useEffect(() => { posicionar(0); }, [curvas, n]);
  useFrame(({ clock }) => { if (!parado) posicionar(clock.elapsedTime); });
  if (!n || !curvas.length) return null;
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, n]} raycast={semRaio} renderOrder={11}>
      <sphereGeometry args={[0.035, 8, 6]} />
      <meshBasicMaterial depthTest={false} transparent opacity={0.85} />
    </instancedMesh>
  );
}

const TOQUES = { ONE: undefined, TWO: TOUCH.DOLLY_ROTATE };

/** O OrbitControls grava `touch-action: none` no elemento em que escuta (o contêiner de eventos do R3F) ao conectar:
 *  1 dedo precisa rolar a página; 2 dedos são da cena. */
function RolaComUmDedo() {
  const controls = useThree((s) => s.controls);
  const alvo = useThree((s) => s.events.connected) as HTMLElement | undefined;
  const tela = useThree((s) => s.gl.domElement);
  useEffect(() => { for (const el of [alvo, tela]) if (el) el.style.touchAction = "pan-y"; }, [controls, alvo, tela]);
  return null;
}

/** Contrato somente-leitura para inspeção dimensional das peças em mundo (mm) via window.__MC3D_INSPECT__(). */
function InspetorCena({ esc }: { esc: number }) {
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const win = window as unknown as { __MC3D_INSPECT__?: () => unknown };
    win.__MC3D_INSPECT__ = () => {
      scene.updateMatrixWorld(true);
      const resultado: { id: string; name: string; perfil: string | null; tamMm: Vec3; sizeMm: Vec3 }[] = [];
      const caixa = new Box3();
      const v = new Vector3();
      const tamanho = new Vector3();

      scene.traverse((obj) => {
        if (!obj.name.startsWith("peca-") || !obj.userData?.tamMm) return;
        caixa.makeEmpty();
        obj.traverse((filho) => {
          const m = filho as Mesh & { isLine?: boolean; isLine2?: boolean; isLineSegments?: boolean; isLineSegments2?: boolean; isInstancedMesh?: boolean };
          if (!m.isMesh || m.isLine || m.isLine2 || m.isLineSegments || m.isLineSegments2 || m.isInstancedMesh) return;
          const pos = m.geometry?.attributes?.position;
          if (!pos || pos.count === 0) return;
          for (let i = 0; i < pos.count; i++) {
            v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
            caixa.expandByPoint(v);
          }
        });
        if (caixa.isEmpty()) return;
        caixa.getSize(tamanho);
        resultado.push({
          id: String(obj.userData.id ?? obj.name.slice(5)),
          name: obj.name,
          perfil: (obj.userData.perfil as string | null | undefined) ?? null,
          tamMm: obj.userData.tamMm as Vec3,
          sizeMm: [tamanho.x / esc, tamanho.y / esc, tamanho.z / esc],
        });
      });
      return resultado;
    };
    return () => {
      delete win.__MC3D_INSPECT__;
    };
  }, [scene, esc]);
  return null;
}

function Foco({ alvo, distancia, vez = 0, direcao }: { alvo: Vec3; distancia: number; vez?: number | string; direcao?: Vec3 }) {
  const controls = useThree((s) => s.controls) as unknown as { target: Vector3; update: () => void; addEventListener: (e: string, f: () => void) => void; removeEventListener: (e: string, f: () => void) => void } | null;
  const tela = useThree((s) => s.gl.domElement);
  const desde = useRef<{ chave: string; t: number; fim: boolean }>({ chave: "", t: 0, fim: false });
  const chave = `${alvo.join()}|${distancia}|${vez}|${direcao?.join() ?? ""}`;
  const dir = useMemo(() => new Vector3(), []);
  useEffect(() => {
    if (!controls) return;
    const parar = () => { desde.current.fim = true; };
    controls.addEventListener("start", parar);
    return () => controls.removeEventListener("start", parar);
  }, [controls]);
  useFrame(({ camera, clock }, dt) => {
    if (!controls) return;
    const pos = camera.position.toArray().map((v) => v.toFixed(2)).join();   // onde a câmera está (teste de navegador)
    if (tela.dataset.camera !== pos) tela.dataset.camera = pos;
    tela.dataset.quadro = String((Number(tela.dataset.quadro) || 0) + 1);   // quadros desenhados: o teste espera quadros, não tempo
    const alvoAgora = controls.target.toArray().map((v) => v.toFixed(2)).join();   // onde a câmera olha (teste de navegador)
    if (tela.dataset.alvo !== alvoAgora) tela.dataset.alvo = alvoAgora;
    if (desde.current.chave !== chave) desde.current = { chave, t: clock.elapsedTime, fim: false };
    if (desde.current.fim) return;
    const acabou = clock.elapsedTime - desde.current.t > 1.0;
    const k = acabou ? 1 : 1 - Math.exp(-dt * 5);   // no fim encaixa exato (a vista Livre volta à posição inicial)
    controls.target.lerp(new Vector3(...alvo), k);
    if (direcao) dir.set(...direcao).normalize().multiplyScalar(distancia);
    else dir.copy(camera.position).sub(controls.target).normalize().multiplyScalar(distancia);
    camera.position.lerp(dir.add(controls.target), k);
    const c = controls as unknown as { enableDamping?: boolean; update: () => void };
    if (acabou && c.enableDamping) {
      c.enableDamping = false;
      c.update();
      c.enableDamping = true;
    } else {
      c.update();
    }
    if (acabou) desde.current.fim = true;
  });
  return null;
}

const COR_REGUA = { peca: "#dfe8ef", sobra: "#a4d007", justa: "#e8b84a", passa: "#ff6b5e" };   // --text, --positive, --warning, --negative
const TRACO = 8;   // mm das marcas nas pontas

/** Régua de folga: o trecho da peça, o que sobra (ou passa) até o limite, marcas nas pontas e rótulos em mm. */
function Regua3D({ r, estado, etiquetas }: { r: Regua; estado: Folga["estado"]; etiquetas: MutableRefObject<Record<string, HTMLElement | null>> }) {
  const ponto = (mmAoLongo: number, desvio = 0): Vec3 => {
    const p: Vec3 = [...r.inicio];
    p[r.eixo] += r.sentido * mmAoLongo;
    p[1] += desvio;
    return mm(p);
  };
  const ate = Math.min(r.peca_mm, r.limite_mm);
  const resto = estado === "cabe" ? COR_REGUA.sobra : estado === "nao_cabe" ? COR_REGUA.passa : COR_REGUA.justa;
  const marcas = [0, r.peca_mm, r.limite_mm].map((d) => [ponto(d, -TRACO), ponto(d, TRACO)] as [Vec3, Vec3]);
  // rótulos em alturas diferentes: com sobra pequena os três caem quase no mesmo ponto
  const rotulos: [string, number, string][] = [["peca", r.peca_mm / 2, "-130%"], ["resto", (r.peca_mm + r.limite_mm) / 2, "40%"], ["limite", r.limite_mm, "-260%"]];
  const v = useMemo(() => new Vector3(), []);
  useFrame(({ camera, size }) => {
    for (const [k, d, dy] of rotulos) {
      const el = etiquetas.current[k];
      if (!el) continue;
      v.set(...ponto(d)).project(camera);
      el.style.visibility = v.z < 1 ? "visible" : "hidden";
      el.style.transform = `translate(${((v.x + 1) / 2) * size.width}px, ${((1 - v.y) / 2) * size.height}px) translate(-50%, ${dy})`;
    }
  });
  return (
    <group renderOrder={12}>
      <Line points={[ponto(0), ponto(ate)]} color={COR_REGUA.peca} lineWidth={3} depthTest={false} />
      <Line points={[ponto(ate), ponto(Math.max(r.peca_mm, r.limite_mm))]} color={resto} lineWidth={3} depthTest={false} />
      {marcas.map((m, i) => <Line key={i} points={m} color={i === 1 ? COR_REGUA.peca : resto} lineWidth={2} depthTest={false} />)}
    </group>
  );
}

/** De onde vêm os dados da peça aberta: campos com ficha do fabricante (link), itens estimados e atribuição de modelo GLTF. */
function DadosPeca({ c }: { c: Caixa }) {
  const porUrl = new Map<string, string[]>();
  for (const [campo, url] of Object.entries(c.origem)) porUrl.set(url, [...(porUrl.get(url) ?? []), campo.replaceAll("_", " ")]);
  const sitio = (u: string) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.host : null; } catch { return null; } };
  const est = c.modelo?.estimados ?? [];
  const gltf = c.perfil_visual?.modelo;
  const hostGltf = urlSeguraHttps(gltf?.fonte_url);
  return (
    <p className="dados-peca" data-testid="dados-peca">
      <strong>Dados desta peça.</strong>{" "}
      {[...porUrl].map(([url, campos]) => (
        <span key={url}>{campos.join(", ")}: {sitio(url) ? <a href={url} target="_blank" rel="noreferrer">ficha do fabricante ({sitio(url)})</a> : "ficha do catálogo"}. </span>
      ))}
      {porUrl.size ? "Demais medidas: ficha do catálogo. " : "Medidas: ficha do catálogo. "}
      {est.length ? `Estimado: ${est.join(", ")}.` : "Nada estimado."}
      {gltf && (
        <>
          {" "}Modelo 3D: licença {gltf.licenca}, autor {gltf.autor}
          {hostGltf && (
            <> (<a href={gltf.fonte_url} target="_blank" rel="noreferrer">fonte {hostGltf}</a>)</>
          )}.
        </>
      )}
    </p>
  );
}

/** Sem WebGL (aceleração desligada, GPU bloqueada), o R3F lança ao criar o contexto: mostra um aviso em vez de derrubar a página. */
/** Testa o WebGL antes de montar o Canvas: sem contexto, o three registra console.error (e o overlay do Next o mostra como erro). */
const temWebGL = () => { try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; } };

class SemWebGL extends Component<{ children: ReactNode }, { falhou: boolean }> {
  state = { falhou: typeof document !== "undefined" && !temWebGL() };
  static getDerivedStateFromError() { return { falhou: true }; }
  componentDidCatch(e: unknown) { erro(e, { area: "cena_3d" }); }
  render() {
    return this.state.falhou
      ? <p className="vazio-bloco" role="alert" data-testid="sem-webgl">Não foi possível iniciar o 3D neste navegador (WebGL indisponível). Ative a aceleração de hardware, ou use a lista de peças e a descrição da montagem.</p>
      : this.props.children;
  }
}

interface Props {
  cena: Cena;
  buildId?: string;
  /** `chave` da peça aberta. Com a prop, a página controla (painel e cena abrem a mesma peça); sem ela, estado local. */
  aberta?: string | null;
  onAberta?: (chave: string | null) => void;
  /** id (componente) da peça acesa pelo hover do painel; `onDestaque` avisa o hover na cena. */
  destaque?: string | null;
  onDestaque?: (componenteId: string | null) => void;
  /** Troca ainda não aplicada: a cena recebida já é a da prévia; `para` é a candidata. */
  previa?: { para: string } | null;
  /** Esc é do painel (prévia aberta ou carregando): a cena não fecha a peça aberta por baixo. */
  escNoPainel?: boolean;
  /** Folga com régua ativa (escolhida no painel): leva a câmera à vista dela e desenha a régua. */
  folga?: Folga | null;
  /** Fluxo de ar ligado (setas e partículas). Com a prop, a página controla (o painel também liga); sem ela, estado local. */
  fluxoLigado?: boolean;
  onFluxo?: (ligado: boolean) => void;
  /** Por cima da cena (a página põe o botão e a janela flutuante do painel). */
  sobre?: ReactNode;
  /** Começou a colar um adesivo: a página recolhe a janela da direita, onde fica o painel de ajuste. */
  onAdesivo?: () => void;
}

/** Sem placa de vídeo, cada quadro trava a página por centenas de ms: desenha sob demanda e deixa a página
 *  livre entre um quadro e outro pelo mesmo tempo que o quadro levou. As animações seguem o relógio, só com menos quadros. */
function RitmoSoftware() {
  const invalidate = useThree((s) => s.invalidate);
  const gl = useThree((s) => s.gl);
  const inicio = useRef(0);
  useFrame(() => { inicio.current = performance.now(); });
  useEffect(() => {
    let vivo = true, espera: ReturnType<typeof setTimeout> | undefined, quadro = 0;
    const pixel = new Uint8Array(4);
    const proximo = () => {
      if (!vivo) return;
      const pedido = performance.now();
      invalidate();
      quadro = requestAnimationFrame(() => requestAnimationFrame(() => {
        if (!vivo) return;
        // lê 1 pixel: só volta quando a GPU (em software) terminou o quadro, então a pausa seguinte é livre de fato
        const ctx = gl.getContext();
        ctx.readPixels(0, 0, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, pixel);
        const levou = inicio.current >= pedido ? performance.now() - inicio.current : 100;   // quadro pulado: não usa horário antigo
        espera = setTimeout(proximo, Math.min(4000, Math.max(100, levou)));
      }));
    };
    proximo();
    return () => { vivo = false; cancelAnimationFrame(quadro); clearTimeout(espera); };
  }, [invalidate, gl]);
  return null;
}

const SOFTWARE_RE = /swiftshader|llvmpipe|lavapipe|softpipe|software/i;
function rendererEmSoftware(ctx: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  const info = ctx.getExtension("WEBGL_debug_renderer_info");
  return SOFTWARE_RE.test(String(ctx.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : ctx.RENDERER)));
}

export default function Cena3D({ cena, buildId, aberta: abertaProp, onAberta, destaque = null, onDestaque, previa = null, escNoPainel = false, folga = null, fluxoLigado: fluxoProp, onFluxo, sobre, onAdesivo }: Props) {
  const tela = useTelaGabinete(buildId);
  const [fluxoLocal, setFluxoLocal] = useState(false);
  const fluxoOn = fluxoProp !== undefined ? fluxoProp : fluxoLocal;
  const setFluxo = (v: boolean) => { if (fluxoProp === undefined) setFluxoLocal(v); onFluxo?.(v); };
  const caixas = useMemo(() => montarCena(cena), [cena]);
  const cabos = useMemo(() => montarCabos(caixas), [caixas]);
  const regioes = useMemo(() => regioesDeConflito(caixas, cena.conflitos, cena.folgas), [caixas, cena]);
  const idDescricao = useId();
  const [tutorial, setTutorial] = useState(false);
  const [semClique, setSemClique] = useState(false);   // cursor: clicar na cena não abre peça (girar e zoom seguem)
  const [corCabo, setCorCabo] = useState(0);
  const [luz, setLuz] = useState(0);
  // adesivos: escolher imagem -> clicar no gabinete -> ajustar tamanho e rotação -> confirmar (quantos quiser; valem nesta visita)
  const [adesivos, setAdesivos] = useState<Adesivo[]>([]);
  const [imagem, setImagem] = useState<{ url: string; aspecto: number } | null>(null);   // escolhida, esperando o clique no gabinete
  const [rascunho, setRascunho] = useState<Adesivo | null>(null);                         // colocado, ainda ajustando
  const arquivo = useRef<HTMLInputElement>(null);
  const colocando = imagem != null;
  const escolherImagem = (f: File | undefined) => {
    if (!f || !f.type.startsWith("image/")) return;
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => { setImagem({ url, aspecto: img.naturalWidth / img.naturalHeight || 1 }); setRascunho(null); setAberta(null); onAdesivo?.(); };
    img.src = url;
  };
  const [arrasto, setArrasto] = useState({ x: 0, y: 0 });   // deslocamento do painel de ajuste, arrastado pela barra
  const pegou = useRef<{ x: number; y: number } | null>(null);
  const [fantasma, setFantasma] = useState<Adesivo | null>(null);
  const [multiplo, setMultiplo] = useState(false);
  const proximoId = useRef(0);   // prévia a 50% seguindo o ponteiro (só desenho, sem raio)
  /** Adesivo no ponto do gabinete sob o ponteiro: face externa mais perto, com o tamanho e a rotação em uso. */
  const adesivoEm = (e: ThreeEvent<MouseEvent | PointerEvent>, base: Adesivo | null): Adesivo | null => {
    if (!imagem || !caixaGab) return null;
    // espaço local do gabinete (mm), onde ele estiver; vale onde o raio entra na caixa (o que se vê sob o cursor)
    const g = e.eventObject, o = g.worldToLocal(e.ray.origin.clone()), d = g.worldToLocal(e.ray.origin.clone().add(e.ray.direction)).sub(o);
    const entrada = entradaNaCaixa(caixaGab, o.toArray() as Vec3, d.toArray() as Vec3);
    const p = entrada?.ponto ?? (g.worldToLocal(e.point.clone()).toArray() as Vec3);
    const face = entrada?.face ?? faceMaisProxima(caixaGab, p);
    if (!entrada) p[face.eixo] = face.sinal > 0 ? caixaGab.max[face.eixo] : caixaGab.min[face.eixo];
    const rel = p.map((v, i) => v / caixaGab.max[i]) as Vec3;   // caixa centrada: max é a meia medida
    return { id: ++proximoId.current, url: imagem.url, aspecto: imagem.aspecto, face, rel,
      tamanho: base?.tamanho ?? TAMANHO_ADESIVO.padrao, rotacao: base?.rotacao ?? 0, dx: 0, dy: 0, efeito: base?.efeito ?? "nenhum" };
  };
  const colar = (e: ThreeEvent<MouseEvent>) => {
    if (!imagem) return;
    e.stopPropagation();
    // múltiplo: cada clique cola uma cópia já confirmada (mesmo tamanho, rotação e efeito); o rascunho segue de molde
    if (multiplo && rascunho) { const novo = adesivoEm(e, rascunho); if (novo) setAdesivos((xs) => [...xs, novo]); return; }
    setRascunho((r) => adesivoEm(e, r));
    setFantasma(null);
  };
  const mover = (e: ThreeEvent<PointerEvent> | null) => setFantasma(e ? adesivoEm(e, rascunho) : null);
  const fecharAdesivo = () => { setImagem(null); setRascunho(null); setFantasma(null); setMultiplo(false); };
  const confirmarAdesivo = () => { if (rascunho) setAdesivos((xs) => [...xs, rascunho]); fecharAdesivo(); };
  const r3f = useRef<{ gl: WebGLRenderer; scene: Scene; camera: Camera } | null>(null);
  const exportarPng = () => {
    const r = r3f.current;
    if (!r) return;
    r.gl.render(r.scene, r.camera);   // o buffer só vale logo depois de desenhar (sem preserveDrawingBuffer)
    const a = document.createElement("a");
    a.href = r.gl.domElement.toDataURL("image/png");
    a.download = "montagem-3d.png";
    a.click();
  };
  const [passo, setPasso] = useState(0);
  const [passoVez, setPassoVez] = useState(0);
  const [explodida, setExplodida] = useState(false);
  const [abertaLocal, setAbertaLocal] = useState<string | null>(null);   // `chave` da peça aberta, sem controle de fora
  const aberta = abertaProp !== undefined ? abertaProp : abertaLocal;
  const setAberta = (chave: string | null) => { if (abertaProp === undefined) setAbertaLocal(chave); onAberta?.(chave); };
  const [nivelExplosao, setNivelExplosao] = useState(0);   // 0..100: explosão da peça selecionada (montada = 0 por padrão)
  useEffect(() => { setNivelExplosao(0); }, [aberta]);
  const [ledLigado, setLedLigado] = useState(true);
  const [legendaAberta, setLegendaAberta] = useState(false);
  const [contextoPerdido, setContextoPerdido] = useState(false);
  // WebGL em software (sem placa de vídeo: SwiftShader, llvmpipe): sem sombras e em 1x, senão a cena cai para ~3 quadros/s
  const [renderLeve, setRenderLeve] = useState(false);
  const [canvasEl, setCanvasEl] = useState<HTMLCanvasElement | null>(null);
  const ponteiroInicio = useRef<{ x: number; y: number } | null>(null);
  const arrastouCanvas = useRef(false);
  useEffect(() => {
    if (!canvasEl) return;
    const aoPerder = (e: Event) => { e.preventDefault(); setContextoPerdido(true); };
    const aoRestaurar = () => { setContextoPerdido(false); };
    canvasEl.addEventListener("webglcontextlost", aoPerder);
    canvasEl.addEventListener("webglcontextrestored", aoRestaurar);
    return () => {
      canvasEl.removeEventListener("webglcontextlost", aoPerder);
      canvasEl.removeEventListener("webglcontextrestored", aoRestaurar);
    };
  }, [canvasEl]);

  const [focado, setFocado] = useState<{ id: string; vez: number } | null>(null);   // conflito para onde a câmera foi
  const [hover, setHover] = useState<string | null>(null);
  // Toque (dedo): o primeiro toque numa peça mostra o nome e acende; o segundo na mesma peça abre
  const [toque, setToque] = useState<{ chave: string; nome: string; peca: string | null } | null>(null);
  // Vista pronta: `pedido` anima a câmera uma vez (vez); arrastar com o mouse volta a "livre" sem animar
  const [vista, setVista] = useState<Vista>("livre");
  const [pedido, setPedido] = useState<{ vista: Vista; vez: number } | null>(null);
  // a vista escolhida vence o foco de um conflito clicado antes (senão o botão marcaria e a câmera não andaria)
  const pedirVista = (v: Vista) => { setVista(v); setFocado(null); setPedido((p) => ({ vista: v, vez: (p?.vez ?? 0) + 1 })); };
  const antesDaRegua = useRef<Vista | null>(null);
  const etiquetasRegua = useRef<Record<string, HTMLElement | null>>({});
  useEffect(() => {   // régua ligada: vai para a vista da medida; desligada: volta à vista de antes
    if (folga) {
      if (antesDaRegua.current === null) antesDaRegua.current = vista;
      pedirVista(VISTA_DA_FOLGA[folga.id]);
    } else if (antesDaRegua.current !== null) {
      pedirVista(antesDaRegua.current);
      antesDaRegua.current = null;
    }
  }, [folga?.id]);
  const descricao = useMemo(() => {
    const nome = (id: string) => cena.pecas.find((p) => p.id === id)?.nome ?? id;
    const daRegua = folga ? ` Régua: ${nome(folga.peca)} ${folga.tamanho_mm} mm, limite ${folga.limite_mm} mm, ${folga.sobra_mm < 0 ? `passa ${-folga.sobra_mm}` : `sobram ${folga.sobra_mm}`} mm.` : "";
    const doFluxo = fluxoOn && cena.fluxo ? ` ${descricaoFluxo(cena.fluxo)}` : "";
    return (previa ? "Prévia, não aplicada. " : "") + (vista !== "livre" ? `Vista ${NOME_VISTA[vista].toLowerCase()}. ` : "") + descricaoCena(cena, caixas, regioes) + daRegua + doFluxo;
  }, [cena, caixas, regioes, previa, vista, folga, fluxoOn]);
  const reduzido = useMemo(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches, []);
  const deToque = useMemo(() => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches, []);
  const ultimoDedo = useRef(false);   // o último toque no canvas foi de dedo (o clique no vazio não traz o tipo em todo navegador)
  const limparToque = () => { if (toque?.peca) onDestaque?.(null); setToque(null); };
  /** Toque numa peça: com ela aberta, só o nome da subpeça; segundo toque na mesma abre (fora do passo a passo). */
  const tocar = (c: Caixa) => (nome: string) => {
    if (aberta === c.chave) { setToque({ chave: c.chave, nome, peca: null }); return; }
    if (toque?.chave === c.chave && !tutorial && !previa && !semClique && !colocando) { limparToque(); setAberta(c.chave); return; }   // na prévia, abrir descartaria a prévia
    const peca = c.tipo === "gabinete" ? null : c.id;
    if (peca || toque?.peca) onDestaque?.(peca);
    setToque({ chave: c.chave, nome, peca });
  };
  const tocarNome = (chave: string, nome: string) => () => { if (toque?.peca) onDestaque?.(null); setToque({ chave, nome, peca: null }); };
  const destaqueCor = useMemo(() => (typeof window !== "undefined" && getComputedStyle(document.documentElement).getPropertyValue("--hue").trim()) || "#66c0f4", []);
  /** Hover na cena: etiqueta com o nome e aviso ao painel de qual peça está sob o mouse. */
  const hoverDe = (c: Caixa) => (nome: string | null) => { setHover(nome); onDestaque?.(nome ? c.id : null); };
  const negativa = useMemo(() => (typeof window !== "undefined" && getComputedStyle(document.documentElement).getPropertyValue("--negative").trim()) || NEGATIVA, []);
  const total = cena.passos.length;
  const gab = caixas.find((c) => c.tipo === "gabinete");
  const modeladas = caixas.filter((c) => c.modelo);
  const alvo = modeladas.find((c) => c.chave === aberta);
  const abreGab = alvo?.tipo === "gabinete";   // o gabinete abre no lugar, com tudo dentro à mostra
  // caixa do gabinete no espaço local dele (mm, centrada): os adesivos são filhos do grupo e andam com ele
  const caixaGab = useMemo<Caixa3 | null>(() => gab?.modelo ? { min: gab.modelo.tam.map((v) => -v / 2) as Vec3, max: gab.modelo.tam.map((v) => v / 2) as Vec3 } : null, [gab]);
  const maxPasso = Math.max(0, ...caixas.map((c) => c.passo));

  // Tempo: o estado da cena é função do relógio e do instante da última troca (de passo, ou de montada/explodida).
  const trocaPasso = useRef({ chave: "", t: 0 });
  const trocaExpl = useRef({ ligada: false, t: -1e9 });   // montada "há muito tempo" no primeiro quadro
  const cache = useRef<{ t: number; passo: number; estado: EstadoPasso } | null>(null);
  /** Estado do passo a passo no instante t (uma conta por quadro, repartida entre as peças e os cabos). */
  const estadoEm = (t: number): EstadoPasso => {
    if (trocaPasso.current.chave !== `${tutorial}|${passo}`) trocaPasso.current = { chave: `${tutorial}|${passo}`, t };
    if (cache.current?.t !== t || cache.current.passo !== passo) {
      const progresso = reduzido ? 1 : Math.min(1, (t - trocaPasso.current.t) / DURACAO_PASSO);
      cache.current = { t, passo, estado: estadoPasso(caixas, cabos, passo, progresso) };
    }
    return cache.current.estado;
  };
  /** Tempo desde a última troca montada/explodida. */
  const desdeExpl = (t: number) => {
    if (trocaExpl.current.ligada !== explodida) trocaExpl.current = { ligada: explodida, t };
    return reduzido ? 1e9 : t - trocaExpl.current.t;
  };
  // sai primeiro a última peça montada, depois de os cabos sumirem; na volta, a ordem se desfaz
  const kDe = (c: Caixa, t: number) => progressoExplosao(maxPasso - c.passo, maxPasso, desdeExpl(t) - (explodida ? FADE : 0), explodida, ATRASO, DUR);
  const posicaoDe = (c: Caixa) => (t: number) => tutorial ? estadoEm(t).pecas[c.chave]?.pos ?? null : posicaoExplodida(c, kDe(c, t));
  const caboVisivel = (c: Cabo) => (t: number) => tutorial
    ? estadoEm(t).cabos.includes(c.id)
    : !explodida && desdeExpl(t) > maxPasso * ATRASO + DUR && (!alvo || abreGab);

  // a peça aberta sai pela lateral (+Z) até ficar inteira fora do gabinete, com folga
  const base = (c: Caixa) => (explodida ? posicaoExplodida(c, 1) : c.pos);
  const saidaDe = (c: Caixa) => c.tipo === "gabinete" ? 0 : Math.max(0, (gab ? gab.tam[2] / 2 : 0) + c.tam[2] / 2 - base(c)[2] + 40);

  // Para onde a câmera olha: peça aberta, peça do passo, build explodida, conflito clicado ou a build inteira.
  let foco: Vec3 = [0, 0, 0], distancia = CAM_INICIAL.length(), f: ReturnType<typeof focoDaPrevia> = null;
  let direcao: Vec3 | undefined;
  const doPasso = tutorial ? caixas.filter((c) => c.tipo !== "gabinete" && c.tipo === cena.passos[passo]?.tipo) : [];
  const conflito = cena.conflitos.find((c) => c.id === focado?.id);
  if (alvo) {
    const b = base(alvo);
    foco = mm([b[0], b[1], b[2] + saidaDe(alvo)]);
    distancia = abreGab ? CAM_INICIAL.length() * 1.35 : distanciaDe(Math.max(...alvo.tam));
  } else if (tutorial) {
    foco = [0, 0, 0]; distancia = CAM_INICIAL.length() * 1.15; direcao = DIRECAO.lateral;
  } else if (explodida) {
    const e = envelope(caixas.map((c) => ({ pos: posicaoExplodida(c, 1), tam: c.tam })));
    foco = mm(e.centro); distancia = Math.max(distancia, e.maior * ESCALA * 1.25 + 1.6);
  } else if (previa && (f = focoDaPrevia(caixas, regioes, cena.conflitos, previa.para))) {
    foco = mm(f.centro); distancia = Math.max(DE_FORA, distanciaDe(f.maior));
  } else if (conflito && !tutorial) {
    const r = regioes.find((x) => x.conflitoId === conflito.id);
    const p = caixas.find((c) => c.tipo !== "gabinete" && conflito.itens.includes(c.id)) ?? caixas.find((c) => conflito.itens.includes(c.id));
    if (r) { foco = mm(r.centro); distancia = Math.max(DE_FORA, distanciaDe(Math.max(...r.tam))); }
    else if (p) { foco = mm(p.pos); distancia = Math.max(DE_FORA, distanciaDe(Math.max(...p.tam))); }
  }
  if (!alvo && !doPasso.length && !explodida && !(previa && f) && !(conflito && !tutorial) && pedido) {
    direcao = pedido.vista === "livre" ? CAM_INICIAL.toArray() as Vec3 : DIRECAO[pedido.vista];   // vista pronta: gabinete inteiro
  }

  const aberto = alvo != null;
  const mostraRegioes = !tutorial && !explodida && !aberto;   // as regiões valem para a build montada
  const regua = folga && mostraRegioes && !previa ? reguaDe(folga, caixas) : null;
  const etiquetas = useRef<Record<string, HTMLElement | null>>({});
  useEffect(() => {   // Esc fecha a peça aberta; sem peça aberta, desfaz a build explodida
    // na prévia, Esc é do painel (cancela); com o fluxo ligado, o primeiro Esc só desliga o fluxo
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape" && !previa && !escNoPainel) fluxoOn ? setFluxo(false) : aberto ? setAberta(null) : setExplodida(false); };
    addEventListener("keydown", tecla);
    return () => removeEventListener("keydown", tecla);
  }, [aberto, previa, escNoPainel, fluxoOn]);
  // Ligar o fluxo (pelo botão ou pelo painel) monta a build; depois, abrir peça, explodir, passo a passo ou prévia desligam
  useEffect(() => { if (fluxoOn) { setExplodida(false); setTutorial(false); setAberta(null); } }, [fluxoOn]);
  useEffect(() => { if (fluxoOn && (aberto || explodida || tutorial || previa)) setFluxo(false); }, [aberto, explodida, tutorial, previa]);
  const fluxoVisivel = fluxoOn && !aberto && !explodida && !tutorial && !previa;
  const setas = useMemo(() => (fluxoVisivel ? setasDoFluxo(caixas, cena.fluxo) : []), [fluxoVisivel, caixas, cena.fluxo]);
  const caminhos = useMemo(() => (fluxoVisivel ? caminhosDoAr(caixas, cena.fluxo) : []), [fluxoVisivel, caixas, cena.fluxo]);
  useEffect(() => { limparToque(); }, [cena, tutorial, explodida, passo, aberta]);   // o toque não sobrevive à cena mudar
  useEffect(() => {   // a prévia mostra a build montada: explodida e passo a passo escondem as regiões de conflito
    if (previa) { setExplodida(false); setTutorial(false); }
  }, [previa?.para]);

  if (!caixas.length) return <p className="vazio-bloco">Adicione peças para ver a montagem em 3D.</p>;

  const irAoConflito = (id: string) => { setTutorial(false); setExplodida(false); setAberta(null); setFocado({ id, vez: (focado?.vez ?? 0) + 1 }); };
  return (
    <div>
      <div className="cena" data-testid="cena" data-fluxo={fluxoVisivel ? "on" : "off"} data-ventoinhas={cena.fluxo ? `${cena.fluxo.entrada}:${cena.fluxo.saida}` : ""} style={{ background: LUZES[luz].fundo }} data-aberta={alvo?.chave ?? ""} data-adesivos={adesivos.length} data-destaque={destaque ?? ""} data-previa={previa?.para ?? ""}
        data-vista={vista} data-regua={regua ? folga!.id : ""}>
        <div className="cena-barra" role="toolbar" aria-orientation="vertical" aria-label="Controles da cena">
          <button className="btn icone" data-testid="tutorial" aria-pressed={tutorial} aria-label="Passo a passo" title="Passo a passo"
            onClick={() => { if (!tutorial) setPassoVez((v) => v + 1); setTutorial(!tutorial); setPasso(0); setAberta(null); setExplodida(false); setFocado(null); }}>
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5.5 3.5v11l9-5.5z" fill="currentColor" /></svg>
          </button>
          {!tutorial && (
            <button className="btn icone" data-testid="explodir" aria-pressed={explodida} aria-label="Explodir build" title="Explodir build"
              onClick={() => { setExplodida(!explodida); setAberta(null); setFocado(null); }}>
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="6.5" y="6.5" width="5" height="5" rx="1" /><path d="M2 2l3 3M16 2l-3 3M2 16l3-3M16 16l-3-3M2 2h2.5M2 2v2.5M16 2h-2.5M16 2v2.5M2 16h2.5M2 16v-2.5M16 16h-2.5M16 16v-2.5" /></svg>
            </button>
          )}
          {!tutorial && cena.fluxo && (
            <button className="btn icone" data-testid="fluxo-ar" aria-pressed={fluxoOn} aria-label="Fluxo de ar" title="Fluxo de ar"
              onClick={() => { const v = !fluxoOn; if (v) { setExplodida(false); setAberta(null); } setFluxo(v); }}>
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M2 6h9a2.5 2.5 0 1 0-2.5-2.5M2 10h12a2.5 2.5 0 1 1-2.5 2.5M2 14h5" /></svg>
            </button>
          )}
          {!tutorial && (
            <button className="btn icone" data-testid="vista" data-vista={vista} onClick={() => pedirVista(PROXIMA_VISTA[vista])}
              aria-label={`Vista: ${NOME_VISTA[vista]}. Clique para ${NOME_VISTA[PROXIMA_VISTA[vista]]}`} title={`Próxima vista: ${NOME_VISTA[PROXIMA_VISTA[vista]]}`}>
              <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" aria-hidden>
                <path d="M8 1.5 14 5v6l-6 3.5L2 11V5z" /><path d="M2 5l6 3.5L14 5M8 8.5v6" />
              </svg>
            </button>
          )}
          {tutorial && (
            <>
              <button className="btn icone" data-testid="anterior" aria-label="Passo anterior" title="Passo anterior" onClick={() => setPasso(Math.max(0, passo - 1))} disabled={passo === 0}>
                <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M11 4 6 9l5 5" /></svg>
              </button>
              <button className="btn icone" data-testid="proximo" aria-label="Próximo passo" title="Próximo passo" onClick={() => setPasso(Math.min(total - 1, passo + 1))} disabled={passo >= total - 1}>
                <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M7 4l5 5-5 5" /></svg>
              </button>
            </>
          )}
          <hr className="cena-divisor" />
          <button className="btn icone" data-testid="sem-clique" aria-pressed={semClique} aria-label="Bloquear clique nas peças" title={semClique ? "Clique nas peças bloqueado" : "Bloquear clique nas peças"}
            onClick={() => { setSemClique(!semClique); setAberta(null); }}>
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 2.5l10 6-4.5 1.2L7.5 14z" /></svg>
          </button>
          <button className="btn icone" data-testid="cor-cabos" data-cor={CORES_CABO[corCabo].nome} aria-label={`Cor dos cabos: ${CORES_CABO[corCabo].nome}. Clique para ${CORES_CABO[(corCabo + 1) % CORES_CABO.length].nome}`}
            title={`Cor dos cabos: ${CORES_CABO[corCabo].nome}`} onClick={() => setCorCabo((i) => (i + 1) % CORES_CABO.length)}>
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M2 4h3.5a3 3 0 0 1 3 3v4a3 3 0 0 0 3 3H16" /><circle cx="2.5" cy="4" r="1" fill="currentColor" /><circle cx="15.5" cy="14" r="1" fill="currentColor" /></svg>
          </button>
          <button className="btn icone" data-testid="luz" data-luz={LUZES[luz].nome} aria-label={`Luz: ${LUZES[luz].nome}. Clique para ${LUZES[(luz + 1) % LUZES.length].nome}`}
            title={`Luz: ${LUZES[luz].nome}`} onClick={() => setLuz((i) => (i + 1) % LUZES.length)}>
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M6.5 13h5M7 15.5h4M9 2a4.5 4.5 0 0 0-2.6 8.2c.4.3.6.8.6 1.3V13h4v-1.5c0-.5.2-1 .6-1.3A4.5 4.5 0 0 0 9 2z" /></svg>
          </button>
          <button className="btn icone" data-testid="toggle-led" aria-pressed={ledLigado} aria-label="LED das peças" title={ledLigado ? "Desligar LED" : "Ligar LED"}
            onClick={() => setLedLigado((v) => !v)}>
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="9" cy="9" r="3" /><path d="M9 1.5v2M9 14.5v2M1.5 9h2M14.5 9h2M3.7 3.7l1.4 1.4M12.9 12.9l1.4 1.4M3.7 14.3l1.4-1.4M12.9 5.1l1.4-1.4" /></svg>
          </button>
          <button className="btn icone" data-testid="toggle-legenda" aria-pressed={legendaAberta} aria-label="Legenda" title="Legenda"
            onClick={() => setLegendaAberta((v) => !v)}>
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="2.5" y="3.5" width="3" height="3" rx=".5" /><rect x="2.5" y="11.5" width="3" height="3" rx=".5" /><path d="M8 5h7.5M8 13h7.5" /></svg>
          </button>
          <button className="btn icone" data-testid="adesivo" aria-pressed={colocando} disabled={!caixaGab} aria-label="Colar adesivo no gabinete" title="Colar adesivo no gabinete"
            onClick={() => (colocando ? fecharAdesivo() : arquivo.current?.click())}>
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 4.5A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V10l-5 5H4.5A1.5 1.5 0 0 1 3 13.5z" /><path d="M15 10h-3.5a1.5 1.5 0 0 0-1.5 1.5V15" /></svg>
          </button>
          <input ref={arquivo} type="file" accept="image/*" hidden data-testid="adesivo-arquivo" onChange={(e) => { escolherImagem(e.target.files?.[0]); e.target.value = ""; }} />
          <button className="btn icone" data-testid="exportar-png" aria-label="Exportar imagem PNG" title="Exportar imagem PNG" onClick={exportarPng}>
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="2" y="3" width="14" height="12" rx="1.5" /><circle cx="6.5" cy="7" r="1.3" /><path d="M2.5 13.5l4-4 3 3 2-2 4 3.5" /></svg>
          </button>
        </div>
        {rascunho && (
          <div className="editor-adesivo" role="group" aria-label="Ajustar adesivo" data-testid="editor-adesivo"
            style={{ transform: `translate(${arrasto.x}px, ${arrasto.y}px)` }}>
            <div className="editor-alca" data-testid="adesivo-alca" title="Arraste para mover"
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); pegou.current = { x: e.clientX - arrasto.x, y: e.clientY - arrasto.y }; }}
              onPointerMove={(e) => { if (pegou.current) setArrasto({ x: e.clientX - pegou.current.x, y: e.clientY - pegou.current.y }); }}
              onPointerUp={() => { pegou.current = null; }}>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden><circle cx="5" cy="3" r="1" /><circle cx="9" cy="3" r="1" /><circle cx="5" cy="7" r="1" /><circle cx="9" cy="7" r="1" /><circle cx="5" cy="11" r="1" /><circle cx="9" cy="11" r="1" /></svg>
              Ajustar adesivo
            </div>
            <label>Tamanho<input type="range" min={TAMANHO_ADESIVO.min} max={TAMANHO_ADESIVO.max} value={rascunho.tamanho} data-testid="adesivo-tamanho"
              onChange={(e) => setRascunho((r) => r && { ...r, tamanho: +e.target.value })} /></label>
            <label>Rotação<input type="range" min={-180} max={180} value={rascunho.rotacao} data-testid="adesivo-rotacao"
              onChange={(e) => setRascunho((r) => r && { ...r, rotacao: +e.target.value })} /><span className="num">{rascunho.rotacao}°</span></label>
            <label>X<input type="range" min={-1} max={1} step={0.05} value={rascunho.dx} data-testid="adesivo-x"
              onChange={(e) => setRascunho((r) => r && { ...r, dx: +e.target.value })} /><span className="num">{rascunho.dx.toFixed(2)}</span></label>
            <label>Y<input type="range" min={-1} max={1} step={0.05} value={rascunho.dy} data-testid="adesivo-y"
              onChange={(e) => setRascunho((r) => r && { ...r, dy: +e.target.value })} /><span className="num">{rascunho.dy.toFixed(2)}</span></label>
            <label>Efeito<select value={rascunho.efeito} data-testid="adesivo-efeito" onChange={(e) => setRascunho((r) => r && { ...r, efeito: e.target.value as Efeito })}>
              {(Object.keys(EFEITOS) as Efeito[]).map((k) => <option key={k} value={k}>{EFEITOS[k]}</option>)}
            </select></label>
            <div className="acoes">
              <button className="btn" onClick={fecharAdesivo}>Cancelar</button>
              <button className="btn" data-testid="adesivo-multiplo" aria-pressed={multiplo} title="Cada clique no gabinete cola uma cópia"
                onClick={() => setMultiplo(!multiplo)}>Múltiplo</button>
              <button className="btn primario" data-testid="adesivo-confirmar" onClick={confirmarAdesivo}>Confirmar</button>
            </div>
          </div>
        )}
        <div className="cena-rodape">
          {cena.conflitos.length > 0 && <span className="pill neg">{cena.conflitos.length} {cena.conflitos.length === 1 ? "conflito" : "conflitos"} em vermelho</span>}
          {deToque && <p className="dica-toque" data-testid="dica-toque">Dois dedos giram e aproximam a cena.</p>}
          {!tutorial && alvo && !colocando && (
            <div className="barra-peca" role="group" aria-label={`Controles de ${alvo.nome}`}>
              <button type="button" className="btn pequeno" data-testid="btn-explodir-peca" aria-pressed={nivelExplosao > 0}
                onClick={() => setNivelExplosao((n) => (n > 0 ? 0 : 100))}>
                {nivelExplosao > 0 ? "Recolher" : "Explodir"}
              </button>
              <label className="controle-slider">
                <span>Explosão</span>
                <input type="range" className="slider-explosao" data-testid="slider-explosao-peca" aria-label="Nível de explosão da peça"
                  min={0} max={100} step={1} value={nivelExplosao} onChange={(e) => setNivelExplosao(Number(e.target.value))} />
                <span className="num">{nivelExplosao}%</span>
              </label>
            </div>
          )}
          {!tutorial && caixas.length > 0 && (
            <p className="passo" data-testid="dica">
              {colocando ? (multiplo ? "Múltiplo: cada clique no gabinete cola uma cópia. Confirmar termina." : rascunho ? "Ajuste o tamanho e a rotação; clique em outro ponto do gabinete para mudar o lugar." : "Clique no gabinete onde colar o adesivo.")
                : alvo ? `Peça selecionada: ${alvo.nome}. Use Explodir ou o controle deslizante para abrir as camadas; Esc fecha.`
                : explodida ? "Build explodida: cada peça saiu na direção em que é instalada. Clique numa peça para inspecioná-la; Esc volta à montada."
                : semClique ? "Clique nas peças bloqueado: gire e aproxime à vontade." : "Clique numa peça da cena ou da lista de peças para inspecioná-la."}
            </p>
          )}
          {tutorial && total > 0 && (
            <p className="passo" data-testid="passo-texto" aria-live="polite"><strong>Passo {passo + 1} de {total}.</strong> {cena.passos[passo]?.texto}</p>
          )}
        </div>
        {regua && folga && ([
          ["peca", `${ROTULO[cena.pecas.find((p) => p.id === folga.peca)?.tipo ?? "gpu"] ?? "peça"} ${folga.tamanho_mm} mm`, "medida regua"],
          ["resto", folga.sobra_mm < 0 ? `passa ${-folga.sobra_mm} mm` : `sobram ${folga.sobra_mm} mm`, `medida regua ${folga.estado}`],
          ["limite", `cabe ${folga.limite_mm} mm`, "medida regua"],
        ] as const).map(([k, texto, classe]) => (
          <span key={k} ref={(el) => { etiquetasRegua.current[k] = el; }} className={classe} data-testid="regua-medida">{texto}</span>
        ))}
        {(hover ?? toque?.nome) && <span className="etiqueta">{hover ?? toque?.nome}</span>}
        {previa && <span className="selo-previa" data-testid="selo-previa">Prévia: não aplicada</span>}
        {sobre}
        {mostraRegioes && regioes.map((r) => medida(r) && (
          <span key={r.conflitoId} ref={(el) => { etiquetas.current[r.conflitoId] = el; }} className="medida" data-testid="medida-cena">{medida(r)}</span>
        ))}
        {contextoPerdido && (
          <div className="aviso-webgl-contexto" role="alert" data-testid="aviso-webgl-contexto">
            Contexto 3D interrompido pelo navegador. Aguardando restauração automática da placa gráfica…
          </div>
        )}
        <SemWebGL><Canvas shadows={renderLeve ? false : "percentage"} dpr={renderLeve ? 1 : [1, 2]} frameloop={renderLeve ? "demand" : "always"}
          gl={{ powerPreference: "high-performance", toneMapping: ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
          camera={{ position: CAM_INICIAL.toArray(), fov: 45 }}
          onPointerDown={(e) => { ultimoDedo.current = e.pointerType === "touch"; ponteiroInicio.current = { x: e.clientX, y: e.clientY }; arrastouCanvas.current = false; }}
          onPointerMove={(e) => {
            if (!ponteiroInicio.current) return;
            if (Math.hypot(e.clientX - ponteiroInicio.current.x, e.clientY - ponteiroInicio.current.y) > 4) arrastouCanvas.current = true;
          }}
          onPointerUp={() => { ponteiroInicio.current = null; }}
          onPointerMissed={() => {
            limparToque();
            if (arrastouCanvas.current) { arrastouCanvas.current = false; return; }
            if (!semClique && !colocando && !(previa && ultimoDedo.current)) setAberta(null);
          }}   // na prévia, o dedo no vazio só apaga o nome; arraste de órbita não fecha a peça aberta
          onCreated={({ gl, scene, camera }) => {   // a descrição textual fica ligada ao próprio canvas
            r3f.current = { gl, scene, camera };
            gl.toneMapping = ACESFilmicToneMapping;
            gl.toneMappingExposure = 1.05;
            gl.outputColorSpace = SRGBColorSpace;
            setRenderLeve(rendererEmSoftware(gl.getContext()));
            gl.domElement.setAttribute("role", "img");
            gl.domElement.setAttribute("aria-label", "Montagem 3D da build");
            gl.domElement.setAttribute("aria-describedby", idDescricao);
            setCanvasEl(gl.domElement);
          }}>
          {renderLeve && <RitmoSoftware />}
          <MedidorDesempenho leve={renderLeve} />
          <hemisphereLight key={`hemi-${luz}`} args={[LUZES[luz].ceu, LUZES[luz].chao, LUZES[luz].hemi]} />   {/* céu frio em cima, chão escuro embaixo: dá volume às faces */}
          <directionalLight position={[5, 8, 5]} color={LUZES[luz].sol} intensity={LUZES[luz].forca} castShadow shadow-mapSize={[1024, 1024]} shadow-bias={-0.0005}
            shadow-camera-left={-7} shadow-camera-right={7} shadow-camera-top={7} shadow-camera-bottom={-7} shadow-camera-near={1} shadow-camera-far={25} />
          {LUZES[luz].forca > 0 && (   // reflexos de estúdio; "Sem luz" fica sem eles
            <Environment resolution={128} frames={1}>
              <Lightformer form="rect" intensity={2.2} color="#ffffff" position={[4, 6, 4]} rotation={[-Math.PI / 4, Math.PI / 4, 0]} scale={[6, 4, 1]} />
              <Lightformer form="rect" intensity={1.1} color="#c8dcff" position={[-6, 3, -3]} rotation={[0, Math.PI / 2, 0]} scale={[5, 4, 1]} />
              <Lightformer form="ring" intensity={0.9} color="#e2ecff" position={[0, 7, -5]} rotation={[Math.PI / 2, 0, 0]} scale={[5, 5, 1]} />
            </Environment>
          )}
          {gab && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, (-gab.tam[1] / 2 - 2) * ESCALA, 0]} receiveShadow raycast={semRaio}>
            <planeGeometry args={[40, 40]} /><shadowMaterial opacity={0.35} />
          </mesh>}   {/* chão invisível: só recebe a sombra do gabinete */}
          <directionalLight position={[-6, 3, -4]} intensity={LUZES[luz].contra} />   {/* contraluz fraco: separa a silhueta do fundo */}
          {caixas.map((c) => c.modelo ? (
            c.perfil_visual?.modelo?.url && c.perfil_visual.modelo.revisado ? (
              <PecaGLTF key={c.chave} c={c} modelo={c.modelo} escala={ESCALA} aberto={alvo === c} oculta={aberto && alvo !== c && !abreGab}
                reduzido={reduzido} saida={saidaDe(c)} posicao={posicaoDe(c)}
                encaixe={tutorial ? (t) => estadoEm(t).pecas[c.chave]?.encaixe ?? 0 : 0}
                moveis={tutorial ? (t) => estadoEm(t).pecas[c.chave]?.moveis : undefined}
                onClick={() => { if (!colocando && !tutorial && !semClique) setAberta(c.chave); }} onHover={hoverDe(c)}
                destacada={c.tipo !== "gabinete" && (destaque === c.id || previa?.para === c.id || toque?.chave === c.chave)} corDestaque={destaqueCor}
                onToque={tocar(c)} passaClique={colocando} perfil={c.perfil_visual} explodida={explodida}
                nivelExplosao={alvo === c ? nivelExplosao / 100 : 0} ledLigado={ledLigado} tutorial={tutorial} />
            ) : (
              <Peca3D key={c.chave} c={c} modelo={c.modelo} escala={ESCALA} aberto={alvo === c} oculta={aberto && alvo !== c && !abreGab}
                reduzido={reduzido} saida={saidaDe(c)} posicao={posicaoDe(c)}
                encaixe={tutorial ? (t) => estadoEm(t).pecas[c.chave]?.encaixe ?? 0 : 0}
                moveis={tutorial ? (t) => estadoEm(t).pecas[c.chave]?.moveis : undefined}
                onClick={(e) => { if (colocando) { if (c.tipo === "gabinete") colar(e); } else if (!tutorial && !semClique) setAberta(c.chave); }} onHover={hoverDe(c)}
                destacada={c.tipo !== "gabinete" && (destaque === c.id || previa?.para === c.id || toque?.chave === c.chave)} corDestaque={destaqueCor}
                onToque={tocar(c)} onMover={c.tipo === "gabinete" && colocando ? mover : undefined} passaClique={colocando && c.tipo !== "gabinete"}
                perfil={c.perfil_visual} explodida={explodida} nivelExplosao={alvo === c ? nivelExplosao / 100 : 0} ledLigado={ledLigado}
                presos={c.tipo === "gabinete" && caixaGab ? [...adesivos, ...(rascunho ? [rascunho] : [])].map((a, i) => ({   // andam com o painel da face
                  normal: [0, 1, 2].map((e) => (e === a.face.eixo ? a.face.sinal : 0)) as Vec3,
                  ponto: centroDe(a, caixaGab),
                  no: <Adesivo3D key={a.id} a={a} caixa={caixaGab} ordem={i} />,
                })) : undefined}>
                {c.tipo === "gabinete" && caixaGab && colocando && fantasma && <Adesivo3D key="fantasma" a={fantasma} caixa={caixaGab} ordem={adesivos.length + 1} opacidade={0.5} />}
              </Peca3D>
            )
          ) : (
            <Peca key={c.chave} c={c} posicao={posicaoDe(c)} apagada={aberto && !abreGab} onHover={hoverDe(c)} onToque={tocarNome(c.chave, c.nome)} />
          ))}
          {gab && tela.imagem && <TelaGabinete3D tam={gab.tam} posicao={posicaoDe(gab)} imagem={tela.imagem} atualizar={tela.midia?.atualizar} pausada={tela.pausada} visivel={tela.ativa && (!aberto || abreGab)} />}
          {cabos.map((c) => <Cabo3D key={c.id} c={c} cor={CORES_CABO[corCabo].cor} visivel={caboVisivel(c)} reduzido={reduzido} onHover={setHover} onToque={tocarNome(c.id, c.nome)} />)}
          {mostraRegioes && regioes.map((r) => <Regiao3D key={r.conflitoId} r={r} cor={negativa} etiqueta={() => etiquetas.current[r.conflitoId] ?? null} />)}
          {/* mexer com o mouse só marca Livre: mudar o pedido mudaria a chave do Foco e reiniciaria a animação (puxão) */}
          <OrbitControls makeDefault enableDamping dampingFactor={0.08} minDistance={1.8} maxDistance={16} maxPolarAngle={Math.PI * 0.52}
            onStart={() => setVista("livre")} touches={TOQUES} />
          <RolaComUmDedo />
          <InspetorCena esc={ESCALA} />
          <Foco alvo={foco} distancia={distancia} vez={`${focado?.vez ?? 0}:${tutorial ? passoVez : direcao ? pedido?.vez ?? 0 : 0}`} direcao={direcao} />
          {regua && folga && <Regua3D r={regua} estado={folga.estado} etiquetas={etiquetasRegua} />}
          {setas.map((s, i) => <SetaVentoinha key={i} s={s} />)}
          {fluxoVisivel && <Particulas caminhos={caminhos} n={60} parado={reduzido} />}
        </Canvas></SemWebGL>
      </div>
      {tutorial && total > 0 && (
        <div className="passo-extra">   {/* abaixo da cena: acima dela empurraria o canvas para baixo */}
          <progress value={passo + 1} max={total} aria-label={`Passo ${passo + 1} de ${total}`} />
          {DICAS[cena.passos[passo]?.tipo] && <p className="dica-passo" data-testid="dica-passo">Dica: {DICAS[cena.passos[passo].tipo]}</p>}
        </div>
      )}
      <p id={idDescricao} className="sr" data-testid="descricao-cena">{descricao}</p>
      {gab && <ControlesTelaGabinete tela={tela} />}
      {alvo && <DadosPeca c={alvo} />}
      {legendaAberta && (
        <ul className="legenda" aria-label="Legenda">
          {caixas.filter((c, i) => c.tipo !== "gabinete" && caixas.findIndex((x) => x.id === c.id) === i).map((c) => (
            <li key={c.id}><i style={{ background: c.conflito ? NEGATIVA : (c.perfil_visual?.paleta?.lo ?? c.cor) }} />{c.nome}</li>
          ))}
        </ul>
      )}
      {cena.conflitos.length > 0 && (
        <ul className="conflitos" aria-label="Conflitos">
          {cena.conflitos.map((c) => {
            const m = medida(regioes.find((r) => r.conflitoId === c.id));
            return (
              <li key={c.id}>
                <button type="button" className="conflito" data-testid={`chip-conflito-${c.id}`} aria-current={focado?.id === c.id ? "true" : undefined}
                  title="Levar a câmera até o conflito" onClick={() => irAoConflito(c.id)}>
                  <span className="pill neg">Conflito</span>
                  <span>{c.descricao}</span>
                  {m && <span className="medida" data-testid="conflito-medida">{m}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

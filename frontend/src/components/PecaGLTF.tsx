"use client";
// Carregador opcional de modelos GLTF/GLB (Draco local em /draco/) por PerfilVisual,
// com normalização por Box3 para `specs.dimensoes` e fallback imediato para `Peca3D` ao carregar, falhar ou explodir.
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { Component, type MutableRefObject, type ReactNode, Suspense, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Box3, Color, type Group, type Mesh, type MeshStandardMaterial } from "three";
import { alvoDimensoesMm, normalizarCaixaGLTF } from "../lib/gltf";
import Peca3D, { type PecaRenderProps } from "./Peca3D";

useGLTF.setDecoderPath("/draco/");

const PULSO = new Color("#ff2a1a");

interface BoundaryProps {
  renderFallback: () => ReactNode;
  children: ReactNode;
}

class GLTFErrorBoundary extends Component<BoundaryProps, { erro: boolean }> {
  state = { erro: false };
  static getDerivedStateFromError() {
    return { erro: true };
  }
  componentDidCatch() {
    // Fallback silencioso para o renderizador procedural Peca3D.
  }
  render() {
    return this.state.erro ? this.props.renderFallback() : this.props.children;
  }
}

type Props = PecaRenderProps & { tutorial?: boolean };

function ModeloGLTFInterno({
  url, c, escala, aberto, oculta, reduzido, posicao, saida, onClick, onHover,
  destacada = false, corDestaque = "#66c0f4", onToque, perfil: perfilProp, saidaRef,
}: Props & { url: string; saidaRef: MutableRefObject<number> }) {
  const gltf = useGLTF(url, "/draco/");
  const perfil = perfilProp !== undefined ? perfilProp : c.perfil_visual;
  const destaque = useMemo(() => new Color(corDestaque), [corDestaque]);
  const alvoMm = alvoDimensoesMm(c);

  const { cena, scale, offset, materiais } = useMemo(() => {
    const clone = gltf.scene.clone(true);
    const mats: { mat: MeshStandardMaterial; emissive: Color; intensity: number }[] = [];
    clone.traverse((obj) => {
      if (!(obj as Mesh).isMesh) return;
      const mesh = obj as Mesh;
      mesh.castShadow = c.tipo !== "gabinete";
      mesh.receiveShadow = true;
      const lista = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
      const clonados = lista.map((m) => {
        const mc = m.clone();
        const std = mc as MeshStandardMaterial;
        if (std.emissive) {
          mats.push({ mat: std, emissive: std.emissive.clone(), intensity: std.emissiveIntensity ?? 0 });
        }
        return mc;
      });
      if (clonados.length) mesh.material = Array.isArray(mesh.material) ? clonados : clonados[0];
    });
    clone.updateMatrixWorld(true);
    const box = new Box3().setFromObject(clone);
    const norm = box.isEmpty()
      ? { scale: [1, 1, 1] as [number, number, number], offset: [0, 0, 0] as [number, number, number] }
      : normalizarCaixaGLTF([box.min.x, box.min.y, box.min.z], [box.max.x, box.max.y, box.max.z], alvoMm);
    return { cena: clone, scale: norm.scale, offset: norm.offset, materiais: mats };
  }, [gltf.scene, c.tipo, alvoMm[0], alvoMm[1], alvoMm[2]]);

  useEffect(() => () => {
    for (const { mat } of materiais) mat.dispose();
  }, [materiais]);

  const raiz = useRef<Group>(null);
  const saidaAtual = saidaRef;
  const deDedo = useRef(false);

  useLayoutEffect(() => {
    const g = raiz.current;
    if (g) g.position.set(c.pos[0] * escala, c.pos[1] * escala, (c.pos[2] + saidaAtual.current) * escala);
  }, []);

  useFrame(({ clock }, dt) => {
    const g = raiz.current;
    if (!g) return;
    const agora = clock.elapsedTime;
    const base = posicao(agora);
    g.visible = base != null && !oculta;
    if (!base) return;

    saidaAtual.current += ((aberto ? saida : 0) - saidaAtual.current) * (reduzido ? 1 : 1 - Math.exp(-dt * 6));
    g.position.set(base[0] * escala, base[1] * escala, (base[2] + saidaAtual.current) * escala);

    const pulso = c.conflito && !aberto ? 0.35 + 0.35 * Math.sin(agora * 4) : 0;
    for (const item of materiais) {
      if (pulso > 0) {
        item.mat.emissive.copy(PULSO);
        item.mat.emissiveIntensity = pulso;
      } else if (destacada) {
        item.mat.emissive.copy(destaque);
        item.mat.emissiveIntensity = 0.35;
      } else {
        item.mat.emissive.copy(item.emissive);
        item.mat.emissiveIntensity = item.intensity;
      }
    }
  });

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
      onClick={(e) => { e.stopPropagation(); if (deDedo.current && onToque) onToque(c.nome); else onClick(); }}
      onPointerOver={(e) => { if (e.pointerType === "touch") return; e.stopPropagation(); onHover(c.nome); }}
      onPointerOut={(e) => { if (e.pointerType !== "touch") onHover(null); }}
    >
      <group scale={scale} position={offset}>
        <primitive object={cena} />
      </group>
    </group>
  );
}

export default function PecaGLTF(props: Props) {
  const perfil = props.perfil !== undefined ? props.perfil : props.c.perfil_visual;
  const modeloGLTF = perfil?.modelo;
  const saidaCompartilhada = useRef(0);
  const podeUsarGLTF = Boolean(
    modeloGLTF?.url &&
    modeloGLTF.revisado &&
    !props.explodida &&
    !(props.nivelExplosao && props.nivelExplosao > 0) &&
    !props.tutorial,
  );

  if (!modeloGLTF?.url || !modeloGLTF.revisado) {
    return <Peca3D {...props} saidaRef={saidaCompartilhada} />;
  }

  return (
    <GLTFErrorBoundary key={modeloGLTF.url} renderFallback={() => <Peca3D {...props} saidaRef={saidaCompartilhada} />}>
      {podeUsarGLTF ? (
        <Suspense fallback={<Peca3D {...props} saidaRef={saidaCompartilhada} />}>
          <ModeloGLTFInterno {...props} url={modeloGLTF.url} saidaRef={saidaCompartilhada} />
        </Suspense>
      ) : (
        <Peca3D {...props} saidaRef={saidaCompartilhada} />
      )}
    </GLTFErrorBoundary>
  );
}

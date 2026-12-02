import { CircuitBoard, Cpu, Fan, Gpu, HardDrive, Heart, MemoryStick, Package, PcCase, Plug, Star, Zap, type LucideIcon } from "lucide-react";
import type { Tipo } from "@/lib/api";

type Figurinha = Tipo | "estrela" | "energia" | "coracao";

const ICONES: Record<Figurinha, LucideIcon> = {
  cpu: Cpu, gpu: Gpu, placa_mae: CircuitBoard, memoria: MemoryStick, armazenamento: HardDrive,
  fonte: Plug, gabinete: PcCase, cooler: Fan, extra: Package,
  estrela: Star, energia: Zap, coracao: Heart,
};

export default function Sticker({ tipo, className = "" }: { tipo: Figurinha; className?: string }) {
  const Icone = ICONES[tipo];
  return <Icone className={`sticker sticker-${tipo} ${className}`} strokeWidth={1.75} aria-hidden="true" />;
}

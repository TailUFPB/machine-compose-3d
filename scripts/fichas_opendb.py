"""Converte registros da BuildCores OpenDB nas nossas chaves de `specs` e grava backend/app/fichas_opendb.json.

Uso:  git clone https://github.com/buildcores/buildcores-open-db /tmp/opendb && git -C /tmp/opendb checkout <_commit>
      python scripts/fichas_opendb.py /tmp/opendb        (imprime o que mudou em relação ao seed atual)

Dados da OpenDB: CC BY-NC-SA 4.0 (ver NOTICE). O mapa id -> registro fica em scripts/opendb_ids.json, conferido à mão.
Valor zerado, nulo ou vazio na OpenDB é tratado como "não informado" e não sobrescreve nada: a base tem fontes sem
conector nenhum e placas com 0 portas SATA. Slots M.2, portas SATA e QVL das placas-mãe NÃO vêm daqui: vêm do
manual do fabricante, em backend/app/fichas_placas.json.
"""

from __future__ import annotations

import json
import math
import re
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
IDS = json.loads((RAIZ / "scripts" / "opendb_ids.json").read_text())
SAIDA = RAIZ / "backend" / "app" / "fichas_opendb.json"
FORMA = {"Micro ATX": "mATX", "Mini-ITX": "ITX", "ATX": "ATX", "EATX": "EATX"}
soquete = lambda s: s.replace("LGA ", "LGA")
gen = lambda interface: int(m.group(1)) if (m := re.search(r"PCIe (\d)\.0", interface or "")) else None


def cpu(d):
    e = d["specifications"]
    return {"socket": soquete(d["socket"]), "tdp": e.get("tdp"), "nucleos": d["cores"].get("total"),
            "cooler_incluso": e.get("includesCooler"), "memoria": sorted(e.get("memory", {}).get("types") or []),
            "gpu_integrada": None if not (e.get("integratedGraphics") or {}).get("model") else e["integratedGraphics"]["model"] != "None"}


def gpu(d):
    c = d.get("power_connectors") or {}
    con = {"8pin": c.get("pcie_8_pin"), "6pin": c.get("pcie_6_pin"), "12V-2x6": (c.get("pcie_12V_2x6") or 0) + (c.get("pcie_12VHPWR") or 0)}
    return {"tdp": d.get("tdp"), "comprimento_mm": d.get("length") and math.ceil(d["length"]), "vram_gb": d.get("memory"),
            "slots": d.get("case_expansion_slot_width"), "conectores": {k: v for k, v in con.items() if v}}


def placa_mae(d):
    return {"socket": soquete(d["socket"]), "chipset": d["chipset"].split(" ", 1)[-1], "memoria": d["memory"].get("ram_type"),
            "slots_ram": d["memory"].get("slots"), "form_factor": FORMA.get(d.get("form_factor")),
            "bios_flashback": (d.get("bios_features") or {}).get("flashback")}


def memoria(d):
    return {"ddr": d.get("ram_type"), "capacidade_gb": d.get("capacity"), "modulos": d["modules"].get("quantity"),
            "velocidade": d.get("speed"), "part_number": (d["metadata"].get("part_numbers") or [None])[0]}


def armazenamento(d):
    m2 = (d.get("form_factor") or "").startswith("M.2")
    return {"capacidade_gb": d.get("capacity"), "interface": "M.2" if m2 else "SATA", "formato": "M.2" if m2 else "2.5",
            "geracao": gen(d.get("interface"))}


def fonte(d):
    # ponytail: sem `conectores`. 22% das fontes da OpenDB vêm sem conector nenhum e as contagens divergem entre
    # revisões do mesmo modelo; conector errado vira achado bloqueante falso. Entra pela página do fabricante.
    return {"potencia_w": d.get("wattage"), "certificacao": d.get("efficiency_rating"), "form_factor": d.get("form_factor")}


def gabinete(d):
    baias = {"2.5": d.get("internal_2_5_bays"), "3.5": d.get("internal_3_5_bays")}
    piso = lambda v: v and math.floor(v)   # limite do gabinete arredonda para baixo; tamanho de peça, para cima
    return {"gpu_max_mm": piso(d.get("max_video_card_length")), "cooler_max_mm": piso(d.get("max_cpu_cooler_height")),
            "form_factors": [FORMA[f] for f in d.get("supported_motherboard_form_factors") or [] if FORMA.get(f) in ("ATX", "mATX", "ITX")],
            "baias": baias if all(v is not None for v in baias.values()) else None}


def cooler(d):
    return {"altura_mm": d.get("height") and math.ceil(d["height"]), "radiador_mm": d.get("radiator_size"), "fans": d.get("fan_quantity"),
            "fan_mm": d.get("fan_size"), "sockets": [soquete(s) for s in d.get("cpu_sockets") or [] if soquete(s) in ("AM4", "AM5", "LGA1700")]}


CONVERSOR = {"CPU": cpu, "GPU": gpu, "Motherboard": placa_mae, "RAM": memoria, "Storage": armazenamento, "PSU": fonte,
             "PCCase": gabinete, "CPUCooler": cooler}


def main(opendb: Path) -> None:
    seed = {c["id"]: c for c in json.loads((RAIZ / "backend" / "app" / "seed.json").read_text())["componentes"]}
    fichas = {}
    for pid, ref in IDS["pecas"].items():
        d = json.loads((opendb / "open-db" / ref["categoria"] / f"{ref['opendb_id']}.json").read_text())
        specs = {k: v for k, v in CONVERSOR[ref["categoria"]](d).items() if v not in (None, 0, "", [], {})}
        url = f"https://github.com/buildcores/buildcores-open-db/blob/{IDS['_commit']}/open-db/{ref['categoria']}/{ref['opendb_id']}.json"
        fichas[pid] = {"registro": d["metadata"]["name"], "fonte": url, "specs": specs,
                       "conferido_na_opendb": bool(d["metadata"].get("last_manually_spec_verified_at")),
                       "fabricante_url": (d.get("general_product_information") or {}).get("manufacturer_url")}
        for k, v in specs.items():
            if (antes := seed[pid]["specs"].get(k)) != v:
                print(f"{pid:18} {k:16} {json.dumps(antes, ensure_ascii=False)} -> {json.dumps(v, ensure_ascii=False)}")
    SAIDA.write_text(json.dumps(fichas, ensure_ascii=False, indent=1) + "\n")
    print(f"{len(fichas)} fichas em {SAIDA.relative_to(RAIZ)}; sem registro: {sorted(set(seed) - set(fichas))}")


if __name__ == "__main__":
    main(Path(sys.argv[1]))

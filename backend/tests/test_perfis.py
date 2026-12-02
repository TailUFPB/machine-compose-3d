"""Testes unitários e de integração para perfis visuais, herança, validação GLTF, API, seed e migração."""

from __future__ import annotations

import copy
import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from app import agente, folgas
from app.compat import regras, revisores
from app.config import get_settings
from app.modelos import Build, BuildItem, Objetivos
from app.perfis import (
    MAX_GLTF_BYTES,
    PERFIS_PATH,
    PerfilBase,
    PerfilVisual,
    carregar_perfis,
    resolver_perfil,
)
from app.store import SEED, Store

ARQUITETURAS_ESPERADAS = {
    "arq/nvidia-rtx-30",
    "arq/nvidia-rtx-40",
    "arq/nvidia-rtx-50",
    "arq/amd-rdna-2",
    "arq/amd-rdna-3",
    "arq/amd-rdna-4",
}

PERFIS_ESPERADOS = {
    "nvidia/founders-edition",
    "asus/tuf-gaming",
    "msi/ventus",
    "noctua/nh-d15",
    "deepcool/ak-series",
    "arctic/liquid-freezer",
    "lian-li/lancool",
    "nzxt/h-flow",
    "asus/prime",
    "gigabyte/gaming-x",
}

MIGRACAO_003 = Path(__file__).resolve().parents[2] / "supabase" / "migrations" / "003_perfis_visuais.sql"


def _modelo_gltf_valido(**extras) -> dict:
    base = {
        "url": "/modelos/gpu-exemplo.glb",
        "licenca": "CC0-1.0",
        "autor": "Equipe Machine Compose",
        "fonte_url": "https://example.com/modelos/gpu-exemplo",
        "tamanho_bytes": 1024,
        "revisado": True,
    }
    base.update(extras)
    return base


def test_perfis_json_completo_e_valido():
    bruto = json.loads(PERFIS_PATH.read_text())

    assert set(bruto["arquiteturas"]) == ARQUITETURAS_ESPERADAS
    assert set(bruto["perfis"]) == PERFIS_ESPERADOS

    for chave, dados in bruto["arquiteturas"].items():
        arq = PerfilBase.model_validate(dados)
        assert arq.fonte.startswith("https://"), chave

    for chave, dados in bruto["perfis"].items():
        perfil = PerfilVisual.model_validate(dados)
        assert perfil.fonte.startswith("https://"), chave

    arquiteturas, _, resolvidos = carregar_perfis(bruto)
    assert set(arquiteturas) == ARQUITETURAS_ESPERADAS
    assert set(resolvidos) == PERFIS_ESPERADOS
    assert resolvidos["msi/ventus"]["led"] is None
    assert resolvidos["msi/ventus"]["backplate"] is True
    assert resolvidos["asus/tuf-gaming"]["conector_padrao"] == "12VHPWR"
    assert resolvidos["asus/tuf-gaming"]["slots_tipicos"] == 3.25


@pytest.mark.parametrize("arq_chave", sorted(ARQUITETURAS_ESPERADAS))
def test_heranca_duas_camadas_todas_arquiteturas(arq_chave):
    bruto = json.loads(PERFIS_PATH.read_text())
    arq = bruto["arquiteturas"][arq_chave]
    perfis_teste = {
        "arquiteturas": {
            arq_chave: {
                **arq,
                "paleta": {"lo": "#101010", "metal": "#aaaaaa"},
                "led": {"cor": "#ffffff", "estilo": "barra", "intensidade": 0.5},
            }
        },
        "perfis": {
            "marca/linha-teste": {
                "tipo": "gpu",
                "herda": arq_chave,
                "fonte": "https://example.com/gpu/linha-teste",
                "paleta": {"lo": "#202020", "lit": "#ff9900"},
                "geometria": {"shroud": "angular"},
            }
        },
    }

    _, registro, resolvidos = carregar_perfis(perfis_teste)
    res = resolvidos["marca/linha-teste"]

    assert res["chave"] == "marca/linha-teste"
    assert res["tipo"] == "gpu"
    assert res["conector_padrao"] == arq["conector_padrao"]
    assert res["slots_tipicos"] == arq["slots_tipicos"]
    assert res["backplate"] is True
    assert res["paleta"] == {"lo": "#202020", "metal": "#aaaaaa", "lit": "#ff9900"}
    assert res["led"] == {"cor": "#ffffff", "estilo": "barra", "intensidade": 0.5}
    assert res["geometria"]["shroud"] == "angular"

    # Também aceita dicionário plano diretamente em resolver_perfil
    plano = {**registro["arquiteturas"], **registro["perfis"]}
    assert resolver_perfil("marca/linha-teste", plano) == res


def test_heranca_preserva_nulo_explicito_e_falha_em_tipo_incompativel():
    perfis = {
        "arq/gpu": {
            "tipo": "gpu",
            "fonte": "https://example.com/arq",
            "backplate": True,
            "led": {"cor": "#00ff00", "estilo": "barra", "intensidade": 1.0},
        },
        "marca/sem-led": {
            "tipo": "gpu",
            "herda": "arq/gpu",
            "fonte": "https://example.com/sem-led",
            "led": None,
        },
        "marca/tipo-errado": {
            "tipo": "cooler",
            "herda": "arq/gpu",
            "fonte": "https://example.com/tipo-errado",
        },
    }

    res = resolver_perfil("marca/sem-led", perfis)
    assert res["led"] is None
    assert res["backplate"] is True

    with pytest.raises(ValueError, match="tipo"):
        resolver_perfil("marca/tipo-errado", perfis)


def test_resolver_perfil_nulo_e_desconhecido():
    bruto = json.loads(PERFIS_PATH.read_text())

    assert resolver_perfil(None, bruto) is None

    with pytest.raises(ValueError, match="não encontrado"):
        resolver_perfil("marca/inexistente", bruto)

    com_pai_ausente = {
        "arquiteturas": {},
        "perfis": {
            "marca/orfao": {
                "tipo": "gpu",
                "herda": "arq/nao-existe",
                "fonte": "https://example.com/orfao",
            }
        },
    }
    with pytest.raises(ValueError, match="não encontrado"):
        resolver_perfil("marca/orfao", com_pai_ausente)


def test_deteccao_de_ciclo_em_herda():
    auto_ciclo = {"a": {"herda": "a", "fonte": "https://example.com/a"}}
    with pytest.raises(ValueError, match="Ciclo"):
        resolver_perfil("a", auto_ciclo)

    ciclo_dois = {
        "a": {"herda": "b", "fonte": "https://example.com/a"},
        "b": {"herda": "a", "fonte": "https://example.com/b"},
    }
    with pytest.raises(ValueError, match="Ciclo"):
        resolver_perfil("a", ciclo_dois)

    ciclo_tres = {
        "a": {"herda": "b", "fonte": "https://example.com/a"},
        "b": {"herda": "c", "fonte": "https://example.com/b"},
        "c": {"herda": "a", "fonte": "https://example.com/c"},
    }
    with pytest.raises(ValueError, match="a -> b -> c -> a"):
        resolver_perfil("a", ciclo_tres)


@pytest.mark.parametrize(
    "payload",
    [
        {"tipo": "gpu"},
        {"tipo": "gpu", "fonte": ""},
        {"tipo": "gpu", "fonte": "   "},
        {"tipo": "gpu", "fonte": "http://example.com/ficha"},
        {"tipo": "gpu", "fonte": "ftp://example.com/ficha"},
        {"tipo": "gpu", "fonte": "seed:demo/ficha-tecnica"},
        {"tipo": "gpu", "fonte": "https://"},
        {"tipo": "gpu", "fonte": "https://example.com/\nfoo"},
        {"tipo": "gpu", "fonte": "https://example.com/\tfoo"},
        {"tipo": "gpu", "fonte": "https://example.com/\rfoo"},
        {"tipo": "gpu", "fonte": "https://:443"},
        {"tipo": "gpu", "fonte": "https://user@"},
    ],
)
def test_rejeita_fonte_ausente_ou_nao_https(payload):
    with pytest.raises(ValidationError):
        PerfilBase.model_validate(payload)
    with pytest.raises(ValidationError):
        PerfilVisual.model_validate(payload)


def test_validacao_modelo_gltf_e_limites():
    limite_ok = PerfilVisual.model_validate(
        {
            "tipo": "gpu",
            "fonte": "https://example.com/gpu",
            "modelo": _modelo_gltf_valido(tamanho_bytes=MAX_GLTF_BYTES),
        }
    )
    assert limite_ok.modelo is not None
    assert limite_ok.modelo.tamanho_bytes == MAX_GLTF_BYTES
    assert limite_ok.modelo.revisado is True

    # Formato plano modelo_url normalizado para modelo
    plano_ok = PerfilVisual.model_validate(
        {
            "tipo": "gpu",
            "fonte": "https://example.com/gpu",
            "modelo_url": "https://cdn.example.com/modelos/gpu.glb",
            "licenca": "CC-BY-4.0",
            "autor": "Autor Teste",
            "fonte_url": "https://example.com/modelo-fonte",
            "tamanho_bytes": 512_000,
            "revisado": True,
        }
    )
    assert plano_ok.modelo is not None
    assert plano_ok.modelo.url == "https://cdn.example.com/modelos/gpu.glb"
    assert plano_ok.modelo.licenca == "CC-BY-4.0"

    invalidos = [
        {"modelo": _modelo_gltf_valido(tamanho_bytes=MAX_GLTF_BYTES + 1)},
        {"modelo": _modelo_gltf_valido(tamanho_bytes=0)},
        {"modelo": _modelo_gltf_valido(tamanho_bytes=True)},
        {"modelo": _modelo_gltf_valido(tamanho_bytes=False)},
        {"modelo": _modelo_gltf_valido(licenca="")},
        {"modelo": _modelo_gltf_valido(autor="   ")},
        {"modelo": _modelo_gltf_valido(fonte_url="http://example.com/modelo")},
        {"modelo": _modelo_gltf_valido(fonte_url="https://example.com/\nmodelo")},
        {"modelo": _modelo_gltf_valido(fonte_url="https://:443")},
        {"modelo": _modelo_gltf_valido(url="http://example.com/modelo.glb")},
        {"modelo": _modelo_gltf_valido(url="//evil.com/x.glb")},
        {"modelo": _modelo_gltf_valido(url="/modelos\\x.glb")},
        {"modelo": _modelo_gltf_valido(url="/modelos/com espaco.glb")},
        {"modelo": _modelo_gltf_valido(url="/modelos/\nquebra.glb")},
        {"modelo": _modelo_gltf_valido(url="https://example.com/\nmodelo.glb")},
        {"modelo": _modelo_gltf_valido(revisado=False)},
        {"modelo": _modelo_gltf_valido(revisado=1)},
        {"modelo": _modelo_gltf_valido(revisado="true")},
        {"modelo_url": "/modelos/sem-metadados.glb"},
        {
            "modelo_url": "//evil.com/x.glb",
            "licenca": "CC0",
            "autor": "Autor",
            "fonte_url": "https://example.com/m",
            "tamanho_bytes": 1000,
            "revisado": True,
        },
        {
            "modelo_url": "/modelos/bool-bytes.glb",
            "licenca": "CC0",
            "autor": "Autor",
            "fonte_url": "https://example.com/m",
            "tamanho_bytes": True,
            "revisado": True,
        },
        {
            "modelo_url": "/modelos/nao-revisado.glb",
            "licenca": "CC0",
            "autor": "Autor",
            "fonte_url": "https://example.com/m",
            "tamanho_bytes": 1000,
            "revisado": False,
        },
        {
            "modelo_url": "/modelos/um.glb",
            "modelo": _modelo_gltf_valido(url="/modelos/dois.glb"),
        },
    ]
    for caso in invalidos:
        with pytest.raises(ValidationError):
            PerfilVisual.model_validate({"tipo": "gpu", "fonte": "https://example.com/gpu", **caso})


def test_cena_e_previa_expoem_perfil_resolvido_e_fallback_nulo(client):
    bid = client.post("/builds", json={"modo": "manual", "orcamento": 15000}).json()["id"]
    pecas_build = [
        "r5-7600",
        "mb-b650m-a",
        "ram-fury-d5-32",
        "ssd-nv3-1t",
        "psu-a750gl",
        "case-lancool-216",
        "clr-nhd15",
        "rtx-4070-fe",
    ]
    for cid in pecas_build:
        resp = client.post(f"/builds/{bid}/itens", json={"componente_id": cid})
        assert resp.status_code == 200, resp.text

    cena_resp = client.get(f"/builds/{bid}/cena")
    assert cena_resp.status_code == 200
    cena = cena_resp.json()
    assert set(cena) == {"pecas", "conflitos", "passos", "folgas", "fluxo"}

    por_id = {p["id"]: p for p in cena["pecas"]}
    assert por_id["rtx-4070-fe"]["perfil_visual"]["chave"] == "nvidia/founders-edition"
    assert por_id["rtx-4070-fe"]["perfil_visual"]["conector_padrao"] == "12VHPWR"
    assert por_id["rtx-4070-fe"]["perfil_visual"]["backplate"] is True
    assert por_id["rtx-4070-fe"]["perfil_visual"]["fonte"].startswith("https://")
    assert por_id["clr-nhd15"]["perfil_visual"]["chave"] == "noctua/nh-d15"
    assert por_id["case-lancool-216"]["perfil_visual"]["chave"] == "lian-li/lancool"
    assert por_id["mb-b650m-a"]["perfil_visual"]["chave"] == "asus/prime"

    # Peças sem perfil mantêm perfil_visual = None para fallback genérico
    for cid_nulo in ("r5-7600", "ram-fury-d5-32", "ssd-nv3-1t", "psu-a750gl"):
        assert por_id[cid_nulo]["perfil_visual"] is None

    # Prévia trocando GPU com perfil -> outro perfil -> sem perfil
    previa_tuf = client.post(f"/builds/{bid}/cena/previa", json={"de": "rtx-4070-fe", "para": "rtx-4070tis-tuf"})
    assert previa_tuf.status_code == 200
    pecas_tuf = {p["id"]: p for p in previa_tuf.json()["pecas"]}
    assert pecas_tuf["rtx-4070tis-tuf"]["perfil_visual"]["chave"] == "asus/tuf-gaming"
    assert pecas_tuf["rtx-4070tis-tuf"]["perfil_visual"]["slots_tipicos"] == 3.25

    previa_ventus = client.post(f"/builds/{bid}/cena/previa", json={"de": "rtx-4070-fe", "para": "rtx-4070-ventus-2x"})
    assert previa_ventus.status_code == 200
    pecas_ventus = {p["id"]: p for p in previa_ventus.json()["pecas"]}
    assert pecas_ventus["rtx-4070-ventus-2x"]["perfil_visual"]["chave"] == "msi/ventus"
    assert pecas_ventus["rtx-4070-ventus-2x"]["perfil_visual"]["led"] is None
    assert pecas_ventus["rtx-4070-ventus-2x"]["perfil_visual"]["conector_padrao"] == "8pin"

    previa_nula = client.post(f"/builds/{bid}/cena/previa", json={"de": "rtx-4070-fe", "para": "rtx-4060-8g"})
    assert previa_nula.status_code == 200
    pecas_nula = {p["id"]: p for p in previa_nula.json()["pecas"]}
    assert pecas_nula["rtx-4060-8g"]["perfil_visual"] is None


def test_endpoint_get_perfis_visuais(client):
    resp = client.get("/perfis-visuais")
    assert resp.status_code == 200
    dados = resp.json()
    assert set(dados) == {"arquiteturas", "perfis"}
    assert set(dados["arquiteturas"]) == ARQUITETURAS_ESPERADAS
    assert set(dados["perfis"]) == PERFIS_ESPERADOS
    for chave, perfil in dados["perfis"].items():
        assert perfil["chave"] == chave
        assert perfil["fonte"].startswith("https://")

    assert client.post("/perfis-visuais", json={}).status_code == 405


def test_perfis_visuais_handler_isola_mutacao_in_process(store):
    from app.main import perfis_visuais

    primeiro = perfis_visuais(store)
    primeiro["arquiteturas"]["arq/nvidia-rtx-40"]["conector_padrao"] = "MUTADO"
    primeiro["perfis"]["nvidia/founders-edition"]["paleta"]["lo"] = "#000000"
    primeiro["perfis"]["extra/injetado"] = {"fonte": "https://example.com/x"}

    segundo = perfis_visuais(store)
    assert store.arquiteturas["arq/nvidia-rtx-40"]["conector_padrao"] == "12VHPWR"
    assert segundo["arquiteturas"]["arq/nvidia-rtx-40"]["conector_padrao"] == "12VHPWR"
    assert store.perfis_resolvidos["nvidia/founders-edition"]["paleta"]["lo"] != "#000000"
    assert segundo["perfis"]["nvidia/founders-edition"]["paleta"]["lo"] != "#000000"
    assert "extra/injetado" not in store.perfis_resolvidos
    assert "extra/injetado" not in segundo["perfis"]


def test_carregar_perfis_rejeita_herda_em_arquiteturas_dict_e_instancia():
    with pytest.raises(ValueError, match="herda"):
        carregar_perfis(
            {
                "arquiteturas": {
                    "arq/invalida": {
                        "tipo": "gpu",
                        "herda": "arq/outra",
                        "fonte": "https://example.com/arq",
                    }
                },
                "perfis": {},
            }
        )

    instancia_com_herda = PerfilVisual(
        tipo="gpu",
        herda="arq/outra",
        fonte="https://example.com/arq",
    )
    with pytest.raises(ValueError, match="herda"):
        carregar_perfis(
            {
                "arquiteturas": {"arq/invalida": instancia_com_herda},
                "perfis": {},
            }
        )


def test_seed_integracao_perfis_fallback_e_agente_e2e(store):
    perfis_no_seed = set()
    for comp in store.componentes.values():
        if comp.perfil_visual is not None:
            resolvido = store.perfil_resolvido(comp.perfil_visual)
            assert resolvido is not None
            assert resolvido["chave"] == comp.perfil_visual
            assert comp.fonte.startswith("https://"), comp.id
            perfis_no_seed.add(comp.perfil_visual)

    assert perfis_no_seed == PERFIS_ESPERADOS

    for tipo in ("gpu", "cooler", "gabinete", "placa_mae"):
        assert any(c.perfil_visual is None for c in store.por_tipo(tipo)), tipo

    proposta = agente.propor(
        store,
        Build(
            id="e2e-metas",
            modo="agente",
            orcamento=6000,
            objetivos=Objetivos(jogos=["cyberpunk-2077"], resolucao="1080p", fps_alvo=60),
        ),
    )
    assert any(i.componente_id == "rtx-5060-8g" for i in proposta.itens)

    # Cálculos físicos (folgas e regras) dependem exclusivamente de specs, nunca de perfil_visual
    itens_com_perfil = [
        BuildItem(componente_id="r5-7600"),
        BuildItem(componente_id="mb-b650m-a"),
        BuildItem(componente_id="ram-fury-d5-32"),
        BuildItem(componente_id="ssd-nv3-1t"),
        BuildItem(componente_id="psu-a750gl"),
        BuildItem(componente_id="case-lancool-216"),
        BuildItem(componente_id="clr-nhd15"),
        BuildItem(componente_id="rtx-4070tis-tuf"),
    ]
    folgas_com_perfil = folgas.calcular(revisores._pecas(store, itens_com_perfil))
    achados_com_perfil = [(a.id, a.severidade) for a in regras.avaliar(store, itens_com_perfil)]

    store_sem_perfil = copy.deepcopy(store)
    for cid in ("mb-b650m-a", "case-lancool-216", "clr-nhd15", "rtx-4070tis-tuf"):
        store_sem_perfil.componentes[cid] = store_sem_perfil.componentes[cid].model_copy(update={"perfil_visual": None})

    folgas_sem_perfil = folgas.calcular(revisores._pecas(store_sem_perfil, itens_com_perfil))
    achados_sem_perfil = [(a.id, a.severidade) for a in regras.avaliar(store_sem_perfil, itens_com_perfil)]

    assert folgas_com_perfil == folgas_sem_perfil
    assert achados_com_perfil == achados_sem_perfil


def test_store_rejeita_perfil_desconhecido_ou_tipo_incompativel():
    seed_base = json.loads(SEED.read_text())

    seed_desconhecido = copy.deepcopy(seed_base)
    seed_desconhecido["componentes"][0]["perfil_visual"] = "marca/nao-existe"
    with pytest.raises(ValueError, match="não encontrado"):
        Store(seed_desconhecido)

    seed_tipo_errado = copy.deepcopy(seed_base)
    gpu = next(c for c in seed_tipo_errado["componentes"] if c["tipo"] == "gpu")
    gpu["perfil_visual"] = "noctua/nh-d15"
    with pytest.raises(ValueError, match="incompatível"):
        Store(seed_tipo_errado)


def test_store_supabase_carrega_e_faz_fallback(monkeypatch):
    seed_base = json.loads(SEED.read_text())
    monkeypatch.setattr(get_settings(), "supabase_url", "https://exemplo.supabase.co")

    # Fallback para arquivo local quando Supabase retorna tabela vazia
    monkeypatch.setattr(Store, "ler_tabela", lambda self, tabela: [])
    store_fallback = Store(seed_base)
    assert set(store_fallback.perfis_resolvidos) == PERFIS_ESPERADOS

    # Leitura válida do Supabase sobrescreve o catálogo de perfis
    bruto = json.loads(PERFIS_PATH.read_text())
    linhas_sb = [
        {
            "chave": k,
            "categoria": "arquitetura",
            "tipo": v.get("tipo"),
            "herda": None,
            "fonte": v["fonte"],
            "dados": v,
        }
        for k, v in bruto["arquiteturas"].items()
    ] + [
        {
            "chave": k,
            "categoria": "perfil",
            "tipo": v.get("tipo"),
            "herda": v.get("herda"),
            "fonte": v["fonte"],
            "dados": {**v, "estimados": ["paleta", "acabamento", "supabase"]},
        }
        for k, v in bruto["perfis"].items()
    ]
    monkeypatch.setattr(Store, "ler_tabela", lambda self, tabela: linhas_sb if tabela == "perfis_visuais" else [])
    store_sb = Store(seed_base)
    assert "supabase" in store_sb.perfis_resolvidos["nvidia/founders-edition"]["estimados"]


def test_migracao_003_perfis_visuais_valida():
    sql = MIGRACAO_003.read_text().lower()
    assert "create table if not exists perfis_visuais" in sql
    assert "enable row level security" in sql
    assert "for select using (true)" in sql
    assert "https://%" in sql
    assert "alter table componentes add column if not exists perfil_visual text" in sql

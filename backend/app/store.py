"""Repositório em memória carregado do seed. Com SUPABASE_URL, espelha as escritas no Supabase (best effort).

ponytail: memória de processo único; para várias instâncias, ler do Supabase em vez de só espelhar.
"""

from __future__ import annotations

import copy
import json
import logging
import uuid
from functools import lru_cache
from pathlib import Path
from typing import Any

from .config import get_settings
from .modelos import Build, BuildCriar, Componente
from .perfis import PERFIS_PATH, carregar_perfis, resolver_perfil

logger = logging.getLogger(__name__)
SEED = Path(__file__).resolve().parent / "seed.json"
PERFIS = PERFIS_PATH


class Store:
    def __init__(self, seed: dict[str, Any], perfis: dict[str, Any] | None = None):
        self.aviso: str = seed["aviso"]
        self.componentes: dict[str, Componente] = {c["id"]: Componente(**c) for c in seed["componentes"]}
        self.jogos: dict[str, dict] = {j["id"]: j for j in seed["jogos"]}
        self.resolucoes: list[str] = seed["resolucoes"]
        self.preset: str = seed["preset"]
        self.benchmarks: list[dict] = seed["benchmarks"]
        self.anuncios: list[dict] = seed["anuncios"]                 # o que a "busca" encontra hoje
        self.historico_precos: list[dict] = seed["historico_precos"]  # ofertas já coletadas
        self.cache_precos: dict[str, dict] = {}                      # componente_id -> {resultado, em}
        self.links_resolvidos: dict[str, str] = {}                   # "loja|titulo" -> URL direta resolvida no clique
        self.consumo_serper: dict[str, int] = {}                     # "YYYY-MM-DD" -> créditos gastos
        self.builds: dict[str, Build] = {}
        self.propostas: dict[str, Any] = {}                          # build_id -> Proposta pendente
        self._sb = None
        perfis_brutos = perfis if perfis is not None else self._carregar_perfis_brutos()
        self.arquiteturas, self.perfis_registro, self.perfis_resolvidos = carregar_perfis(perfis_brutos)
        self._validar_perfis_componentes()

    def _carregar_perfis_brutos(self) -> dict[str, Any]:
        if get_settings().supabase_url:
            linhas = self.ler_tabela("perfis_visuais")
            if linhas:
                arquiteturas: dict[str, Any] = {}
                perfis: dict[str, Any] = {}
                for linha in linhas:
                    chave = linha.get("chave")
                    categoria = linha.get("categoria")
                    if not chave or categoria not in ("arquitetura", "perfil"):
                        continue
                    dados = dict(linha.get("dados") or {})
                    if linha.get("tipo") is not None:
                        dados.setdefault("tipo", linha["tipo"])
                    if linha.get("fonte") is not None:
                        dados.setdefault("fonte", linha["fonte"])
                    if categoria == "perfil" and "herda" not in dados and linha.get("herda") is not None:
                        dados["herda"] = linha["herda"]
                    if categoria == "arquitetura":
                        arquiteturas[chave] = dados
                    else:
                        perfis[chave] = dados
                if arquiteturas or perfis:
                    try:
                        carregar_perfis({"arquiteturas": arquiteturas, "perfis": perfis})
                        return {"arquiteturas": arquiteturas, "perfis": perfis}
                    except Exception as exc:
                        logger.warning("Perfis do Supabase inválidos, usando arquivo local: %s", exc)
        return json.loads(PERFIS.read_text())

    def _validar_perfis_componentes(self) -> None:
        for comp in self.componentes.values():
            if comp.perfil_visual is None:
                continue
            resolvido = self.perfil_resolvido(comp.perfil_visual)
            if resolvido is None:
                continue
            tipo_perfil = resolvido.get("tipo")
            if tipo_perfil is not None and tipo_perfil != comp.tipo:
                raise ValueError(
                    f"Componente '{comp.id}' ({comp.tipo}) aponta para perfil incompatível "
                    f"'{comp.perfil_visual}' ({tipo_perfil})"
                )

    # --- catálogo
    def por_tipo(self, tipo: str) -> list[Componente]:
        return [c for c in self.componentes.values() if c.tipo == tipo]

    def get(self, componente_id: str) -> Componente | None:
        return self.componentes.get(componente_id)

    def perfil_resolvido(self, chave: str | None) -> dict[str, Any] | None:
        if chave is None:
            return None
        if chave in self.perfis_resolvidos:
            return copy.deepcopy(self.perfis_resolvidos[chave])
        return resolver_perfil(chave, self.perfis_registro)

    # --- builds
    def criar_build(self, dados: BuildCriar) -> Build:
        b = Build(id=uuid.uuid4().hex[:12], **dados.model_dump())
        self.builds[b.id] = b
        self.salvar(b)
        return b

    def salvar(self, b: Build) -> None:
        self.builds[b.id] = b
        self.espelhar("builds", [{"id": b.id, "usuario": b.usuario, "modo": b.modo, "orcamento": b.orcamento,
                                   "cep": b.cep, "objetivos": b.objetivos.model_dump(), "status": b.status}])
        self.espelhar("build_itens", [{"build_id": b.id, **i.model_dump()} for i in b.itens], substituir=("build_id", b.id))
        self.espelhar("revisao_achados", [{"build_id": b.id, **a.model_dump(mode="json"),
                                           "correcao_sugerida": a.correcao_sugerida.model_dump() if a.correcao_sugerida else None}
                                          for a in b.achados], substituir=("build_id", b.id))

    def limpar_builds(self) -> int:
        """Apaga as builds e propostas deste servidor (e o espelho delas). Cache de preços fica: refazer gasta créditos."""
        ids = list(self.builds)
        for bid in ids:
            for tabela in ("revisao_achados", "build_itens"):
                self.espelhar(tabela, [], substituir=("build_id", bid))
            self.espelhar("builds", [], substituir=("id", bid))
        self.builds.clear()
        self.propostas.clear()
        return len(ids)

    # --- Supabase opcional
    def _supabase(self):
        s = get_settings()
        if not s.supabase_url:
            return None
        if self._sb is None:
            from supabase import create_client
            self._sb = create_client(s.supabase_url, s.supabase_key)
        return self._sb

    def ler_tabela(self, tabela: str) -> list[dict]:
        try:
            sb = self._supabase()
            if sb is None:
                return []
            return sb.table(tabela).select("*").execute().data or []
        except Exception as exc:  # espelho nunca derruba a API
            logger.warning("Supabase leitura (%s) falhou: %s", tabela, exc)
            return []

    def espelhar(self, tabela: str, linhas: list[dict], substituir: tuple[str, str] | None = None) -> None:
        try:
            sb = self._supabase()
            if sb is None:
                return
            if substituir:
                sb.table(tabela).delete().eq(*substituir).execute()
            if linhas:
                sb.table(tabela).upsert(linhas).execute()
        except Exception as exc:  # espelho nunca derruba a API
            logger.warning("Supabase (%s) falhou: %s", tabela, exc)


@lru_cache
def get_store() -> Store:
    return Store(json.loads(SEED.read_text()))


def novo_store() -> Store:
    """Store limpo para testes."""
    return Store(json.loads(SEED.read_text()))

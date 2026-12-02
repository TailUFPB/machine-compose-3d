"""Perfis visuais declarativos com herança em dois níveis e validação de fonte e GLTF."""

from __future__ import annotations

import copy
from collections.abc import Mapping
from pathlib import Path
from typing import Any, Literal
from urllib.parse import urlparse

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from .modelos import Tipo

PERFIS_PATH = Path(__file__).resolve().parent / "perfis_visuais.json"
MAX_GLTF_BYTES = 2_097_152


def _validar_https(url: Any, campo: str = "fonte") -> str:
    if not isinstance(url, str):
        raise ValueError(f"{campo} deve ser uma URL https:// válida")
    limpa = url.strip()
    if not limpa or any(ch.isspace() for ch in limpa):
        raise ValueError(f"{campo} deve ser uma URL https:// válida")
    analisada = urlparse(limpa)
    if analisada.scheme != "https" or not analisada.hostname:
        raise ValueError(f"{campo} deve usar https:// com host válido")
    return limpa


def _texto_obrigatorio(valor: Any, campo: str) -> str:
    if not isinstance(valor, str) or not valor.strip():
        raise ValueError(f"{campo} é obrigatório")
    return valor.strip()


class ModeloGLTF(BaseModel):
    url: str
    licenca: str
    autor: str
    fonte_url: str
    tamanho_bytes: int = Field(gt=0, le=MAX_GLTF_BYTES)
    revisado: Literal[True]

    @field_validator("tamanho_bytes", mode="before")
    @classmethod
    def _rejeitar_bool_tamanho(cls, valor: Any) -> Any:
        if isinstance(valor, bool):
            raise ValueError("tamanho_bytes deve ser um inteiro positivo, não booleano")
        return valor

    @field_validator("url")
    @classmethod
    def _validar_url(cls, valor: str) -> str:
        limpa = _texto_obrigatorio(valor, "url")
        if "\\" in limpa or any(ch.isspace() for ch in limpa):
            raise ValueError("url de modelo GLTF inválida")
        if "://" in limpa:
            return _validar_https(limpa, "url")
        if limpa.startswith("//") or not limpa.startswith("/"):
            raise ValueError("url local de modelo GLTF deve começar com '/' único")
        return limpa

    @field_validator("licenca")
    @classmethod
    def _validar_licenca(cls, valor: str) -> str:
        return _texto_obrigatorio(valor, "licenca")

    @field_validator("autor")
    @classmethod
    def _validar_autor(cls, valor: str) -> str:
        return _texto_obrigatorio(valor, "autor")

    @field_validator("fonte_url")
    @classmethod
    def _validar_fonte_url(cls, valor: str) -> str:
        return _validar_https(valor, "fonte_url")

    @field_validator("revisado", mode="before")
    @classmethod
    def _validar_revisado(cls, valor: Any) -> Literal[True]:
        if valor is not True:
            raise ValueError("modelo GLTF exige revisado=True")
        return True


class AcabamentoItem(BaseModel):
    metalness: float | None = Field(default=None, ge=0.0, le=1.0)
    roughness: float | None = Field(default=None, ge=0.0, le=1.0)


class LEDConfig(BaseModel):
    cor: str
    estilo: Literal["barra", "anel", "faixa", "logo"] = "barra"
    intensidade: float = Field(default=1.0, ge=0.0, le=3.0)

    @field_validator("cor")
    @classmethod
    def _validar_cor(cls, valor: str) -> str:
        return _texto_obrigatorio(valor, "cor")


class GeometriaPerfil(BaseModel):
    model_config = ConfigDict(extra="allow")

    shroud: Literal["padrao", "angular", "flow-through", "dois-tons"] | None = None
    backplate_estilo: Literal["solido", "ventilado", "escovado"] | None = None
    fan_estilo: Literal["padrao", "axial-ring", "torx"] | None = None
    conector_pos: Literal["borda", "central-inclinado", "central"] | None = None
    tampa_estilo: Literal["padrao", "matriz", "torre-dupla", "bomba-anel"] | None = None
    frente: Literal["malha", "perfurada", "vidro"] | None = None
    frente_cheia: bool | None = None
    lateral: Literal["vidro", "chapa"] | None = None
    lateral_inferior_perfurada: bool | None = None
    cobertura_perfurada: bool | None = None
    pes_largos: bool | None = None
    barra_cabos: bool | None = None
    vrm_estilo: Literal["padrao", "robusto", "prata"] | None = None


class PerfilBase(BaseModel):
    tipo: Tipo | None = None
    fonte: str
    conector_padrao: str | None = None
    slots_tipicos: float | int | str | list[float | int] | None = None
    backplate: bool | None = None
    paleta: dict[str, str] | None = None
    acabamento: dict[str, AcabamentoItem] | None = None
    led: LEDConfig | None = None
    geometria: GeometriaPerfil | None = None
    estimados: list[str] | None = None

    @field_validator("fonte")
    @classmethod
    def _validar_fonte(cls, valor: str) -> str:
        return _validar_https(valor, "fonte")


class PerfilVisual(PerfilBase):
    herda: str | None = None
    modelo: ModeloGLTF | None = None

    @model_validator(mode="before")
    @classmethod
    def _normalizar_modelo_plano(cls, dados: Any) -> Any:
        if not isinstance(dados, Mapping):
            return dados
        if "modelo_url" not in dados:
            return dados

        copia = dict(dados)
        modelo_url = copia.pop("modelo_url")
        campos_planos = {
            chave: copia.pop(chave)
            for chave in ("licenca", "autor", "fonte_url", "tamanho_bytes", "revisado")
            if chave in copia
        }
        if modelo_url is None:
            return copia
        if "modelo" not in copia or copia["modelo"] is None:
            copia["modelo"] = {"url": modelo_url, **campos_planos}
        elif isinstance(copia["modelo"], Mapping) and copia["modelo"].get("url") != modelo_url:
            raise ValueError("modelo.url e modelo_url não podem divergir")
        return copia


def _indice_perfis(perfis: Mapping[str, Any]) -> dict[str, Any]:
    arquiteturas = perfis.get("arquiteturas")
    itens = perfis.get("perfis")
    if isinstance(arquiteturas, Mapping) and isinstance(itens, Mapping):
        return {**arquiteturas, **itens}
    return dict(perfis)


def _para_dict(item: Any) -> dict[str, Any]:
    if isinstance(item, BaseModel):
        return item.model_dump(exclude_unset=True)
    if isinstance(item, Mapping):
        return copy.deepcopy(dict(item))
    raise ValueError(f"Definição de perfil inválida: {type(item).__name__}")


def _deep_merge(base: dict[str, Any], filho: Mapping[str, Any]) -> dict[str, Any]:
    resultado = copy.deepcopy(base)
    for chave, valor in filho.items():
        if isinstance(valor, Mapping) and isinstance(resultado.get(chave), dict):
            resultado[chave] = _deep_merge(resultado[chave], valor)
        else:
            resultado[chave] = copy.deepcopy(valor)
    return resultado


def resolver_perfil(chave: str | None, perfis: Mapping[str, Any]) -> dict[str, Any] | None:
    """Resolve um perfil visual aplicando herança e merge determinístico."""
    if chave is None:
        return None

    indice = _indice_perfis(perfis)
    vistos: set[str] = set()
    caminho: list[str] = []
    cadeia: list[dict[str, Any]] = []
    atual: str | None = chave

    while atual is not None:
        if atual in vistos:
            ciclo = " -> ".join([*caminho, atual])
            raise ValueError(f"Ciclo de herança detectado em perfis visuais: {ciclo}")
        if atual not in indice:
            raise ValueError(f"Perfil visual não encontrado: {atual}")

        vistos.add(atual)
        caminho.append(atual)
        dados = _para_dict(indice[atual])
        cadeia.append(dados)
        atual = dados.get("herda")

    resolvido: dict[str, Any] = {}
    tipo_esperado: str | None = None
    for camada in reversed(cadeia):
        tipo_camada = camada.get("tipo")
        if tipo_camada is not None:
            if tipo_esperado is not None and tipo_camada != tipo_esperado:
                raise ValueError(
                    f"Incompatibilidade de tipo na herança de '{chave}': "
                    f"esperado '{tipo_esperado}', encontrado '{tipo_camada}'"
                )
            tipo_esperado = tipo_camada
        resolvido = _deep_merge(resolvido, camada)

    resolvido["chave"] = chave
    return resolvido


def carregar_perfis(
    bruto: Mapping[str, Any],
) -> tuple[dict[str, dict[str, Any]], dict[str, dict[str, Any]], dict[str, dict[str, Any]]]:
    """Valida arquiteturas e perfis e pré-resolve toda a cadeia de herança."""
    bruto_arqs = bruto.get("arquiteturas") or {}
    bruto_perfis = bruto.get("perfis") or {}
    if not isinstance(bruto_arqs, Mapping) or not isinstance(bruto_perfis, Mapping):
        raise ValueError("Registro de perfis deve conter mapas 'arquiteturas' e 'perfis'")

    sobrepostas = sorted(set(bruto_arqs) & set(bruto_perfis))
    if sobrepostas:
        raise ValueError(f"Chaves duplicadas entre arquiteturas e perfis: {', '.join(sobrepostas)}")

    arquiteturas: dict[str, dict[str, Any]] = {}
    for chave, item in bruto_arqs.items():
        herda_item = item.get("herda") if isinstance(item, Mapping) else getattr(item, "herda", None)
        if herda_item is not None:
            raise ValueError(f"Arquitetura base não pode declarar 'herda': {chave}")
        modelo = item if isinstance(item, PerfilBase) and not isinstance(item, PerfilVisual) else PerfilBase.model_validate(item)
        arquiteturas[chave] = modelo.model_dump(exclude_unset=True)

    perfis_validados: dict[str, dict[str, Any]] = {}
    for chave, item in bruto_perfis.items():
        modelo = item if isinstance(item, PerfilVisual) else PerfilVisual.model_validate(item)
        perfis_validados[chave] = modelo.model_dump(exclude_unset=True)

    registro = {"arquiteturas": arquiteturas, "perfis": perfis_validados}
    resolvidos = {chave: resolver_perfil(chave, registro) for chave in perfis_validados}
    return arquiteturas, registro, resolvidos

"""Ajustes editáveis pela interface (chaves e modelos de LLM, Serper). Valem na hora e persistem em
backend/.cache/ajustes.json (fora do git, modo 0600), por cima do .env. Chave nunca volta inteira pela API."""

from __future__ import annotations

import json
import os
import uuid
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field

from . import chaves, llm
from .config import get_settings

ARQUIVO = Path(__file__).resolve().parent.parent / ".cache" / "ajustes.json"
SERPER_URL = "https://google.serper.dev/search"


class Endpoint(BaseModel):
    id: str = ""
    provider: Literal["none", "anthropic", "openai", "openrouter"] = "openrouter"
    model: str = ""
    base_url: str = ""
    api_key: str | None = None      # None = manter a atual; "" = apagar


class AjustesEntrada(BaseModel):
    llm: Endpoint
    fallbacks: list[Endpoint] = Field(default_factory=list)
    busca_provider: Literal["seed", "serper"] = "seed"
    serper_api_keys: str | None = None    # várias separadas por vírgula; None = manter; "" = apagar
    serper_limite_diario: int = Field(default=50, ge=0)


def _final(chave: str) -> str:
    return "…" + chave[-4:] if len(chave) > 4 else ("…" if chave else "")


def _atual() -> dict:
    """Estado efetivo (já com .env + overrides), no formato guardado em disco."""
    s = get_settings()
    return {"llm": {"provider": s.llm_provider, "model": s.llm_model, "base_url": s.llm_base_url, "api_key": s.llm_api_key},
            "fallbacks": [{"id": e.get("id") or f"f{i}", "provider": e.get("provider", ""), "model": e.get("model", ""),
                           "base_url": e.get("base_url", ""), "api_key": e.get("api_key", "")} for i, e in enumerate(s.fallbacks_llm)],
            "busca_provider": s.busca_provider, "serper_api_keys": s.serper_api_key, "serper_limite_diario": s.serper_limite_diario}


def _aplicar(d: dict) -> None:
    s = get_settings()
    s.llm_provider, s.llm_model = d["llm"]["provider"], d["llm"]["model"]
    s.llm_base_url, s.llm_api_key = d["llm"]["base_url"], d["llm"]["api_key"]
    s.llm_fallbacks = json.dumps(d["fallbacks"]) if d["fallbacks"] else ""
    s.busca_provider, s.serper_api_key, s.serper_limite_diario = d["busca_provider"], d["serper_api_keys"], d["serper_limite_diario"]
    llm._cache.clear()
    chaves._ate.clear()


def carregar() -> None:
    """Chamado ao subir: overrides salvos vencem o .env."""
    if ARQUIVO.exists():
        _aplicar(json.loads(ARQUIVO.read_text()))


def _salvar(d: dict) -> None:
    ARQUIVO.parent.mkdir(parents=True, exist_ok=True)
    tmp = ARQUIVO.with_suffix(".tmp")
    tmp.write_text(json.dumps(d))
    os.chmod(tmp, 0o600)
    tmp.replace(ARQUIVO)


def ver() -> dict:
    d = _atual()
    mascarar = lambda e: {**{k: v for k, v in e.items() if k != "api_key"}, "tem_chave": bool(e["api_key"]), "chave_final": _final(e["api_key"])}
    return {"llm": mascarar(d["llm"]), "fallbacks": [mascarar(e) for e in d["fallbacks"]],
            "busca_provider": d["busca_provider"], "serper_limite_diario": d["serper_limite_diario"],
            "serper_chaves": [_final(k) for k in get_settings().serper_chaves]}


def _chave(nova: str | None, antiga: str, mudou_destino: bool = False) -> str:
    """None mantém a chave salva, mas não se o provedor/URL mudou: chave guardada não vai para outro destino."""
    return nova.strip() if nova is not None else ("" if mudou_destino else antiga)


def salvar(e: AjustesEntrada) -> dict:
    atual = _atual()
    antigas = {f["id"]: f for f in atual["fallbacks"]}
    novo = {"llm": {"provider": e.llm.provider, "model": e.llm.model.strip(), "base_url": e.llm.base_url.strip(),
                    "api_key": _chave(e.llm.api_key, atual["llm"]["api_key"],
                                      (atual["llm"]["provider"], atual["llm"]["base_url"]) != (e.llm.provider, e.llm.base_url.strip()))},
            "fallbacks": [{"id": f.id or uuid.uuid4().hex[:8], "provider": f.provider, "model": f.model.strip(),
                           "base_url": f.base_url.strip(), "api_key": _chave(f.api_key, antigas.get(f.id, {}).get("api_key", ""),
                                                 (antigas.get(f.id, {}).get("provider"), antigas.get(f.id, {}).get("base_url")) != (f.provider, f.base_url.strip()))} for f in e.fallbacks],
            "busca_provider": e.busca_provider,
            "serper_api_keys": _chave(e.serper_api_keys, atual["serper_api_keys"]),
            "serper_limite_diario": e.serper_limite_diario}
    _aplicar(novo)
    _salvar(novo)
    return ver()


def _sem_chaves(texto: str) -> str:
    d = _atual()
    for k in [d["llm"]["api_key"], *(f["api_key"] for f in d["fallbacks"]), *get_settings().serper_chaves]:
        if k:
            texto = texto.replace(k, "***")
    return texto[:300]


def testar_llm() -> list[dict]:
    """Uma chamada mínima a cada endpoint, isolado (sem rotação), para ver qual chave/modelo responde."""
    saida = []
    for i, ep in enumerate(llm._endpoints()):
        if ep["provider"] == "none":
            continue
        try:
            llm._chamar(ep, 'Responda somente com {"ok": true}', "teste")
            saida.append({"endpoint": i, "provider": ep["provider"], "model": ep["model"], "ok": True, "erro": None})
        except Exception as exc:
            saida.append({"endpoint": i, "provider": ep["provider"], "model": ep["model"], "ok": False, "erro": _sem_chaves(str(exc))})
    return saida


def testar_serper() -> list[dict]:
    """Gasta 1 crédito por chave."""
    saida = []
    for i, k in enumerate(get_settings().serper_chaves):
        try:
            chaves.post_serper_com(k, SERPER_URL, {"q": "teste", "num": 1})
            saida.append({"chave": _final(k), "ok": True, "erro": None})
        except Exception as exc:
            saida.append({"chave": _final(k), "ok": False, "erro": _sem_chaves(str(exc))})
    return saida

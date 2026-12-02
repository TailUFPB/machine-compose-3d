"""Rotação de chaves/provedores de terceiros: quem falha por cota ou credencial fica de molho por um tempo
e a chamada segue para o próximo. Estado em memória (ponytail: sem persistência, reinício zera o cooldown)."""

from __future__ import annotations

import json
import logging
import time
import urllib.error
import urllib.request

from .config import get_settings

logger = logging.getLogger(__name__)
_ate: dict[str, float] = {}          # id do endpoint/chave -> instante (monotonic) em que volta a valer
FALHAS_DE_CREDENCIAL = {401, 402, 403, 429}


def ordenar(ids: list[str]) -> list[str]:
    """Fora do cooldown primeiro, na ordem configurada; se todos estão de molho, tenta todos mesmo assim."""
    agora = time.monotonic()
    livres = [i for i in ids if _ate.get(i, 0) <= agora]
    return livres or ids


def falhou(id_: str, exc: Exception) -> None:
    """Credencial/cota/limite de taxa põe o id em cooldown; erro transitório (timeout, 5xx) não."""
    status = getattr(exc, "status_code", None) or getattr(exc, "code", None)
    if status in FALHAS_DE_CREDENCIAL:
        _ate[id_] = time.monotonic() + get_settings().llm_cooldown_seconds


def post_serper_com(chave: str, url: str, payload: dict) -> dict:
    req = urllib.request.Request(url, json.dumps(payload).encode(), {"X-API-KEY": chave, "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.load(r)


def post_serper(url: str, payload: dict) -> dict:
    """POST na Serper tentando cada chave configurada. Levanta o último erro se todas falharem."""
    chaves = get_settings().serper_chaves
    if not chaves:
        raise RuntimeError("sem SERPER_API_KEY")
    ids = [f"serper:{i}" for i in range(len(chaves))]
    erro: Exception | None = None
    for id_ in ordenar(ids):
        try:
            return post_serper_com(chaves[ids.index(id_)], url, payload)
        except Exception as exc:
            erro = exc
            falhou(id_, exc)
            logger.warning("Serper (chave %s) falhou: %s", id_.split(":")[1], exc)
    raise erro  # type: ignore[misc]

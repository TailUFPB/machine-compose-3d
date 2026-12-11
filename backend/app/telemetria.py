"""PostHog opcional: eventos de produto (`evento`) e erros (`erro`). Sem chave, no-op; nunca levanta para quem chamou.

O `distinct_id` vem do cabeçalho `X-Telemetria-Id` que o navegador manda (middleware em main), para ligar o que a pessoa
fez na tela ao que o backend fez. Dentro de `tracing.sem_rastro()` (prévia de troca) nada é enviado.
"""

from __future__ import annotations

import logging
from contextvars import ContextVar

from .config import get_settings
from .tracing import _mudo

logger = logging.getLogger(__name__)
CABECALHO = "x-telemetria-id"
ANONIMO = "anonimo"
_cliente = None
distinct_id: ContextVar[str] = ContextVar("telemetria_id", default=ANONIMO)


def _posthog():
    global _cliente
    s = get_settings()
    if not s.posthog_api_key or _mudo.get():
        return None
    if _cliente is None:
        try:
            from posthog import Posthog
            _cliente = Posthog(s.posthog_api_key, host=s.posthog_host)
        except Exception as exc:
            logger.warning("PostHog indisponível: %s", exc)
            _cliente = False
    return _cliente or None


def evento(nome: str, **propriedades) -> None:
    ph = _posthog()
    if ph:
        try:
            ph.capture(nome, distinct_id=distinct_id.get(), properties=propriedades)
        except Exception as exc:
            logger.warning("PostHog evento %s falhou: %s", nome, exc)


def erro(exc: BaseException, **contexto) -> None:
    ph = _posthog()
    if ph:
        try:
            ph.capture_exception(exc, distinct_id=distinct_id.get(), properties=contexto)
        except Exception as falha:
            logger.warning("PostHog erro falhou: %s", falha)


def encerrar() -> None:
    """Esvazia a fila do SDK no desligamento da API."""
    if _cliente:
        try:
            _cliente.shutdown()
        except Exception as exc:
            logger.warning("PostHog shutdown falhou: %s", exc)

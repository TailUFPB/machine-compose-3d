import pytest

from app import telemetria
from app.config import get_settings
from app.tracing import sem_rastro


class PostHogFalso:
    """Guarda o que seria enviado ao PostHog; nada sai da máquina."""

    def __init__(self):
        self.eventos: list[tuple[str, str, dict]] = []
        self.erros: list[tuple[BaseException, str, dict]] = []

    def capture(self, event, distinct_id=None, properties=None, **_):
        self.eventos.append((event, distinct_id, properties or {}))

    def capture_exception(self, exception, distinct_id=None, properties=None, **_):
        self.erros.append((exception, distinct_id, properties or {}))

    def nomes(self):
        return [e[0] for e in self.eventos]

    def ultimo(self, nome):
        return next(e for e in reversed(self.eventos) if e[0] == nome)


@pytest.fixture
def ph(monkeypatch):
    monkeypatch.setattr(get_settings(), "posthog_api_key", "phc_teste")
    falso = PostHogFalso()
    monkeypatch.setattr(telemetria, "_cliente", falso)
    return falso


def test_sem_chave_nada_e_enviado(monkeypatch):
    falso = PostHogFalso()
    monkeypatch.setattr(telemetria, "_cliente", falso)
    telemetria.evento("qualquer", x=1)
    telemetria.erro(RuntimeError("x"))
    assert falso.eventos == [] and falso.erros == []


def test_evento_e_erro_com_chave(ph):
    telemetria.evento("teste", x=1)
    telemetria.erro(RuntimeError("boom"), servico="serper")
    assert ph.eventos == [("teste", "anonimo", {"x": 1})]
    assert ph.erros[0][2] == {"servico": "serper"}


def test_dentro_de_sem_rastro_nada_e_enviado(ph):
    with sem_rastro():
        telemetria.evento("teste")
        telemetria.erro(RuntimeError("x"))
    assert ph.eventos == [] and ph.erros == []


def test_falha_do_posthog_nao_quebra_quem_chamou(monkeypatch, ph):
    def explode(*a, **k):
        raise RuntimeError("posthog fora")
    monkeypatch.setattr(ph, "capture", explode)
    monkeypatch.setattr(ph, "capture_exception", explode)
    telemetria.evento("teste")
    telemetria.erro(RuntimeError("x"))

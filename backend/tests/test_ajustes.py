"""Ajustes pela interface: valem na hora, persistem, e a chave nunca volta inteira."""
import pytest

from app import ajustes, chaves, llm
from app.config import get_settings

CAMPOS = ["llm_provider", "llm_model", "llm_base_url", "llm_api_key", "llm_fallbacks", "busca_provider", "serper_api_key", "serper_limite_diario"]


@pytest.fixture(autouse=True)
def isolado(monkeypatch, tmp_path):
    s = get_settings()
    antes = {c: getattr(s, c) for c in CAMPOS}
    monkeypatch.setattr(ajustes, "ARQUIVO", tmp_path / "ajustes.json")
    yield
    for c, v in antes.items():
        setattr(s, c, v)


CORPO = {"llm": {"provider": "anthropic", "model": "m1", "api_key": "sk-ant-SEGREDO1234"},
         "fallbacks": [{"id": "a", "provider": "openrouter", "model": "x,y", "api_key": "sk-or-SEGREDO5678"}],
         "busca_provider": "serper", "serper_api_keys": "k1AAAA,k2BBBB", "serper_limite_diario": 10}


def test_salvar_vale_na_hora_e_nao_devolve_chave(client):
    r = client.put("/ajustes", json=CORPO)
    assert r.status_code == 200 and "SEGREDO" not in r.text and "k1AAAA" not in r.text
    d = client.get("/ajustes").json()
    assert d["llm"]["chave_final"] == "…1234" and d["fallbacks"][0]["chave_final"] == "…5678"
    assert d["serper_chaves"] == ["…AAAA", "…BBBB"]
    s = get_settings()
    assert s.llm_api_key == "sk-ant-SEGREDO1234" and s.fallbacks_llm[0]["model"] == "x,y" and s.preco_real


def test_chave_vazia_ou_ausente_mantem_a_atual_e_string_vazia_apaga(client):
    client.put("/ajustes", json=CORPO)
    manter = {**CORPO, "llm": {"provider": "anthropic", "model": "m2"}, "fallbacks": [{"id": "a", "provider": "openrouter", "model": "z"}],
              "serper_api_keys": None}
    client.put("/ajustes", json=manter)
    s = get_settings()
    assert s.llm_model == "m2" and s.llm_api_key == "sk-ant-SEGREDO1234"
    assert s.fallbacks_llm[0]["api_key"] == "sk-or-SEGREDO5678" and s.serper_chaves == ["k1AAAA", "k2BBBB"]
    client.put("/ajustes", json={**manter, "llm": {"provider": "anthropic", "model": "m2", "api_key": ""}, "serper_api_keys": ""})
    assert get_settings().llm_api_key == "" and get_settings().serper_chaves == []


def test_persiste_em_disco_e_recarrega(client):
    client.put("/ajustes", json=CORPO)
    assert oct(ajustes.ARQUIVO.stat().st_mode & 0o777) == "0o600"
    s = get_settings()
    s.llm_model = "mudou-so-na-memoria"
    ajustes.carregar()
    assert s.llm_model == "m1"


def test_provedor_invalido_422(client):
    assert client.put("/ajustes", json={**CORPO, "llm": {"provider": "foo", "model": "m"}}).status_code == 422


def test_so_local(client):
    assert client.get("/ajustes", headers={"x-forwarded-for": "1.2.3.4"}).status_code == 403


def test_testar_mostra_qual_endpoint_falha_sem_vazar_chave(client, monkeypatch):
    client.put("/ajustes", json=CORPO)
    def chamar(ep, system, user):
        if ep["provider"] == "anthropic":
            raise RuntimeError("401 chave sk-ant-SEGREDO1234 inválida")
        return "{}"
    monkeypatch.setattr(llm, "_chamar", chamar)
    r = client.post("/ajustes/testar").json()["llm"]
    assert [x["ok"] for x in r] == [False, True] and "SEGREDO" not in r[0]["erro"]


def test_barra_host_externo_origin_alheio_e_aceita_front(client):
    assert client.get("/ajustes", headers={"host": "atacante.com:8000"}).status_code == 403   # DNS rebinding
    assert client.get("/ajustes", headers={"origin": "http://atacante.com"}).status_code == 403
    assert client.get("/ajustes", headers={"origin": "http://localhost:3000"}).status_code == 200


def test_trocar_provedor_ou_url_nao_reaproveita_chave_salva(client):
    client.put("/ajustes", json=CORPO)
    client.put("/ajustes", json={**CORPO, "llm": {"provider": "openai", "model": "m", "base_url": "https://outro.com"},
                                 "fallbacks": [{"id": "a", "provider": "openrouter", "model": "x,y", "base_url": "https://outro.com"}]})
    s = get_settings()
    assert s.llm_api_key == "" and s.fallbacks_llm[0]["api_key"] == ""

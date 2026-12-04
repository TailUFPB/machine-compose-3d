"""Caminho com LLM ligado, usando um provedor falso: o modelo ajuda, mas as regras de fonte continuam valendo."""
import json

import pytest

from app import llm, precos
from app.compat import revisores
from app.config import get_settings
from conftest import itens


@pytest.fixture
def llm_falso(monkeypatch):
    respostas = {}
    monkeypatch.setattr(get_settings(), "llm_provider", "openai")
    monkeypatch.setattr(llm, "_texto", lambda system, user, schema=None: respostas["proxima"])
    return respostas


def test_dica_do_llm_so_e_verificada_com_evidencia_que_bate_com_a_ficha(store, llm_falso):
    ev = lambda campo, valor: {"peca": "psu-a750gl", "campo": campo, "valor": valor}
    llm_falso["proxima"] = json.dumps({"achados": [
        {"severidade": "bloqueante", "descricao": "palpite"},
        {"severidade": "sugestao", "descricao": "com evidência", "evidencias": [ev("potencia_w", 750), ev("conectores.12V-2x6", 1)]},
        {"severidade": "atencao", "descricao": "leu errado", "evidencias": [ev("potencia_w", 550)]},
    ]})
    achados = {a.descricao: a for a in revisores.revisar(store, itens("rtx-4060-8g", "psu-a750gl")) if a.agente == "conjunto"}
    assert set(achados) == {"palpite", "com evidência"}   # evidência que não bate com a ficha descarta a dica
    assert not achados["palpite"].verificado and achados["palpite"].severidade == "atencao"
    boa = achados["com evidência"]
    assert boa.verificado and boa.itens_envolvidos == ["psu-a750gl"] and boa.fonte_url == store.componentes["psu-a750gl"].fonte


def test_extracao_ignora_preco_alucinado(store, llm_falso):
    llm_falso["proxima"] = '{"preco": 1.0}'
    assert precos._extrair({"titulo": "x", "preco_texto": "R$ 1.899,90"}) == 1899.90


def test_llm_quebrado_cai_no_determinismo(store, monkeypatch):
    monkeypatch.setattr(get_settings(), "llm_provider", "openai")
    def falha(system, user, schema=None):
        raise RuntimeError("fora do ar")
    monkeypatch.setattr(llm, "_texto", falha)
    assert llm.completar_json("x", "s", "u") is None
    assert precos.pesquisar(store, "rx-7600").tem_preco


def test_openrouter_usa_endpoint_padrao(monkeypatch):
    openai = pytest.importorskip("openai")
    usado = {}
    class Falso:
        def __init__(self, **kw):
            usado.update(kw)
            self.chat = self
            self.completions = self
        def create(self, **kw):
            msg = type("M", (), {"content": "{}"})
            return type("R", (), {"choices": [type("C", (), {"message": msg})]})
        def parse(self, **kw):
            usado["response_format"] = kw["response_format"]
            return self.create()
    monkeypatch.setattr(openai, "OpenAI", Falso)
    monkeypatch.setattr(get_settings(), "llm_provider", "openrouter")
    monkeypatch.setattr(get_settings(), "llm_base_url", "")
    assert llm._texto("s", "u") == "{}"
    assert usado["base_url"] == llm.OPENROUTER_URL
    assert "response_format" not in usado   # sem schema, a chamada é a de sempre
    assert llm._texto("s", "u", revisores._Dicas) == "{}" and usado["response_format"] is revisores._Dicas


def test_revisao_faz_uma_chamada_por_combinacao_de_pecas(store, monkeypatch):
    chamadas = []
    monkeypatch.setattr(get_settings(), "llm_provider", "openai")
    monkeypatch.setattr(llm, "_texto", lambda system, user, schema=None: chamadas.append(user) or '{"achados": []}')
    for _ in range(2):
        revisores.revisar(store, itens("rtx-4060-8g", "psu-a750gl"))
    assert len(chamadas) == 1   # uma leitura do conjunto, e a repetição sai do cache
    revisores.revisar(store, itens("rtx-4070s", "psu-a750gl"))
    assert len(chamadas) == 2 and chamadas[0].startswith("PEÇAS: ")   # peças primeiro: prefixo estável para o cache


def _fallbacks(monkeypatch, provider="anthropic"):
    from app import chaves
    chaves._ate.clear()
    s = get_settings()
    monkeypatch.setattr(s, "llm_provider", provider)
    monkeypatch.setattr(s, "llm_model", "principal")
    monkeypatch.setattr(s, "llm_fallbacks", json.dumps([{"provider": "openrouter", "model": "a,b", "api_key": "k"}]))


def test_fallback_passa_ao_proximo_endpoint_e_poe_o_que_falhou_de_molho(monkeypatch):
    _fallbacks(monkeypatch)
    chamados = []
    class Cota(Exception):
        status_code = 429
    def chamar(ep, system, user, schema=None):
        chamados.append(ep["model"])
        if ep["provider"] == "anthropic":
            raise Cota("sem cota")
        return '{"ok": 1}'
    monkeypatch.setattr(llm, "_chamar", chamar)
    assert llm._texto("s", "u") == '{"ok": 1}'
    assert llm._texto("s", "u2") == '{"ok": 1}'
    assert chamados == ["principal", "a,b", "a,b"]   # 2ª chamada pula o principal em cooldown


def test_fallback_todos_falham_cai_no_determinismo(monkeypatch):
    _fallbacks(monkeypatch)
    def chamar(ep, system, user, schema=None):
        raise RuntimeError("fora")
    monkeypatch.setattr(llm, "_chamar", chamar)
    assert llm.completar_json("x", "s", "u-todos-falham") is None


def test_openrouter_com_lista_de_modelos_vai_em_models(monkeypatch):
    openai = pytest.importorskip("openai")
    visto = {}
    class Falso:
        def __init__(self, **kw):
            self.chat = self
            self.completions = self
        def create(self, **kw):
            visto.update(kw)
            msg = type("M", (), {"content": "{}"})
            return type("R", (), {"choices": [type("C", (), {"message": msg})]})
    monkeypatch.setattr(openai, "OpenAI", Falso)
    llm._chamar({"provider": "openrouter", "model": "m1, m2", "api_key": "k", "base_url": ""}, "s", "u")
    assert visto["model"] == "m1" and visto["extra_body"]["models"] == ["m1", "m2"]


def test_serper_rotaciona_chaves(monkeypatch):
    import io, urllib.error
    from app import chaves
    chaves._ate.clear()
    monkeypatch.setattr(get_settings(), "serper_api_key", "ruim, boa")
    usadas = []
    def abrir(req, timeout):
        usadas.append(req.headers["X-api-key"])
        if req.headers["X-api-key"] == "ruim":
            raise urllib.error.HTTPError(req.full_url, 429, "cota", {}, None)
        return io.BytesIO(b'{"organic": []}')
    monkeypatch.setattr(chaves.urllib.request, "urlopen", abrir)
    assert chaves.post_serper("http://x", {}) == {"organic": []}
    assert chaves.post_serper("http://x", {}) == {"organic": []}
    assert usadas == ["ruim", "boa", "boa"]

def test_resposta_fora_do_schema_e_descartada(store, llm_falso):
    antes = llm.falhas
    llm_falso["proxima"] = '{"achados": "nenhum"}'
    assert llm.completar_json("x", "s", "u", revisores._Dicas) is None and llm.falhas == antes + 1
    llm_falso["proxima"] = '{"achados": [{"severidade": "sugestao", "descricao": "ok"}]}'
    assert llm.completar_json("x", "s", "u2", revisores._Dicas) == {
        "achados": [{"severidade": "sugestao", "descricao": "ok", "evidencias": []}]}


def test_provedor_que_recusa_o_schema_cai_no_pedido_sem_schema(monkeypatch):
    chamadas = []
    def texto(system, user, schema=None):
        chamadas.append(schema)
        if schema:
            raise type("Recusa", (Exception,), {"status_code": 400})()
        return '```json\n{"achados": []}\n```'
    monkeypatch.setattr(get_settings(), "llm_provider", "openai")
    monkeypatch.setattr(llm, "_texto", texto)
    assert llm.completar_json("x", "s", "u", revisores._Dicas) == {"achados": []}
    assert chamadas == [revisores._Dicas, None]


def test_schemas_servem_para_saida_estruturada_dos_dois_sdks():
    anthropic, openai_pyd = pytest.importorskip("anthropic"), pytest.importorskip("openai.lib._pydantic")
    from app import agente
    for modelo in (revisores._Dicas, agente._Justificativas):
        assert anthropic.transform_schema(modelo)["additionalProperties"] is False
        assert openai_pyd.to_strict_json_schema(modelo)["additionalProperties"] is False


def test_justificativa_do_llm_so_entra_com_todas_as_pecas(store, llm_falso):
    from app import agente
    from app.modelos import Build
    comps = [store.componentes["r5-7600"], store.componentes["rtx-4060-8g"]]
    llm_falso["proxima"] = json.dumps({"justificativas": [{"id": "r5-7600", "texto": "só uma"}]})
    parcial = agente._justificar(store, Build(id="b"), comps, set())
    assert parcial["r5-7600"] != "só uma" and set(parcial) == {"r5-7600", "rtx-4060-8g"}
    llm._cache.clear()
    llm_falso["proxima"] = json.dumps({"justificativas": [{"id": c.id, "texto": "novo"} for c in comps]})
    assert agente._justificar(store, Build(id="b"), comps, set()) == {"r5-7600": "novo", "rtx-4060-8g": "novo"}


def test_schema_chega_ao_endpoint_de_reserva(monkeypatch):
    _fallbacks(monkeypatch)
    vistos = []
    def chamar(ep, system, user, schema=None):
        vistos.append((ep["provider"], schema))
        if ep["provider"] == "anthropic":
            raise RuntimeError("fora")
        return "{}"
    monkeypatch.setattr(llm, "_chamar", chamar)
    llm._texto("s", "u", revisores._Dicas)
    assert vistos == [("anthropic", revisores._Dicas), ("openrouter", revisores._Dicas)]


def test_todos_os_endpoints_falhando_loga_erro(monkeypatch, caplog):
    _fallbacks(monkeypatch)
    def chamar(ep, system, user, schema=None):
        raise RuntimeError("fora")
    monkeypatch.setattr(llm, "_chamar", chamar)
    with caplog.at_level("ERROR", logger="app.llm"), pytest.raises(RuntimeError):
        llm._texto("s", "u")
    assert any("Todos os 2 endpoints" in r.message for r in caplog.records)

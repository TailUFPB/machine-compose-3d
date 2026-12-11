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


# Eventos das rotas: a ação real pela API gera o evento com as propriedades combinadas.

from conftest import BASE_OK  # noqa: E402

METAS = {"modo": "agente", "orcamento": 6000, "cep": "58000-000",
         "objetivos": {"jogos": ["cs2"], "resolucao": "1080p", "fps_alvo": 60}}


def _build(client, itens=BASE_OK):
    bid = client.post("/builds", json=METAS).json()["id"]
    if itens:
        client.post(f"/builds/{bid}/aplicar", json={"itens": [{"componente_id": i} for i in itens]})
    return bid


def test_distinct_id_vem_do_cabecalho(client, ph):
    client.post("/builds", json=METAS, headers={"X-Telemetria-Id": "pessoa-1"})
    nome, quem, props = ph.ultimo("build_criada")
    assert quem == "pessoa-1"
    assert props["modo"] == "agente" and props["orcamento"] == 6000 and props["jogos"] == ["cs2"]
    assert props["resolucao"] == "1080p" and props["fps_alvo"] == 60 and props["build_id"]
    assert "cep" not in props and props["informou_cep"] is True


def test_sem_cabecalho_e_anonimo(client, ph):
    client.post("/builds", json=METAS)
    assert ph.ultimo("build_criada")[1] == "anonimo"


def test_agente_e_aplicar(client, ph):
    bid = _build(client, itens=[])
    client.post(f"/builds/{bid}/agente")
    p = ph.ultimo("agente_concluido")[2]
    assert {"build_id", "convergiu", "tentativas", "custo_estimado", "perfil", "duracao_ms", "qtd_avisos"} <= p.keys()
    client.post(f"/builds/{bid}/aplicar", json={"proposta": True})
    p = ph.ultimo("proposta_aplicada")[2]
    assert p["origem"] == "proposta" and p["qtd_itens"] > 0


def test_troca_ignorar_importar(client, ph):
    bid = _build(client)
    client.post(f"/builds/{bid}/trocar", json={"de": "rtx-4060-8g", "para": "rx-7600"})
    p = ph.ultimo("peca_trocada")[2]
    assert (p["tipo"], p["de"], p["para"]) == ("gpu", "rtx-4060-8g", "rx-7600")

    b = client.post("/builds", json=METAS).json()
    client.post(f"/builds/{b['id']}/itens", json={"componente_id": "r5-7600"})
    achado = client.get(f"/builds/{b['id']}").json()["achados"][0]
    client.post(f"/builds/{b['id']}/achados/{achado['id']}/ignorar")
    p = ph.ultimo("achado_ignorado")[2]
    assert p["agente"] == achado["agente"] and p["severidade"] == achado["severidade"]

    client.post(f"/builds/{bid}/importar", json={"texto": "Ryzen 5 7600\nPeça que não existe 9000"})
    p = ph.ultimo("importacao_feita")[2]
    assert p["reconhecidos"] >= 1 and p["nao_reconhecidos"] >= 1


def test_exportar_compartilhar_alerta_oferta(client, ph):
    bid = _build(client)
    client.post(f"/builds/{bid}/exportar", json={})
    p = ph.ultimo("build_exportada")[2]
    assert p["override"] is False and p["qtd_bloqueantes"] == 0

    client.post(f"/builds/{bid}/compartilhar")
    assert ph.ultimo("build_compartilhada")[2]["build_id"] == bid

    client.post("/alertas", json={"componente_id": "rtx-4060-8g", "preco_alvo": 1500})
    p = ph.ultimo("alerta_criado")[2]
    assert p == {"componente_id": "rtx-4060-8g", "preco_alvo": 1500}

    oferta = client.get(f"/builds/{bid}/precos").json()[0]["ofertas"][0]
    cid = client.get(f"/builds/{bid}").json()["itens"][0]["componente_id"]
    client.get("/ofertas/ir", params={"componente_id": cid, "loja": oferta["loja"], "url": oferta["url"], "tid": "pessoa-3"},
               follow_redirects=False)
    _, quem, p = ph.ultimo("oferta_clicada")
    assert quem == "pessoa-3"
    assert p["componente_id"] == cid and p["loja"] == oferta["loja"] and p["preco"] == oferta["preco"] and p["tipo"]


def test_previa_nao_envia_nada(client, ph):
    bid = _build(client)
    antes = len(ph.eventos)
    client.post(f"/builds/{bid}/cena/previa", json={"de": "rtx-4060-8g", "para": "rx-7600"})
    assert len(ph.eventos) == antes and ph.erros == []


# Erros: exceção não tratada nas rotas e falhas dos serviços externos.

from fastapi.testclient import TestClient  # noqa: E402

from app import chaves, llm, precos  # noqa: E402
from app.main import app  # noqa: E402
from app.store import get_store  # noqa: E402


def test_excecao_na_rota_vira_erro_e_500(store, ph, monkeypatch):
    def quebra(*a, **k):
        raise ValueError("bug")
    monkeypatch.setattr(precos, "pesquisar", quebra)
    app.dependency_overrides[get_store] = lambda: store
    try:
        cliente = TestClient(app, raise_server_exceptions=False)
        bid = _build(cliente)
        r = cliente.get(f"/builds/{bid}/precos", params={"tid": "pessoa-2"})   # sem cabeçalho: vale o ?tid=
    finally:
        app.dependency_overrides.clear()
    assert r.status_code == 500
    exc, quem, props = ph.erros[-1]
    assert isinstance(exc, ValueError) and quem == "pessoa-2"
    assert props["rota"] == "/builds/{build_id}/precos" and props["metodo"] == "GET" and props["build_id"] == bid


def test_erro_4xx_nao_vira_erro(client, ph):
    assert client.get("/builds/nao-existe").status_code == 404
    assert ph.erros == []


def test_falha_do_serper_vira_erro(ph, monkeypatch):
    def fora(*a, **k):
        raise TimeoutError("serper fora")
    monkeypatch.setattr(chaves, "post_serper", fora)
    assert precos._postar_serper("http://x", {}, "rtx-4060-8g") is None
    exc, _, props = ph.erros[-1]
    assert isinstance(exc, TimeoutError) and props == {"servico": "serper", "contexto": "rtx-4060-8g"}


def test_todos_os_llm_falhando_vira_erro(ph, monkeypatch):
    chaves._ate.clear()
    monkeypatch.setattr(get_settings(), "llm_provider", "openai")
    monkeypatch.setattr(get_settings(), "llm_fallbacks", '[{"provider": "openai", "model": "m2", "api_key": "k2"}]')
    def chamar(ep, system, user, schema=None):
        raise RuntimeError("fora")
    monkeypatch.setattr(llm, "_chamar", chamar)
    assert llm.completar_json("x", "s", "u-telemetria") is None
    llm_erros = [e for e in ph.erros if e[2].get("servico") == "llm"]
    assert len(llm_erros) == 1 and llm_erros[0][2]["endpoints"] == 2


def test_cota_do_serper_avisa_uma_vez_ao_passar_de_90_por_cento(store, ph, monkeypatch, tmp_path):
    monkeypatch.setattr(precos, "CACHE_DISCO", tmp_path / "precos.json")
    monkeypatch.setattr(get_settings(), "serper_limite_diario", 20)
    for _ in range(20):
        precos._registrar_consumo(store)
    avisos = [e for e in ph.eventos if e[0] == "cota_serper_baixa"]
    assert len(avisos) == 1 and avisos[0][2] == {"usados": 18, "limite": 20}

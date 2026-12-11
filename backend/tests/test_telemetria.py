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
    client.get("/ofertas/ir", params={"componente_id": cid, "loja": oferta["loja"], "url": oferta["url"]}, follow_redirects=False)
    p = ph.ultimo("oferta_clicada")[2]
    assert p["componente_id"] == cid and p["loja"] == oferta["loja"] and p["preco"] == oferta["preco"] and p["tipo"]


def test_previa_nao_envia_nada(client, ph):
    bid = _build(client)
    antes = len(ph.eventos)
    client.post(f"/builds/{bid}/cena/previa", json={"de": "rtx-4060-8g", "para": "rx-7600"})
    assert len(ph.eventos) == antes and ph.erros == []

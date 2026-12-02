from app.compat import revisores
from conftest import itens


def rev(store, *ids):   # ("id", n) = n unidades
    return revisores.revisar(store, [x for i in ids for x in (itens(i) if isinstance(i, str) else itens(i[0], quantidade=i[1]))])


def por(achados, prefixo):
    return [a for a in achados if a.id.startswith(prefixo)]


def test_bios_sem_flashback_bloqueia_com_flashback_alerta(store):
    a = por(rev(store, "r7-9800x3d", "mb-a620m-hdv"), "plataforma:bios")[0]
    assert a.severidade == "bloqueante" and a.agente == "plataforma"
    novo = store.componentes[a.correcao_sugerida.para_id].specs
    assert novo["bios_nivel"] >= 3 or novo["bios_flashback"]
    assert por(rev(store, "r7-9800x3d", "mb-b650-gx-ax"), "plataforma:bios")[0].severidade == "atencao"
    assert not por(rev(store, "r5-7600", "mb-b650m-a"), "plataforma:bios")


def test_chipset_a620_e_qvl(store):
    assert por(rev(store, "r7-7800x3d", "mb-a620m-hdv"), "plataforma:chipset")
    q = por(rev(store, "r5-7600", "mb-b650-gx-ax", "ram-veng-d5-32"), "plataforma:qvl")[0]
    assert q.severidade == "sugestao" and store.componentes[q.correcao_sugerida.para_id].id in store.componentes["mb-b650-gx-ax"].specs["qvl_memoria"]
    assert not por(rev(store, "r5-7600", "mb-a620m-hdv", "ram-veng-d5-32"), "plataforma:qvl")   # QVL não lida: nada a afirmar


def test_ram_alta_sob_cooler(store):
    assert por(rev(store, "ram-veng-d5-32", "clr-nhd15"), "espaco:ram_cooler")[0].severidade == "bloqueante"
    a = por(rev(store, "ram-veng-d5-32", "clr-pa120se"), "espaco:ram_cooler")[0]
    assert a.severidade == "atencao" and a.fisico


def test_radiador_frontal_x_gpu(store):
    a = por(rev(store, "clr-lf3-360", "rtx-4080s", "case-h5-flow"), "espaco:radiador_gpu")[0]
    assert a.severidade == "atencao" and set(a.itens_envolvidos) == {"clr-lf3-360", "rtx-4080s", "case-h5-flow"}


def test_conectores_e_picos(store):
    assert por(rev(store, "rtx-4070s", "psu-core2-750"), "eletrico:adaptador")[0].severidade == "atencao"
    assert por(rev(store, "rtx-4080s", "psu-cx650"), "eletrico:conector")[0].severidade == "bloqueante"
    assert por(rev(store, "rx-9070xt", "psu-a750gl"), "eletrico:conector")[0].severidade == "bloqueante"
    assert por(rev(store, "rx-7800xt", "psu-cx650"), "eletrico:qualidade")
    assert por(rev(store, "rx-9070xt", "r7-9800x3d", "psu-core2-750"), "eletrico:pico")
    assert not por(rev(store, "rtx-4070s", "psu-rm850e"), "eletrico:")


def test_armazenamento_slots_m2(store):
    a = por(rev(store, "mb-a620m-hdv", "ssd-nv3-1t", "ssd-sn770-1t", "ssd-990pro-2t"), "armazenamento:m2_slots")[0]
    assert a.severidade == "bloqueante" and a.agente == "armazenamento"
    assert not por(rev(store, "mb-b650m-a", "ssd-nv3-1t", "ssd-sn770-1t"), "armazenamento:m2_slots")
    assert por(rev(store, "mb-b550-aorus", "ssd-nv3-1t", "ssd-sn770-1t"), "armazenamento:m2_geracao")   # 2º slot é PCIe 3.0
    assert por(rev(store, "mb-b650i-strix", ("ssd-mx500-1t", 3)), "armazenamento:sata_portas")          # a ITX tem 2 portas
    assert not por(rev(store, "mb-b650-gx-ax", "ssd-nv3-1t"), "armazenamento:")


def test_armazenamento_lanes_e_portas_sata(store):
    mb = store.componentes["mb-b650-gx-ax"]
    mb.specs.update(sata_portas=4, m2_slots=3, m2=[   # ficha de teste: o 2º slot desliga 2 SATA, o 3º corta o x16
        {"nome": "M2_1", "geracao": 4, "ao_usar": []},
        {"nome": "M2_2", "geracao": 3, "ao_usar": [{"tipo": "sata", "alvo": "SATA 5-6", "efeito": "desativa", "portas": 2}]},
        {"nome": "M2_3", "geracao": 4, "ao_usar": [{"tipo": "gpu", "alvo": "PCIEX16", "efeito": "x8"},
                                                    {"tipo": "sata", "alvo": "SATA 1-4", "efeito": "desativa", "portas": 4, "so_m2_sata": True}]}])
    store.componentes["ssd-990pro-2t"].specs["geracao"] = 4
    store.componentes["ssd-nv3-1t"].specs["geracao"] = 4
    um = rev(store, "mb-b650-gx-ax", "ssd-990pro-2t", "rtx-4060-8g", ("ssd-mx500-1t", 3))
    assert not por(um, "armazenamento:m2_") and not por(um, "armazenamento:sata_portas")   # só M2_1: nada dividido
    dois = rev(store, "mb-b650-gx-ax", "ssd-990pro-2t", "ssd-nv3-1t", "rtx-4060-8g", ("ssd-mx500-1t", 3))
    a = por(dois, "armazenamento:m2_desativa_sata")[0]
    assert a.severidade == "atencao" and "M2_2 desliga SATA 5-6" in a.descricao and "sobram 2" in a.descricao
    assert "PCIe 3.0" in por(dois, "armazenamento:m2_geracao")[0].descricao   # um dos SSDs Gen4 cai no slot Gen3
    assert not por(dois, "armazenamento:m2_reduz_gpu")
    tres = rev(store, "mb-b650-gx-ax", "ssd-990pro-2t", "ssd-nv3-1t", "ssd-sn770-1t", "rtx-4060-8g")
    assert "x8" in por(tres, "armazenamento:m2_reduz_gpu")[0].descricao
    assert not por(tres, "armazenamento:m2_desativa_sata")   # sem disco SATA, perder porta não é problema
    assert not por(rev(store, "mb-b650-gx-ax", "ssd-990pro-2t", "ssd-nv3-1t", "ssd-sn770-1t"), "armazenamento:m2_reduz_gpu")
    assert por(rev(store, "mb-b650-gx-ax", ("ssd-mx500-1t", 5)), "armazenamento:sata_portas")[0].severidade == "bloqueante"


def test_termico_cooler_contra_pico_da_cpu(store):
    a = por(rev(store, "i7-14700kf", "clr-ak400"), "termico:cooler_fraco")[0]
    assert store.componentes[a.correcao_sugerida.para_id].specs["tdp_suportado"] >= 253
    assert por(rev(store, "i5-13400f"), "termico:cooler_box")[0].correcao_sugerida.acao == "adicionar"
    assert not por(rev(store, "r5-7600", "clr-ak400"), "termico:")


def test_gargalo_usa_os_objetivos_da_build(store):
    from app.modelos import Objetivos
    par = itens("r5-5500", "rtx-4080s", "mb-b550m-vdh")
    a = por(revisores.revisar(store, par, objetivos=Objetivos(resolucao="1080p")), "gargalo:cpu")[0]
    nova = store.componentes[a.correcao_sugerida.para_id]
    assert a.severidade == "atencao" and nova.specs["socket"] == "AM4" and nova.specs["indice"] > 60
    assert not por(revisores.revisar(store, par, objetivos=Objetivos(resolucao="1440p")), "gargalo:cpu+")
    sobra = por(rev(store, "r7-9800x3d", "rtx-3050-6g"), "gargalo:cpu_sobra")[0]
    assert sobra.severidade == "sugestao" and store.componentes[sobra.correcao_sugerida.para_id].specs["socket"] == "AM5"

"""Pruebas de la simulación comparativa (Req. 7)."""
import pytest

from backend.app.metricas import consultar_metricas
from backend.app.patio import ConfigPatio
from backend.app.simulador import comparar, generar_contenedores, mejora_pct, simular

pytestmark = pytest.mark.synthetic_data
CONFIG = ConfigPatio(bloques=["A"], bahias=4, filas=4, altura_maxima=4)


def test_generador_marca_datos_sinteticos_y_codigos_unicos():
    conts = generar_contenedores(200, semilla=5)
    assert all(c.origen_datos == "DATOS_SINTETICOS" for c in conts)
    assert len({c.codigo for c in conts}) == 200


def test_simulacion_conserva_contenedores():
    conts = generar_contenedores(60, semilla=1)
    for est in ("optimizador", "tradicional", "nivelada"):
        r = simular(est, conts, CONFIG, sigma_horas=12, semilla=1)
        assert r["recuperados"] + r["rechazados"] == 60
        assert r["tiempo_promedio_min"] > 0


def test_mejora_pct():
    assert mejora_pct(200, 50) == 75.0
    assert mejora_pct(0, 0) == 0.0


def test_comparar_registra_metricas_y_optimizador_reduce_remociones():
    r = comparar(60, semillas=[1, 2], sigma_horas=6, config=CONFIG)
    assert r["remociones_optimizador"] < r["remociones_tradicional"]
    assert r["mejora_remociones_pct"] > 0
    nombres = {f["metrica"] for f in consultar_metricas()}
    assert {"sim_mejora_remociones_pct", "sim_mejora_tiempo_pct"} <= nombres
    assert all("DATOS_SINTETICOS" in f["condiciones"] for f in consultar_metricas())

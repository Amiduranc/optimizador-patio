"""Pruebas del optimizador de ubicación (Req. 6)."""
import time
from datetime import timedelta

import pytest

from backend.app.optimizador import sugerir_ubicacion
from backend.app.patio import ConfigPatio, ErrorPatio, Patio, Ubicacion
from backend.app.simulador import crear_patio_demo, generar_contenedores

pytestmark = pytest.mark.synthetic_data


def patio_con(config, colocaciones):
    """colocaciones: lista de (bahia, fila, dias_hasta_salida)."""
    p = Patio(config)
    conts = generar_contenedores(len(colocaciones), semilla=3)
    base = conts[0].fecha_entrada
    for c, (bahia, fila, dias) in zip(conts, colocaciones):
        c = c.model_copy(update={"fecha_entrada": base, "fecha_salida_estimada": base + timedelta(days=dias)})
        p.registrar(c)
        nivel = len(p.pila(("A", bahia, fila))) + 1
        p.colocar(c.codigo, Ubicacion(bloque="A", bahia=bahia, fila=fila, nivel=nivel))
    return p, base


def test_no_apila_sobre_quien_sale_antes():
    # Pila (1,1) sale en 2 días; pila (2,1) sale en 10 días; no hay pilas vacías.
    p, base = patio_con(ConfigPatio(bloques=["A"], bahias=2, filas=1, altura_maxima=3),
                        [(1, 1, 2), (2, 1, 10)])
    s = sugerir_ubicacion(p, base + timedelta(days=5))
    assert (s.ubicacion.bahia, s.ubicacion.nivel) == (2, 2) and s.bloqueos == 0
    assert 0 <= s.score_optimizacion <= 100 and "no bloquea" in s.razonamiento


def test_prefiere_pila_vacia_antes_que_bloquear():
    p, base = patio_con(ConfigPatio(bloques=["A"], bahias=2, filas=1, altura_maxima=3), [(1, 1, 1)])
    s = sugerir_ubicacion(p, base + timedelta(days=9))
    assert s.ubicacion == Ubicacion(bloque="A", bahia=2, fila=1, nivel=1)


def test_respeta_altura_y_capacidad_por_bahia():
    p, base = patio_con(ConfigPatio(bloques=["A"], bahias=2, filas=2, altura_maxima=2, capacidad_bahia=1),
                        [(1, 1, 9)])
    s = sugerir_ubicacion(p, base + timedelta(days=1))
    assert s.ubicacion.bahia == 2  # bahía 1 ya alcanzó su capacidad de 1
    p2, base2 = patio_con(ConfigPatio(bloques=["A"], bahias=1, filas=1, altura_maxima=2), [(1, 1, 9), (1, 1, 9)])
    with pytest.raises(ErrorPatio, match="Patio lleno"):
        sugerir_ubicacion(p2, base2 + timedelta(days=1))


def test_responde_en_menos_de_5_segundos():
    p = crear_patio_demo(n=300, config=ConfigPatio(bloques=["A", "B"], bahias=20, filas=6, altura_maxima=5))
    t0 = time.perf_counter()
    sugerir_ubicacion(p, generar_contenedores(1, semilla=99)[0].fecha_salida_estimada)
    assert time.perf_counter() - t0 < 5

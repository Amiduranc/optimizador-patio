"""Pruebas del Gate: entrada y salida (Req. 8)."""
from datetime import timedelta

import pytest
from hypothesis import given
from hypothesis import strategies as st

from backend.app.gate import ErrorDuplicado, ErrorNoEncontrado, Gate, desviacion_dias
from backend.app.metricas import consultar_metricas
from backend.app.patio import ConfigPatio, Contenedor, ErrorPatio, Patio
from backend.app.simulador import INICIO_SIMULACION, generar_contenedores

pytestmark = pytest.mark.synthetic_data


@pytest.fixture
def gate():
    return Gate(Patio(ConfigPatio(bloques=["A"], bahias=2, filas=1, altura_maxima=2)))


def test_entrada_ubica_y_salida_calcula_desviacion(gate):
    c = generar_contenedores(1)[0]
    r = gate.registrar_entrada(c, operador_gate_id=3)
    assert r["exitoso"] and gate.patio.posiciones[c.codigo] == r["ubicacion_sugerida"]
    real = c.fecha_salida_estimada + timedelta(days=1.5)
    s = gate.registrar_salida(c.codigo, operador_gate_id=3, fecha_salida_real=real)
    assert s["desviacion_dias"] == 1.5 and c.codigo not in gate.patio.contenedores
    assert [f["metrica"] for f in consultar_metricas()] == ["gate_entrada", "gate_salida_desviacion_dias"]


def test_rechaza_duplicado_y_salida_inexistente(gate):
    c = generar_contenedores(1)[0]
    gate.registrar_entrada(c, 1)
    with pytest.raises(ErrorDuplicado):
        gate.registrar_entrada(c, 1)
    with pytest.raises(ErrorNoEncontrado):
        gate.registrar_salida("CSQU3054383", 1)


def test_rechaza_codigo_iso_invalido():
    with pytest.raises(ValueError, match="Dígito de control"):
        Contenedor(codigo="CSQU3054384", fecha_entrada=INICIO_SIMULACION,
                   fecha_salida_estimada=INICIO_SIMULACION + timedelta(days=1))


def test_salida_bloqueada_si_tiene_carga_encima():
    gate = Gate(Patio(ConfigPatio(bloques=["A"], bahias=1, filas=1, altura_maxima=2)))
    c1, c2 = generar_contenedores(2)
    gate.registrar_entrada(c1, 1)
    gate.registrar_entrada(c2, 1)
    abajo = gate.patio.pila(("A", 1, 1))[0]
    with pytest.raises(ErrorPatio, match="encima"):
        gate.registrar_salida(abajo, 1, fecha_salida_real=INICIO_SIMULACION + timedelta(days=20))


@given(st.floats(min_value=-30, max_value=30, allow_nan=False))
def test_propiedad_desviacion(dias):
    estimada = INICIO_SIMULACION
    assert desviacion_dias(estimada + timedelta(days=dias), estimada) == pytest.approx(dias, abs=1e-6)

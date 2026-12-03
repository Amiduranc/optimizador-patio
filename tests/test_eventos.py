"""Pruebas del ciclo Tomar–Dejar (Req. 3)."""
import pytest

from backend.app.eventos import CicloGrua
from backend.app.metricas import consultar_metricas
from backend.app.patio import ConfigPatio, ErrorPatio, Patio, Ubicacion
from backend.app.simulador import generar_contenedores

pytestmark = pytest.mark.synthetic_data


def ub(bahia, fila, nivel, bloque="A"):
    return Ubicacion(bloque=bloque, bahia=bahia, fila=fila, nivel=nivel)


@pytest.fixture
def ciclo():
    patio = Patio(ConfigPatio(bloques=["A"], bahias=2, filas=2, altura_maxima=3))
    c1, c2 = generar_contenedores(2)
    for c in (c1, c2):
        patio.registrar(c)
    patio.colocar(c1.codigo, ub(1, 1, 1))
    patio.colocar(c2.codigo, ub(1, 1, 2))
    return CicloGrua(patio)


def test_tomar_y_dejar_actualiza_gemelo_y_mide_latencia(ciclo):
    arriba = ciclo.patio.contenedor_en(ub(1, 1, 2))
    ev = ciclo.tomar(ub(1, 1, 2), operador_id=7)
    assert ev.codigo == arriba and ciclo.patio.contenedor_en(ub(1, 1, 2)) is None
    assert ciclo.patio.en_grua == {arriba: 7}
    ev2 = ciclo.dejar(ub(2, 1, 1), operador_id=7)
    assert ciclo.patio.posiciones[arriba] == ub(2, 1, 1) and not ciclo.patio.en_grua
    assert ev.duracion_ms < 500 and ev2.duracion_ms < 500  # Req. 3.3-3.4
    filas = consultar_metricas()
    assert [f["metrica"] for f in filas] == ["ciclo_tomar_ms", "ciclo_dejar_ms"]
    assert "operador_id=7" in filas[0]["condiciones"]


def test_rechaza_tomar_de_ubicacion_vacia(ciclo):
    with pytest.raises(ErrorPatio, match="vacía"):
        ciclo.tomar(ub(2, 2, 1), operador_id=1)


def test_rechaza_tomar_con_contenedores_encima(ciclo):
    with pytest.raises(ErrorPatio, match="encima"):
        ciclo.tomar(ub(1, 1, 1), operador_id=1)


def test_rechaza_dejar_en_ubicacion_ocupada(ciclo):
    ciclo.tomar(ub(1, 1, 2), operador_id=1)
    with pytest.raises(ErrorPatio, match="ocupada"):
        ciclo.dejar(ub(1, 1, 1), operador_id=1)
    assert ciclo.patio.en_grua  # el contenedor sigue en la grúa


def test_rechaza_dejar_flotante_y_sobre_altura(ciclo):
    ciclo.tomar(ub(1, 1, 2), operador_id=1)
    with pytest.raises(ErrorPatio, match="siguiente nivel libre"):
        ciclo.dejar(ub(2, 2, 2), operador_id=1)
    with pytest.raises(ErrorPatio, match="altura máxima"):
        ciclo.dejar(ub(1, 1, 4), operador_id=1)


def test_rechaza_codigo_ocr_que_no_coincide(ciclo):
    with pytest.raises(ErrorPatio, match="no coincide"):
        ciclo.tomar(ub(1, 1, 2), operador_id=1, codigo="CSQU3054383")


def test_rechaza_dejar_sin_contenedor_en_grua(ciclo):
    with pytest.raises(ErrorPatio, match="no sostiene"):
        ciclo.dejar(ub(2, 1, 1), operador_id=3)

"""Nomenclatura DERCAS y geometría del layout v2."""
import pytest
from hypothesis import given, strategies as st

from backend.app import dercas
from backend.app.patio import ErrorPatio, Ubicacion

pytestmark = pytest.mark.synthetic_data
LETRAS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"


@given(st.text(LETRAS, min_size=2, max_size=2), st.integers(1, 99), st.sampled_from(LETRAS), st.integers(1, 9))
def test_round_trip_posicion(bloque, fila, columna, nivel):
    codigo = dercas.formatear_posicion(bloque, fila, columna, nivel)
    p = dercas.parsear_posicion(codigo)
    assert (p.bloque, p.fila, p.columna, p.nivel) == (bloque, fila, columna, nivel)
    assert p.codigo == codigo and dercas.ruma_de(codigo) == p.ruma


@given(st.text(LETRAS, min_size=2, max_size=2), st.integers(1, 99), st.sampled_from(LETRAS), st.integers(1, 9))
def test_round_trip_puente_con_el_laboratorio(bloque, fila, columna, nivel):
    codigo = dercas.formatear_posicion(bloque, fila, columna, nivel)
    assert dercas.desde_ubicacion(dercas.a_ubicacion(codigo)) == codigo


def test_puente_ejemplo():
    assert dercas.a_ubicacion("PA02C.2") == Ubicacion(bloque="PA", bahia=2, fila=3, nivel=2)
    with pytest.raises(ErrorPatio):
        dercas.desde_ubicacion(Ubicacion(bloque="A", bahia=1, fila=1, nivel=1))   # bloque de una letra


@pytest.mark.parametrize("malo", ["", "PA2C.2", "pa02c", "PA02C.", "P102C.2", "PA02C.12", None])
def test_posicion_invalida(malo):
    with pytest.raises(ErrorPatio):
        dercas.parsear_posicion(malo)


def test_trazado_de_la_semilla(semilla):
    dep = semilla["deposito"]
    t = dercas.Trazado(dep)
    assert dercas.capacidad(dep) == sum(b["filas"] * len(b["columnas"]) * b["niveles_max"] for b in dep["bloques"])
    assert len(t.rumas()) == sum(b["filas"] * len(b["columnas"]) for b in dep["bloques"])
    for b in dep["bloques"]:
        x0, z0, w, d = t.ext[b["codigo"]]
        calle = t.calle[b["codigo"]]
        assert calle["FRENTE"] < z0 and calle["FONDO"] > z0 + d      # las calles quedan fuera del bloque
    assert t.transversales == sorted(t.transversales) and len(t.transversales) >= 2
    # delante(): lo que hay entre la calle y la ruma
    assert t.delante("PA01C", "FRENTE") == ["PA01A", "PA01B"]
    assert t.delante("PA01F", "FONDO") == ["PA01H", "PA01G"]
    # distancia por calles: simétrica y nunca menor que la separación en x
    a, b = t.acceso("PA01A", "FRENTE"), t.acceso("PD05H", "FONDO")
    assert t.distancia(a, b) == pytest.approx(t.distancia(b, a))
    assert t.distancia(a, b) >= abs(a[0] - b[0])
    ruta = t.ruta(a, b)
    assert ruta[0] == a and ruta[-1] == b

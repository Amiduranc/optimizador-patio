"""Utilidades deterministas: mismo azar y mismo redondeo que los motores JavaScript."""
import pytest

from backend.app.utiles import a_fijo, azar, fnv1a, hhmm, hhmmss, minutos, redondear
from tests.paridad import referencia

pytestmark = pytest.mark.synthetic_data


def test_azar_coincide_con_javascript():
    for clave, esperado in referencia()["azar"]:
        assert azar(clave) == pytest.approx(esperado, abs=1e-15), clave


def test_azar_es_determinista_y_esta_en_rango():
    valores = [azar(f"clave-{i}") for i in range(500)]
    assert valores == [azar(f"clave-{i}") for i in range(500)]
    assert all(0 <= v < 1 for v in valores)
    assert 0.4 < sum(valores) / len(valores) < 0.6


def test_fnv1a_vector_conocido():
    assert fnv1a("") == 0x811C9DC5
    assert fnv1a("a") == 0xE40C292C


def test_redondear_mitad_hacia_arriba():
    assert redondear(2.5) == 3.0          # round() daría 2
    assert redondear(0.125, 2) == 0.13
    assert redondear(14.524, 2) == 14.52


def test_a_fijo_como_toFixed():
    assert a_fijo(40.5, 0) == "41"        # f"{40.5:.0f}" daría '40'
    assert a_fijo(0.25, 1) == "0.3"
    assert a_fijo(100.0, 1) == "100.0"


def test_horas():
    assert minutos("07:30") == 450
    assert hhmm(903.4) == "15:03"
    assert hhmmss(450.5) == "07:30:30"

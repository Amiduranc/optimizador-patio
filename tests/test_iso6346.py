"""Pruebas de ISO 6346: dígito de control, parser, formateo y round-trip (Req. 1-2)."""
import pytest
from hypothesis import given
from hypothesis import strategies as st

from backend.app.iso6346 import (ErrorISO6346, calcular_digito_control, completar_codigo,
                                 es_valido, formatear, formatear_legible, parsear)

# Códigos reales de ejemplo publicados con su dígito de control.
CODIGOS_CONOCIDOS = ["CSQU3054383", "MSKU9070323", "TOLU4734787"]


@pytest.mark.parametrize("codigo", CODIGOS_CONOCIDOS)
def test_digito_control_conocido(codigo):
    assert calcular_digito_control(codigo[:10]) == int(codigo[10])


def test_resto_10_se_convierte_en_0():
    # Se busca una base cuyo resto módulo 11 sea 10 y se verifica que el dígito sea 0.
    for n in range(100000):
        base = f"ABCU{n:06d}"
        suma = sum((int(c) if c.isdigit() else {"A": 10, "B": 12, "C": 13, "U": 32}[c]) * 2**i
                   for i, c in enumerate(base))
        if suma % 11 == 10:
            assert calcular_digito_control(base) == 0
            return
    pytest.fail("no se encontró base con resto 10")


def test_parsear_extrae_partes_y_normaliza():
    c = parsear("csqu 305438-3")
    assert (c.codigo_propietario, c.categoria_equipo, c.numero_serie, c.digito_control) == \
        ("CSQ", "U", "305438", "3")
    assert formatear(c) == "CSQU3054383"
    assert formatear_legible(c) == "CSQU 305438 3"


@pytest.mark.parametrize("texto, fragmento", [
    ("CSQU305438", "11 caracteres"),
    ("CSQU3054384", "Dígito de control inválido"),
    ("CSQX3054383", "Categoría"),
    ("CS1U3054383", "propietario"),
    ("CSQU30543A3", "serie"),
])
def test_rechazo_descriptivo(texto, fragmento):
    with pytest.raises(ErrorISO6346, match=fragmento):
        parsear(texto)


codigos_validos = st.builds(
    completar_codigo,
    st.text(alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ", min_size=3, max_size=3),
    st.sampled_from("UJZ"),
    st.text(alphabet="0123456789", min_size=6, max_size=6),
)


@pytest.mark.synthetic_data
@given(codigos_validos)
def test_round_trip_parsear_formatear(codigo):
    """Propiedad: parsear -> formatear -> parsear produce un objeto equivalente."""
    primero = parsear(codigo)
    assert formatear(primero) == codigo
    assert parsear(formatear(primero)) == primero


@pytest.mark.synthetic_data
@given(codigos_validos, st.integers(min_value=1, max_value=9))
def test_digito_alterado_se_rechaza(codigo, delta):
    alterado = codigo[:10] + str((int(codigo[10]) + delta) % 10)
    assert not es_valido(alterado)

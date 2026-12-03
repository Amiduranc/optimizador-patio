"""Pruebas del gemelo digital: riesgo de remoción y serialización round-trip (Req. 4-5)."""
import json

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from backend.app.patio import ConfigPatio, ErrorPatio, Patio, Ubicacion, nivel_riesgo
from backend.app.simulador import generar_contenedores, primera_libre

pytestmark = pytest.mark.synthetic_data
CONFIG = ConfigPatio(bloques=["A", "B"], bahias=3, filas=2, altura_maxima=4)
POOL = generar_contenedores(40, semilla=11)


def test_niveles_de_riesgo():
    assert [nivel_riesgo(n) for n in (0, 1, 2, 3, 4)] == ["bajo", "medio", "medio", "alto", "alto"]


def test_estado_marca_riesgo_alto_con_mas_de_2_encima():
    p = Patio(ConfigPatio(bloques=["A"], bahias=1, filas=1, altura_maxima=4))
    for c in POOL[:4]:
        p.registrar(c)
        p.colocar(c.codigo, primera_libre(p))
    slots = {s["nivel"]: s for s in p.estado()["contenedores"]}
    assert slots[1]["encima"] == 3 and slots[1]["riesgo"] == "alto"
    assert slots[4]["riesgo"] == "bajo"
    assert p.estado()["origen_datos"] == "DATOS_SINTETICOS"


@st.composite
def patios(draw):
    """Estados válidos: se colocan contenedores en pilas al azar y algunos quedan en grúa."""
    p = Patio(CONFIG)
    n = draw(st.integers(0, 20))
    for c in POOL[:n]:
        libres = [u for u in (p.ubicacion_libre_de_pila(k) for k in p.iterar_pilas()) if u]
        p.registrar(c)
        if draw(st.booleans()) and len(p.en_grua) < 3:
            p.en_grua[c.codigo] = draw(st.integers(1, 99))
        else:
            p.colocar(c.codigo, draw(st.sampled_from(libres)))
    return p


@settings(max_examples=60, deadline=None)
@given(patios())
def test_round_trip_serializacion(patio):
    """Propiedad: deserializar(serializar(x)) es equivalente y vuelve a serializar igual."""
    texto = patio.serializar()
    datos = json.loads(texto)
    assert {"timestamp_serializacion", "version_sistema", "checksum"} <= datos.keys()
    copia = Patio.deserializar(texto)
    assert copia.equivale_a(patio)
    assert Patio.deserializar(copia.serializar()).equivale_a(patio)


def test_checksum_detecta_alteracion():
    p = Patio(CONFIG)
    p.registrar(POOL[0])
    p.colocar(POOL[0].codigo, Ubicacion(bloque="A", bahia=1, fila=1, nivel=1))
    datos = json.loads(p.serializar())
    datos["pilas"] = {"B|1|1": datos["pilas"].pop("A|1|1")}
    with pytest.raises(ErrorPatio, match="Checksum"):
        Patio.deserializar(json.dumps(datos))

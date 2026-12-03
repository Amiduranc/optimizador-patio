"""Reportes y KPI (E5): paridad con JavaScript y coherencia de los 14 indicadores."""
import pytest

from backend.app import kpis
from tests.paridad import diferencias, referencia

pytestmark = pytest.mark.synthetic_data


def test_paridad_con_javascript(turno):
    assert not diferencias(turno["kpis"], referencia()["kpis"], limite=20)


def test_catorce_indicadores_con_semaforo(turno):
    ind = turno["kpis"]["indicadores"]
    assert [i["clave"] for i in ind] == [d[0] for d in kpis.DEF] and len(ind) == 14
    for i in ind:
        assert i["semaforo"] in {"verde", "amarillo", "rojo", "info"}
        assert i["semaforo"] == kpis.semaforo(i["sentido"], i["verde"], i["amarillo"], i["valor"])
        if i["serie"]:
            assert len(i["serie"]) == 30 and i["serie"][-1] == {"fecha": kpis.FECHA, "v": i["valor"]}


@pytest.mark.parametrize("sentido, v, esperado", [
    ("max", 99.0, "verde"), ("max", 96.0, "amarillo"), ("max", 90.0, "rojo"),
    ("min", 2.0, "verde"), ("min", 3.5, "amarillo"), ("min", 9.0, "rojo"), ("info", 5, "info"), ("max", None, "info")])
def test_semaforo(sentido, v, esperado):
    verde, amarillo = (98.0, 95.0) if sentido == "max" else (3.0, 4.0)
    assert kpis.semaforo(sentido, verde, amarillo, v) == esperado


def test_valores_coherentes_con_los_motores(turno):
    v = {i["clave"]: i for i in turno["kpis"]["indicadores"]}
    per, tz = turno["percepcion"], turno["trazabilidad"]
    assert v["alertas"]["valor"] == len(tz["incidencias"])
    assert v["reflejados"]["detalle"]["ejecutados"] == len(per["movimientos"])
    oc = v["ocupacion"]["detalle"]
    assert oc["capacidad"] == sum(b["capacidad"] for b in oc["por_bloque"])
    assert v["utilizacion"]["detalle"]["ocupadas"] + v["utilizacion"]["detalle"]["libres"] == oc["capacidad"]
    assert sum(e["mov"] for e in v["throughput"]["detalle"]["por_equipo"]) == len(per["movimientos"])
    c = v["costo_mov"]["detalle"]
    assert c["costo_total"] < c["costo_tradicional"]          # el plan optimizado usa menos horas-máquina


def test_metas_y_tarifas_configurables(turno, semilla):
    args = (semilla["deposito"], semilla["gemelo"]["contenedores"], semilla["fisico"]["contenedores"], semilla["citas"]["citas"],
            turno["plan"], turno["percepcion"], turno["trazabilidad"])
    base = {i["clave"]: i for i in kpis.Indicadores(*args).calcular()["indicadores"]}
    otro = {i["clave"]: i for i in kpis.Indicadores(*args, metas={"ciclo": [1.0, 2.0]}, tarifas={"EH": 190.0}).calcular()["indicadores"]}
    assert (otro["ciclo"]["verde"], otro["ciclo"]["amarillo"]) == (1.0, 2.0) and otro["ciclo"]["semaforo"] == "rojo"
    assert otro["costo_mov"]["valor"] > base["costo_mov"]["valor"]


def test_fechas():
    assert kpis.dias_entre("2026-10-25", "2026-12-02") == 38
    assert kpis.fecha_mas("2026-12-02", -29) == "2026-11-03"

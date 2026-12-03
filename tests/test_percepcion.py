"""Motor de percepción simulada «8 ojos» (E3): paridad con JavaScript y detección de las discrepancias sembradas."""
import hashlib

import pytest

from backend.app import percepcion
from tests.paridad import diferencias, referencia

pytestmark = pytest.mark.synthetic_data


def test_paridad_con_javascript(turno):
    per, ref = turno["percepcion"], referencia()["percepcion"]
    for k in ("kpi", "alertas", "zonas", "verif_ruma"):
        assert not diferencias(per[k], ref[k]), k
    assert len(per["lecturas"]) == ref["n_lecturas"]
    assert not diferencias(per["lecturas"][::97], ref["lecturas_muestra"])
    assert not diferencias(per["movimientos"][::6], ref["movimientos_muestra"])
    firma = [[m["cita"], m["equipo"], m["contenedor"], m["tipo"], m["origen"], m["destino"], m["t_tomar"], m["desenganche"],
              m["ciclo_min"], m["rechazo"]] for m in per["movimientos"]]
    assert not diferencias(firma, ref["movimientos_firma"])
    huella = hashlib.sha256("\n".join("|".join([
        l["hora"], l["equipo"], l["camara"], l["contenedor"], l["posicion"], l["resultado"],
        str(int(l["confianza"] * 1000 + 0.5)), str(int(l["distancia"] * 10 + 0.5))]) for l in per["lecturas"]).encode()).hexdigest()
    assert huella == ref["huella_lecturas"]
    assert {k: len(v) for k, v in per["trayectos"].items()} == ref["trayectos_puntos"]


def test_detecta_las_discrepancias_sembradas(turno, semilla):
    """El patio físico difiere del gemelo en casos conocidos: la percepción debe encontrarlos."""
    por_tipo: dict[str, set] = {}
    for a in turno["percepcion"]["alertas"]:
        por_tipo.setdefault(a["tipo"], set()).add(a["contenedor"])
    sis = {c["contenedor"]: c["posicion"] for c in semilla["gemelo"]["contenedores"]}
    fis = {c["contenedor"]: c["posicion"] for c in semilla["fisico"]["contenedores"]}
    faltantes, no_registrados = set(sis) - set(fis), set(fis) - set(sis)
    assert faltantes and faltantes <= por_tipo.get("FALTANTE", set())
    assert no_registrados and no_registrados <= por_tipo.get("NO_REGISTRADO", set()) | por_tipo.get("DESTINO_OCUPADO", set())
    assert por_tipo.get("TOMAR_RECHAZADO")            # un retiro encontró otro contenedor en la posición registrada
    for c in por_tipo.get("DISCREPANCIA_UBICACION", set()):   # toda discrepancia reportada es real
        assert c in sis and c in fis


def test_movimientos_coinciden_con_el_plan(turno):
    plan = [p for p in turno["plan"]["optimizado"]["plan"] if p["estado"] == "PLANIFICADA"]
    movs = turno["percepcion"]["movimientos"]
    assert len(movs) == sum(len(p["movs"]) for p in plan) == turno["percepcion"]["kpi"]["movimientos"]
    for m in movs:
        assert m["t_tomar"] <= m["levante"] <= m["desenganche"]
        assert m["ciclo_min"] > 0 and len(m["fases_tomar"]) == 5 and len(m["fases_dejar"]) == 4


def test_lecturas_validas(turno):
    lect, k = turno["percepcion"]["lecturas"], turno["percepcion"]["kpi"]
    assert k["lecturas"] == len(lect) <= k["intentos_ocr"]
    camaras = {c["id"] for c in percepcion.CAMARAS}
    assert all(0 < l["confianza"] <= 1 and l["camara"] in camaras for l in lect)
    assert all(a["t"] <= b["t"] for a, b in zip(lect, lect[1:]))
    assert {l["resultado"] for l in lect} <= {"CONFIRMADO", "DISCREPANCIA_UBICACION", "NO_REGISTRADO"}


def test_camara_segun_direccion():
    assert percepcion.Motor.camara_de(1, 0, 1, 0) == "C2"     # de frente
    assert percepcion.Motor.camara_de(1, 0, -1, 0) == "C5"    # detrás
    assert {percepcion.Motor.camara_de(1, 0, 0, 1), percepcion.Motor.camara_de(1, 0, 0, -1)} == {"C3", "C4"}


def test_sin_discrepancias_no_hay_alertas_de_inventario(semilla, turno):
    """Si el patio físico es idéntico al gemelo, no debe haber faltantes ni contenedores fuera de lugar."""
    esc, gem = semilla["escenario"], semilla["gemelo"]["contenedores"]
    plan = turno["plan"]["optimizado"]["plan"][:25]
    per = percepcion.Motor(semilla["deposito"], gem, gem, plan, semilla["citas"]["citas"], esc["asignacion"], esc["inicio_equipos"]).simular()
    tipos = {a["tipo"] for a in per["alertas"]}
    assert not tipos & {"FALTANTE", "NO_REGISTRADO", "DISCREPANCIA_UBICACION", "TOMAR_RECHAZADO", "DESTINO_OCUPADO"}
    assert all(l["resultado"] == "CONFIRMADO" for l in per["lecturas"])

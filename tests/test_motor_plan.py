"""Motor de plan de movimientos (E2): paridad con JavaScript e invariantes físicos."""
import copy

import pytest

from backend.app import motor_plan
from tests.paridad import diferencias, referencia

pytestmark = pytest.mark.synthetic_data


@pytest.mark.parametrize("politica", ["tradicional", "optimizado"])
def test_paridad_con_javascript(turno, politica):
    ref = referencia()["plan"][politica]
    assert not diferencias(turno["plan"][politica]["kpi"], ref["kpi"])
    assert not diferencias(turno["plan"][politica]["plan"], ref["plan"])


def test_la_semilla_trae_el_mismo_plan(turno, semilla):
    for politica in ("tradicional", "optimizado"):
        assert not diferencias(turno["plan"][politica]["kpi"], semilla["plan"][politica]["kpi"])


def test_optimizado_mejora_al_tradicional(turno):
    tr, op = turno["plan"]["tradicional"]["kpi"], turno["plan"]["optimizado"]["kpi"]
    assert op["atendidas"] == tr["atendidas"] == tr["citas"]
    assert op["remociones"] < tr["remociones"] and op["metros"] < tr["metros"]
    assert op["ttt_prom"] < tr["ttt_prom"] and op["cumplimiento_ttt"] > tr["cumplimiento_ttt"]
    assert motor_plan.mejora_pct(tr["remociones"], op["remociones"]) > 0


def test_no_modifica_las_entradas(semilla):
    conts, cts = semilla["gemelo"]["contenedores"], semilla["citas"]["citas"]
    antes = copy.deepcopy((conts[:50], cts))
    motor_plan.comparar(semilla["deposito"], conts, cts, semilla["parametros"])
    assert (conts[:50], cts) == antes


@pytest.mark.parametrize("politica", ["TRADICIONAL", "OPTIMIZADO"])
def test_invariantes_del_patio_final(semilla, politica):
    m = motor_plan.Motor(semilla["deposito"], semilla["gemelo"]["contenedores"], semilla["citas"]["citas"], semilla["parametros"])
    r = m.simular(politica)
    P = r["patio"]
    for ruma, pila in P.pilas.items():
        assert len(pila) <= P.bloque_de(ruma)["niveles_max"], ruma      # altura máxima
        for c in pila:
            assert P.donde[c["contenedor"]] == ruma                      # índice coherente
    en_patio = sum(len(p) for p in P.pilas.values())
    ok = [p for p in r["plan"] if p["estado"] == "PLANIFICADA"]
    entran = sum(1 for p in ok for mv in p["movs"] if mv["tipo"] == "CAMION_A_RUMA")
    salen = sum(1 for p in ok for mv in p["movs"] if mv["tipo"] == "RUMA_A_CAMION")
    assert en_patio == len(semilla["gemelo"]["contenedores"]) + entran - salen   # conservación de contenedores
    assert len(P.donde) == en_patio


def test_cada_cita_se_planifica_una_vez_y_los_tiempos_son_coherentes(turno, semilla):
    plan = turno["plan"]["optimizado"]["plan"]
    assert sorted(p["cita"] for p in plan) == sorted(c["id"] for c in semilla["citas"]["citas"])
    por_equipo: dict[str, list] = {}
    for p in plan:
        assert p["fin"] >= p["inicio"]
        por_equipo.setdefault(p["equipo"], []).append(p)
    for items in por_equipo.values():   # un equipo no hace dos citas a la vez
        for a, b in zip(items, items[1:]):
            assert b["inicio"] >= a["fin"] - 0.011


def test_ingreso_respeta_tipo_y_condicion_del_bloque(turno, semilla):
    bloques = {b["codigo"]: b for b in semilla["deposito"]["bloques"]}
    citas = {c["id"]: c for c in semilla["citas"]["citas"]}
    for p in turno["plan"]["optimizado"]["plan"]:
        for mv in p["movs"]:
            if mv["tipo"] == "CAMION_A_RUMA":
                c, b = citas[p["cita"]], bloques[mv["hacia"][:2]]
                assert c["tipo_iso"] in b["tipos_permitidos"]
                assert c["condicion"] in motor_plan.COND_BLOQUE.get(b["codigo"], motor_plan.COND_DEFECTO)


def test_patio_sin_espacio_deja_la_cita_sin_atender(semilla):
    dep = copy.deepcopy(semilla["deposito"])
    for b in dep["bloques"]:
        b["niveles_max"] = 1
    conts = [c for c in semilla["gemelo"]["contenedores"] if c["nivel"] == 1]
    vacio = motor_plan.PatioPlan(dep, conts)
    relleno = [{"contenedor": f"XXXU{i:07d}", "naviera": "NAN", "tipo_iso": "42G1", "condicion": "AV", "fecha_ingreso": "2026-11-01",
                "ruma": r, "nivel": 1} for i, r in enumerate(r for r in vacio.orden if not vacio.pilas[r])]
    ingreso = next(c for c in semilla["citas"]["citas"] if c["tipo"] == "INGRESO")
    tr, op = motor_plan.comparar(dep, conts + relleno, [ingreso], semilla["parametros"])
    assert tr["plan"][0]["estado"] == op["plan"][0]["estado"] == "NO_ATENDIDA"
    assert op["kpi"]["atendidas"] == 0

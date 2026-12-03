"""Trazabilidad (E4): registro encadenado SHA-256, paridad con JavaScript y detección de alteraciones."""
import copy

import pytest
from hypothesis import HealthCheck, given, settings, strategies as st

from backend.app import trazabilidad as tz_mod
from tests.paridad import diferencias, referencia

pytestmark = pytest.mark.synthetic_data


def test_paridad_con_javascript(turno):
    tz, ref = turno["trazabilidad"], referencia()["trazabilidad"]
    for k in ("kpi", "sellos", "basc", "incidencias"):
        assert not diferencias(tz[k], ref[k]), k
    assert len(tz["registro"]) == ref["n_eventos"]
    assert tz["registro"][-1]["hash"] == ref["ultimo_hash"]      # misma huella final = mismos eventos, byte a byte
    for m in ref["muestra"]:
        e = tz["registro"][m["seq"] - 1]
        assert (e["tipo"], e["hora"], e["detalle"], e["hash"]) == (m["tipo"], m["hora"], m["detalle"], m["hash"])


def test_cadena_integra_y_ordenada(turno):
    reg = turno["trazabilidad"]["registro"]
    assert tz_mod.verificar(reg) == (True, None)
    assert [e["seq"] for e in reg] == list(range(1, len(reg) + 1))
    assert reg[0]["hash_prev"] == tz_mod.GENESIS
    assert all(a["t"] <= b["t"] for a, b in zip(reg, reg[1:]))


@settings(max_examples=40, deadline=None, suppress_health_check=[HealthCheck.function_scoped_fixture])
@given(data=st.data())
def test_cualquier_alteracion_rompe_la_cadena(turno, data):
    """Propiedad: cambiar un campo firmado de cualquier evento se detecta exactamente en ese evento."""
    reg = turno["trazabilidad"]["registro"][:300]
    i = data.draw(st.integers(0, len(reg) - 1))
    campo = data.draw(st.sampled_from(["detalle", "actor", "hora", "tipo", "contenedor", "hacia", "hash_prev"]))
    alterado = copy.copy(reg)
    alterado[i] = {**reg[i], campo: (reg[i][campo] or "") + "x"}
    assert tz_mod.verificar(alterado) == (False, i + 1)


def test_eliminar_un_evento_rompe_la_cadena(turno):
    reg = turno["trazabilidad"]["registro"][:50]
    assert tz_mod.verificar(reg[:10] + reg[11:]) == (False, 12)


def test_encadenar_eventos_nuevos():
    reg: list[dict] = []
    base = {"fecha": "2026-12-02", "hora": "07:00:00", "tipo": "TOMAR", "actor": "Grúero 01 · EH-01", "rol": "Grúero", "canal": "Grúa",
            "detalle": "Contenedor tomado correctamente.", "contenedor": "CSQU3054383", "evidencias": ["EV-1", "EV-2"]}
    a = tz_mod.encadenar(reg, base)
    b = tz_mod.encadenar(reg, {**base, "tipo": "DEJAR", "hora": "07:02:10", "hacia": "PA01A.2"})
    assert (a["seq"], b["seq"]) == (1, 2) and a["hash_prev"] == tz_mod.GENESIS and b["hash_prev"] == a["hash"]
    assert tz_mod.verificar(reg) == (True, None)
    assert tz_mod.verificar([{"seq": 1}]) == (False, 1)        # evento mal formado


def test_trazabilidad_completa_y_controles(turno):
    tz = turno["trazabilidad"]
    k = tz["kpi"]
    assert k["cadena_integra"] and k["primer_evento_alterado"] is None
    assert k["trazabilidad_completa_pct"] == 100.0
    assert k["incidencias"] == len(tz["incidencias"]) == k["incidencias_abiertas"] + k["incidencias_programadas"] + k["incidencias_resueltas"]
    assert len(tz["basc"]) == 9 and {c["estado"] for c in tz["basc"]} <= {"Cumple", "Observación", "Hallazgo abierto", "No cumple"}
    assert [s["hora"] for s in tz["sellos"]] == [f"{h:02d}:00" for h in range(7, 16)]
    tipos = [e["tipo"] for e in tz["registro"]]
    assert tipos.count("TOMAR") == tipos.count("DEJAR") == k["movimientos"]      # todo movimiento tiene su par Tomar–Dejar
    assert any(i["tipo"] == "FALTANTE" and i["estado"] == "En investigación" for i in tz["incidencias"])   # el faltante sembrado sigue abierto


def test_campos_del_registro(turno):
    """Ley 29733: el registro solo guarda estos campos; no hay documentos de identidad ni datos biométricos."""
    campos = {"t", "fecha", "hora", "tipo", "contenedor", "cita", "actor", "rol", "equipo", "canal", "detalle", "desde", "hacia",
              "evidencias", "seq", "hash_prev", "hash"}
    assert all(set(e) == campos for e in turno["trazabilidad"]["registro"])

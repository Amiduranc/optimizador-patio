"""Validación de citas (P.09–P.11) y conflictos del plan."""
import pytest

from backend.app import citas, sistema
from tests.paridad import diferencias, referencia

pytestmark = pytest.mark.synthetic_data


@pytest.fixture()
def ctx():
    return sistema.contexto_citas()


def _cita(**cambios):
    base = {"clase": "EXTERNA", "tipo": "INGRESO", "ventana": "11:00", "transportista": "Trans Demo SAC", "placa": "ZZZ-999",
            "contenedor": "CSQU3054383", "naviera": "NAN", "tipo_iso": "42G1", "condicion": "AV"}
    return {**base, **cambios}


def test_paridad_con_javascript(ctx):
    for caso in referencia()["citas"]:
        assert not diferencias(list(citas.validar(caso["cita"], ctx)), caso["resultado"]), caso["cita"].get("id")


def test_cita_valida(ctx):
    assert citas.validar(_cita(), ctx) == (True, [])


def test_faltan_datos_obligatorios(ctx):
    ok, errs = citas.validar({"clase": "EXTERNA", "tipo": "INGRESO"}, ctx)
    assert not ok and "ventana, transportista, placa, contenedor" in errs[0]


def test_digito_verificador_invalido(ctx):
    ok, errs = citas.validar(_cita(contenedor="CSQU3054384"), ctx)
    assert not ok and any("dígito verificador" in e for e in errs)


def test_ventana_inexistente_o_sin_cupo(ctx):
    assert not citas.validar(_cita(ventana="23:00"), ctx)[0]
    lleno = {**ctx, "cupo_por_ventana": 1}
    ok, errs = citas.validar(_cita(ventana=ctx["citas"][0]["ventana"]), lleno)
    assert not ok and citas.SIN_CUPO in errs


def test_ingreso_de_contenedor_que_ya_esta_en_patio(ctx, semilla):
    c = semilla["gemelo"]["contenedores"][0]
    ok, errs = citas.validar(_cita(contenedor=c["contenedor"]), ctx)
    assert not ok and any("ya figura dentro del patio" in e and c["posicion"] in e for e in errs)


def test_retiro_exige_booking_o_contenedor_en_el_gemelo(ctx):
    ok, errs = citas.validar(_cita(tipo="RETIRO", contenedor=None, naviera=None), ctx)
    assert not ok and any("release/booking" in e for e in errs)
    ok, errs = citas.validar(_cita(tipo="RETIRO"), ctx)   # CSQU3054383 no está en el patio
    assert not ok and any("no se encuentra en el gemelo" in e for e in errs)
    assert citas.validar(_cita(tipo="RETIRO", contenedor=None, booking="BK-1"), ctx)[0]


def test_retiro_de_contenedor_bloqueado_o_danado(ctx, semilla):
    c = next(c for c in semilla["gemelo"]["contenedores"] if c["condicion"] in citas.ESTADO_TXT)
    ok, errs = citas.validar(_cita(tipo="RETIRO", contenedor=c["contenedor"]), ctx)
    assert not ok and any("no está habilitado" in e for e in errs)


def test_pti_solo_reefer(ctx):
    ok, errs = citas.validar(_cita(tipo="PTI", clase="INTERNA", tipo_iso="42G1"), ctx)
    assert not ok and any("PTI solo aplica a reefer" in e for e in errs)


def test_conflictos_paridad(turno, semilla):
    por_id = {c["id"]: c for c in semilla["citas"]["citas"]}
    c = citas.conflictos(por_id, turno["plan"]["optimizado"]["plan"], semilla["parametros"]["meta_ttt_min"])
    assert not diferencias(c, referencia()["conflictos"])
    assert {x["tipo"] for x in c} <= {"NO_ATENDIDA", "FUERA_DE_VENTANA", "TTT_SOBRE_META", "URGENTE_POSTERGADA"}

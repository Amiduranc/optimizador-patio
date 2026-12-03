"""Sistema integrado: semilla, turno en el servidor, respaldo y nuevos endpoints de la API."""
import json

import pytest
from fastapi.testclient import TestClient

from backend.app import VERSION, sistema
from backend.app.api import app
from tests.paridad import referencia

pytestmark = pytest.mark.synthetic_data
cliente = TestClient(app)
CITA = {"clase": "EXTERNA", "tipo": "INGRESO", "ventana": "11:00", "transportista": "Trans Demo SAC", "placa": "ZZZ-999",
        "contenedor": "CSQU3054383", "naviera": "NAN", "tipo_iso": "42G1", "condicion": "AV"}


def test_semilla_rotulada_y_coherente(semilla):
    assert semilla["origen_datos"] == "DATOS_SINTETICOS"
    rumas = {f"{b['codigo']}{f:02d}{c}" for b in semilla["deposito"]["bloques"] for f in range(1, b["filas"] + 1) for c in b["columnas"]}
    for grupo in ("gemelo", "fisico"):
        conts = semilla[grupo]["contenedores"]
        assert len({c["contenedor"] for c in conts}) == len(conts)
        assert all(c["ruma"] in rumas for c in conts)


def test_api_semilla_json_y_script():
    r = cliente.get("/api/v1/sistema/semilla")
    assert r.status_code == 200 and r.json()["deposito"]["deposito"]["codigo"] == "DEP-DEMO-PAITA"
    js = cliente.get("/api/v1/sistema/semilla.js")
    assert js.status_code == 200 and "javascript" in js.headers["content-type"]
    prefijo = "window.SEMILLA_SISTEMA = "
    assert js.text.startswith(prefijo) and json.loads(js.text[len(prefijo):].rstrip(";\n")) == r.json()


def test_api_turno_resumen():
    r = cliente.get("/api/v1/sistema/turno").json()
    ref = referencia()
    assert r["origen_datos"] == "DATOS_SINTETICOS" and r["version"] == VERSION
    assert r["plan"]["optimizado"] == ref["plan"]["optimizado"]["kpi"] and r["plan"]["tradicional"] == ref["plan"]["tradicional"]["kpi"]
    assert r["plan"]["mejora_pct"]["remociones"] == pytest.approx(50.2)
    assert r["trazabilidad"]["ultimo_hash"] == ref["trazabilidad"]["ultimo_hash"] and r["trazabilidad"]["cadena_integra"]
    assert len(r["kpis"]) == 14 and set(r["duracion_ms"]) == {"plan", "percepcion", "trazabilidad", "kpis", "total"}


def test_turno_es_reproducible(turno):
    otro = sistema.calcular_turno()
    assert otro["trazabilidad"]["registro"][-1]["hash"] == turno["trazabilidad"]["registro"][-1]["hash"]
    assert otro["plan"]["optimizado"]["kpi"] == turno["plan"]["optimizado"]["kpi"]


def test_api_dercas():
    r = cliente.get("/api/v1/dercas/pa02c.2").json()
    assert r["ruma"] == "PA02C" and r["existe_en_deposito"]
    assert r["ubicacion_laboratorio"] == {"bloque": "PA", "bahia": 2, "fila": 3, "nivel": 2}
    assert set(r["coordenadas_m"]) == {"x", "y", "z"}
    assert cliente.get("/api/v1/dercas/ZZ99Z.9").json()["existe_en_deposito"] is False
    assert cliente.get("/api/v1/dercas/nada").status_code == 400


def test_api_citas_validar():
    assert cliente.post("/api/v1/citas/validar", json={"cita": CITA}).json() == {"valida": True, "errores": []}
    r = cliente.post("/api/v1/citas/validar", json={"cita": {**CITA, "contenedor": "CSQU3054380"}}).json()
    assert r["valida"] is False and "dígito verificador" in r["errores"][0]
    r = cliente.post("/api/v1/citas/validar", json={"cita": CITA, "contexto": {"cupo_por_ventana": 0}}).json()
    assert r["valida"] is False


def test_api_plan_comparar():
    r = cliente.post("/api/v1/plan/comparar", json={}).json()
    assert r["origen_datos"] == "DATOS_SINTETICOS" and "plan" not in r
    assert r["optimizado"]["remociones"] < r["tradicional"]["remociones"] and r["mejora_pct"]["remociones"] > 0
    r2 = cliente.post("/api/v1/plan/comparar", json={"parametros": {"objetivo": "costos"}, "incluir_plan": True}).json()
    assert r2["parametros"]["objetivo"] == "costos" and len(r2["plan"]["optimizado"]) == r2["optimizado"]["citas"]
    assert r2["tradicional"] == r["tradicional"]          # el objetivo solo cambia la política optimizada


def test_api_percepcion_trazabilidad_kpis():
    p = cliente.get("/api/v1/percepcion/turno", params={"lecturas": 5}).json()
    assert len(p["lecturas"]) == 5 and len(p["camaras"]) == 8 and "no hay cámaras" in p["nota"]
    t = cliente.get("/api/v1/trazabilidad/turno").json()
    assert t["kpi"]["cadena_integra"] and len(t["basc"]) == 9
    cid = next(i["contenedor"] for i in t["incidencias"] if i["contenedor"])
    h = cliente.get(f"/api/v1/trazabilidad/contenedor/{cid}").json()
    assert h["contenedor"] == cid and h["eventos"] and all(e["contenedor"] == cid for e in h["eventos"])
    assert cliente.get("/api/v1/trazabilidad/contenedor/CSQU3054383").status_code == 404
    assert cliente.get("/api/v1/trazabilidad/contenedor/malo").status_code == 400
    k = cliente.get("/api/v1/kpis/turno").json()
    assert len(k["indicadores"]) == 14 and k["origen_datos"] == "DATOS_SINTETICOS"


def test_api_verificar_cadena(turno):
    reg = turno["trazabilidad"]["registro"][:400]
    r = cliente.post("/api/v1/trazabilidad/verificar", json={"registro": reg}).json()
    assert r["integra"] is True and r["eventos"] == 400 and r["ultimo_hash"] == reg[-1]["hash"]
    alterado = [dict(e) for e in reg]
    alterado[122]["detalle"] += " (editado)"
    r = cliente.post("/api/v1/trazabilidad/verificar", json={"registro": alterado}).json()
    assert r["integra"] is False and r["primer_evento_alterado"] == 123
    assert cliente.post("/api/v1/trazabilidad/verificar", json={"registro": []}).json()["integra"] is True


def test_api_respaldo():
    estado = {"version": 1, "T": 431.5, "registro": [], "nota": "ñandú"}
    meta = cliente.post("/api/v1/sistema/respaldo", json=estado).json()
    assert len(meta["checksum"]) == 64 and meta["origen_datos"] == "DATOS_SINTETICOS"
    r = cliente.get("/api/v1/sistema/respaldo").json()
    assert r["estado"] == estado and r["checksum"] == meta["checksum"]
    assert cliente.post("/api/v1/sistema/respaldo", content="[1,2]").status_code == 400
    assert cliente.post("/api/v1/sistema/respaldo", content="{no es json").status_code == 400


def test_frontend_unificado_y_laboratorio():
    inicio = cliente.get("/")
    assert inicio.status_code == 200 and "js/modulos/servidor.js" in inicio.text and "/api/v1/sistema/semilla.js" in inicio.text
    for ruta in ("/js/motores/motor_plan.js", "/js/sistema/operacion.js", "/css/sistema.css", "/js/vendor/three.min.js"):
        assert cliente.get(ruta).status_code == 200, ruta
    lab = cliente.get("/laboratorio/")
    assert lab.status_code == 200 and "Laboratorio del gemelo" in lab.text
    assert cliente.get("/laboratorio/app.js").status_code == 200


def test_evidencia_del_sistema(tmp_path, metricas_temporales):
    """El generador de evidencias registra las métricas del turno y escribe el reporte sin tocar evidencias/."""
    from scripts.generar_evidencias import evidencia_sistema
    r = evidencia_sistema(corridas=1, carpeta=tmp_path)
    assert r["cadena_integra"] and r["mejora_remociones_pct"] == pytest.approx(50.2)
    comparadas, iguales = r["paridad"].split("/")[::-1]
    assert comparadas == iguales
    filas = metricas_temporales.read_text(encoding="utf-8").splitlines()
    assert len(filas) == 1 + r["metricas_registradas"] and all("DATOS_SINTETICOS" in f for f in filas[1:])
    assert any(f.split(",")[2] == "sis_paridad_python_js_pct" and f.split(",")[3] == "100.0" for f in filas)
    reporte = (tmp_path / "reporte_turno.md").read_text(encoding="utf-8")
    assert "DATOS_SINTETICOS" in reporte and "estimación en simulación con datos sintéticos" in reporte
    assert json.loads((tmp_path / "resultados_turno.json").read_text(encoding="utf-8"))["origen_datos"] == "DATOS_SINTETICOS"

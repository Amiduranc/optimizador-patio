"""Pruebas de la API REST."""
from fastapi.testclient import TestClient

from backend.app.api import app

cliente = TestClient(app)


def test_health():
    r = cliente.get("/health")
    assert r.status_code == 200 and r.json()["status"] == "ok"


def test_frontend_en_raiz():
    r = cliente.get("/")
    assert r.status_code == 200 and "Optimizador de Patio" in r.text


def test_iso_parsear_valido_e_invalido():
    assert cliente.post("/api/v1/iso/parsear", json={"codigo": "CSQU3054383"}).json()["numero_serie"] == "305438"
    r = cliente.post("/api/v1/iso/parsear", json={"codigo": "CSQU3054384"})
    assert r.status_code == 400 and "Dígito de control" in r.json()["detail"]
    assert cliente.post("/api/v1/iso/parsear", json={}).status_code == 422


def test_ciclo_grua_por_api():
    from backend.app.api import estado
    estado.reiniciar()
    top = next(u for c, u in estado.patio.posiciones.items() if estado.patio.contar_encima(c) == 0)
    r = cliente.post("/api/v1/grua/tomar", json={"ubicacion": top.model_dump(), "operador_id": 5})
    assert r.status_code == 200 and r.json()["tipo"] == "TOMAR"
    r = cliente.post("/api/v1/grua/tomar", json={"ubicacion": top.model_dump(), "operador_id": 6})
    assert r.status_code == 400  # ahora está vacía
    r = cliente.post("/api/v1/grua/dejar", json={"ubicacion": top.model_dump(), "operador_id": 5})
    assert r.status_code == 200 and r.json()["tipo"] == "DEJAR"
    assert cliente.get("/api/v1/grua/eventos").json()[0]["tipo"] == "DEJAR"


def test_gemelo_estado_polling_y_filtros():
    from backend.app.api import estado
    estado.reiniciar()
    e = cliente.get("/api/v1/gemelo/estado").json()
    assert e["ocupacion"]["ocupados"] == len(e["contenedores"]) > 0
    sin = cliente.get(f"/api/v1/gemelo/estado?desde_secuencia={e['secuencia']}").json()
    assert sin["sin_cambios"] is True
    solo_n1 = cliente.get("/api/v1/gemelo/ubicaciones?bloque=A&nivel=1").json()
    assert solo_n1 and all(s["nivel"] == 1 and s["bloque"] == "A" for s in solo_n1)
    assert all(s["encima"] > 2 for s in cliente.get("/api/v1/gemelo/riesgo-remociones").json())
    assert cliente.get("/api/v1/gemelo/ubicacion/Z/1/1/1").status_code == 404


def test_gemelo_exportar_importar():
    texto = cliente.get("/api/v1/gemelo/exportar").text
    r = cliente.post("/api/v1/gemelo/importar", content=texto)
    assert r.status_code == 200 and r.json()["exitoso"]
    assert cliente.post("/api/v1/gemelo/importar", content=texto.replace("SNT", "XXX", 1)).status_code == 400


def test_optimizador_sugerir_y_comparar():
    from backend.app.api import estado
    estado.reiniciar()
    r = cliente.post("/api/v1/optimizador/sugerir", json={"fecha_salida_estimada": "2026-12-20T10:00:00-05:00"})
    assert r.status_code == 200 and 0 <= r.json()["score_optimizacion"] <= 100
    codigo = next(iter(estado.patio.posiciones))
    assert cliente.post("/api/v1/optimizador/sugerir", json={"codigo": codigo}).status_code == 200
    assert cliente.post("/api/v1/optimizador/sugerir", json={}).status_code == 400
    r = cliente.post("/api/v1/optimizador/comparar", json={"tamanio_muestra": 40, "semillas": 1})
    assert r.status_code == 200 and "mejora_remociones_pct" in r.json()
    assert cliente.post("/api/v1/optimizador/comparar", json={"tamanio_muestra": 5}).status_code == 422


def test_gate_y_metricas_por_api():
    from backend.app.api import estado
    estado.reiniciar()
    cuerpo = {"codigo": "CSQU3054383", "fecha_salida_estimada": "2027-01-10T10:00:00-05:00", "operador_gate_id": 3}
    r = cliente.post("/api/v1/gate/entrada", json=cuerpo)
    assert r.status_code == 200 and "ubicacion_sugerida" in r.json()
    assert cliente.post("/api/v1/gate/entrada", json=cuerpo).status_code == 409
    assert cliente.post("/api/v1/gate/entrada", json={**cuerpo, "codigo": "CSQU3054384"}).status_code == 400
    r = cliente.post("/api/v1/gate/salida", json={"codigo": "CSQU3054383", "operador_gate_id": 3,
                                                  "fecha_salida_real": "2027-01-11T10:00:00-05:00"})
    assert r.status_code == 200 and r.json()["desviacion_dias"] == 1.0
    assert cliente.post("/api/v1/gate/salida", json={"codigo": "CSQU3054383", "operador_gate_id": 3}).status_code == 404
    m = cliente.get("/api/v1/metricas?metrica=gate_entrada").json()
    assert len(m) == 1 and "operador_gate_id=3" in m[0]["condiciones"]

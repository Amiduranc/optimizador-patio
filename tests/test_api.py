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

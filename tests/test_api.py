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

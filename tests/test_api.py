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

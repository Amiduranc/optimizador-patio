"""Pruebas del lector OCR opcional (vision/lector.py)."""
from fastapi.testclient import TestClient

from backend.app.api import app
from vision import lector


def test_sin_ocr_responde_no_disponible(monkeypatch):
    monkeypatch.setattr(lector, "ocr_disponible", lambda: False)
    r = TestClient(app).post("/api/v1/iso/leer", files={"imagen": ("x.png", b"123", "image/png")})
    assert r.status_code == 200
    assert r.json()["exitoso"] is False and r.json()["mensaje"] == "OCR no disponible"


def test_busca_codigo_partido_en_varias_cajas():
    codigo, conf, msg = lector.buscar_codigo_en_textos([("CSQU", 0.95), ("305438", 0.9), ("3", 0.9)])
    assert codigo == "CSQU3054383" and msg == "ok" and conf > 0.85


def test_codigo_con_digito_incorrecto_se_rechaza():
    codigo, _, msg = lector.buscar_codigo_en_textos([("CSQU 305438 4", 0.99)])
    assert codigo is None and "inválido" in msg


def test_texto_sin_codigo():
    codigo, _, msg = lector.buscar_codigo_en_textos([("HOLA MUNDO", 0.99)])
    assert codigo is None and "no detectado" in msg

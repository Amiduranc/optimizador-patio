"""Lector OCR de códigos ISO 6346 desde imágenes (Req. 1).

El OCR es opcional: si easyocr no está instalado (p. ej. en Render), la lectura
responde "OCR no disponible" sin romper la aplicación.

Privacidad (Ley 29733): solo se procesa la imagen recibida para buscar texto del
código del contenedor; no se guarda la imagen ni se detectan rostros o personas.
"""
from __future__ import annotations

import importlib.util
import re
import time

from backend.app.iso6346 import ErrorISO6346, formatear, parsear
from backend.app.metricas import registrar_metrica

UMBRAL_CONFIANZA = 0.85
MENSAJE_NO_DISPONIBLE = "OCR no disponible"
_lector = None  # instancia perezosa de easyocr.Reader
_CANDIDATO = re.compile(r"[A-Z]{3}[UJZ][0-9]{6}[0-9]")


def ocr_disponible() -> bool:
    """True si easyocr y OpenCV están instalados."""
    return all(importlib.util.find_spec(m) is not None for m in ("easyocr", "cv2"))


def _obtener_lector():
    global _lector
    if _lector is None:
        import easyocr  # importación diferida: es pesada
        _lector = easyocr.Reader(["en"], gpu=False, verbose=False)
    return _lector


def buscar_codigo_en_textos(textos: list[tuple[str, float]]) -> tuple[str | None, float, str]:
    """Busca un código ISO válido en los fragmentos OCR (texto, confianza).

    Prueba cada fragmento y luego la concatenación (el código suele venir partido
    en 2 o 3 cajas). Devuelve (codigo, confianza, mensaje).
    """
    limpio = [(re.sub(r"[^A-Z0-9]", "", t.upper()), c) for t, c in textos]
    candidatos: list[tuple[str, float]] = []
    for t, c in limpio:
        candidatos += [(m, c) for m in _CANDIDATO.findall(t)]
    unido = "".join(t for t, _ in limpio)
    if unido:
        conf_media = sum(c for _, c in limpio) / len(limpio)
        candidatos += [(m, conf_media) for m in _CANDIDATO.findall(unido)]
    if not candidatos:
        return None, 0.0, "Código no detectado en la imagen"
    ultimo_error = ""
    for texto, conf in sorted(candidatos, key=lambda x: -x[1]):
        try:
            return formatear(parsear(texto)), conf, "ok"
        except ErrorISO6346 as e:
            ultimo_error = str(e)
    return None, 0.0, f"Código detectado pero inválido: {ultimo_error}"


def leer_codigo_desde_imagen(contenido: bytes, condiciones: str = "") -> dict:
    """Lee un código ISO 6346 desde los bytes de una imagen."""
    inicio = time.perf_counter()
    if not ocr_disponible():
        return {"exitoso": False, "codigo": None, "confianza": 0.0,
                "mensaje": MENSAJE_NO_DISPONIBLE, "tiempo_procesamiento_ms": 0.0}

    import cv2
    import numpy as np

    imagen = cv2.imdecode(np.frombuffer(contenido, np.uint8), cv2.IMREAD_GRAYSCALE)
    if imagen is None:
        resultado = (None, 0.0, "No se pudo decodificar la imagen")
    else:
        textos = [(t, float(c)) for _, t, c in _obtener_lector().readtext(imagen)]
        resultado = buscar_codigo_en_textos(textos)
    codigo, confianza, mensaje = resultado
    if codigo and confianza < UMBRAL_CONFIANZA:
        mensaje = f"Confianza {confianza:.2f} menor al umbral {UMBRAL_CONFIANZA}"
        codigo = None
    tiempo_ms = (time.perf_counter() - inicio) * 1000
    registrar_metrica("lectura_iso_ms", round(tiempo_ms, 1),
                      condiciones or "imagen subida por API",
                      f"exitoso={codigo is not None}; confianza={confianza:.2f}; {mensaje}")
    return {"exitoso": codigo is not None, "codigo": codigo, "confianza": round(confianza, 3),
            "mensaje": mensaje, "tiempo_procesamiento_ms": round(tiempo_ms, 1)}
